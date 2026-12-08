import { workspaceRequirements } from '../../services/workspace-semantic-plan.ts';
import { createId, type PluginContext } from '../../core/contracts.ts';
import type {
  AIContextSearchContribution,
  AIContextIntent,
  AIContextSource,
  AIProviderCatalog,
  AIMemoryIndexRecord,
  AIProposalRecord,
  AIPreparedContext,
  AIPreparedSource,
  AISessionRecord,
} from '../../protocols/ai.ts';
import { explicitAtOperation, stripOperationCommands } from './command-parser.ts';
import { collaborationConversation, collaborationManagerRoute } from './collaboration-manager.ts';
import { roleCapabilities } from './role-access.ts';
import { classifyAIContextIntent, isAssistantIdentityQuestion, isNearConversationFollowup, isSocialGreeting, isStandaloneConversation, referencesRecentConversationValue } from './context-intent.ts';
import type { PreparePayload } from './command-payloads.ts';
import type { ContentSummary } from '../../protocols/content.ts';
import { compileWorkspaceLanguage, workspaceNameKey } from '../../services/workspace-language.ts';
import { prepareCatalogIntent, workspaceDocumentInstruction } from './workspace-language-runtime.ts';
import {
  readContextCatalog,
  readContextSource,
  readCanvasDraftEvidence,
  readHeadEvidenceBlock,
  readNaturalEvidenceBlock,
  readTailEvidenceBlock,
} from './context-source-reader.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { MEMORY_SOURCE_WINDOW } from './memory-indexing.ts';
import { isAbortError, isCapabilityUnavailable } from './runtime-errors.ts';
import type { SemanticRetrievalResult } from '../../protocols/retrieval.ts';
import {
  detectMemoryConflicts,
  matchConversationMemories,
  mergeContextSearchContributions,
  orderMemoryMatches,
  staleEvidenceStillMatches,
  type MemoryMatch,
} from './memory-retrieval.ts';
import { extractTerms } from './memory-terms.ts';
import { readConversationReadback } from './conversation-readback.ts';
import { sessionTranscriptSourceId } from './transcript-storage.ts';
import { canvasCommandText, canvasDraftTopic, isCanvasStatusFollowup, isFocusedCanvasContentTask, naturalCanvasOperation } from '../../services/ai-task-route.ts';
import { readParagraphTarget } from './paragraph-target.ts';
import { operationCreatesWriteback } from './operations.ts';
import { bindNaturalWriteback, naturalWritebackIntent, readBoundWriteback, writebackTaskInstructions } from './natural-writeback.ts';
import { naturalMemoryDirective } from './memory-suggestion.ts';
import type { CanvasCompoundPreparation } from '../../protocols/canvas-control.ts';
import {
  turnAssembly,
  classifyAITurn,
  mixedCanvasWrite,
  rememberTurnAssembly,
  type AITurnRoute,
  type TurnAssembly,
} from './turn-route.ts';
import type { PersonalTurn } from './personal-preferences.ts';
import { bindNaturalSourceScope, naturalResultDestination } from './natural-source-scope.ts';
import { planFullSourceSummary } from './full-source-summary.ts';
import { canvasTitleAliases, normalizeCanvasTitle } from '../../services/canvas-titles.ts';
import { conversationDraftRequest, conversationTopicRequest, exactHistoryRequest, readConversationDraft, recallConversation } from './conversation-recall.ts';
import { nativeCanvasUsesSelection } from '../../services/native-canvas-intent.ts';
import { OPERATION_LOG_STAGE_V2, type OperationStageUpdateV2 } from '../../protocols/operation-log.ts';
import { prepareStructuredFields } from './structured-fields.ts';
import { prepareCardRestructure } from './card-restructure.ts';
import { canvasReceiptReply, checkCanvasRecovery, readCanvasReceipt, recoverCanvasRequest, recoverFieldDelegation } from './canvas-recovery.ts';
import { interpretLocalTurn,compileLocalInstructions } from './local-turn-routing.ts';
import { requestsCanvasTextGeneration } from './canvas-execution-policy.ts';
import { prepareTextComposition } from './text-composition-preparation.ts';
import { conversationOpeningRequest, readConversationOpening } from './conversation-opening.ts';
import { readTopicHistory } from './topic-history.ts';
import { conversationMentionRequest } from './conversation-mention-query.ts';
import { countConversationMentions } from './conversation-mentions.ts';
import { stableMemoryContext } from './stable-memory-context.ts';
import { allowedAssistantMemories, assistantAccessScope, scopeAssistantContext } from './assistant-access.ts';

export interface AIContextBudget {
  characterLimit: number;
  tokenLimit: number;
  transcriptWindow: number;
  minimumMemoryWindow: number;
}

const DEFAULT_AI_CONTEXT_BUDGET: Readonly<AIContextBudget> = Object.freeze({
  characterLimit: 12_000,
  tokenLimit: 6_000,
  transcriptWindow: 7_800,
  minimumMemoryWindow: 480,
});

export async function prepareAIContext(...args: Parameters<typeof prepareAIContextInScope>): Promise<AIPreparedContext> {
  const [base, session, memories, payload] = args;
  const context = scopeAssistantContext(base, { sessionId: session.id, memoryIndexes: memories,
    memorySourceIds: payload.memorySourceIds, explicitSourceIds: [sessionTranscriptSourceId(session), ...parseExplicitReferences(payload.prompt), ...(payload.references ?? [])
      .filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId)] });
  args[0] = context;
  const prepared = await prepareAIContextInScope(...args);
  prepared.accessScope = assistantAccessScope(context);
  return prepared;
}

async function prepareAIContextInScope(
  context: PluginContext,
  session: AISessionRecord,
  memoryIndexes: Record<string, AIMemoryIndexRecord>,
  payload: PreparePayload,
  signal: AbortSignal,
  report: (progress: number) => void,
  budgetOverride?: Readonly<AIContextBudget>,
  previousProposal?: AIProposalRecord,
  preparationId = createId('ai-context'),
  turnRoute?: AITurnRoute,
  personalTurn?: PersonalTurn,
  selectionAtSend?: string[],
): Promise<AIPreparedContext> {
  context = scopeAssistantContext(context, { sessionId: session.id, memoryIndexes,
    memorySourceIds: payload.memorySourceIds, explicitSourceIds: (payload.references ?? [])
      .filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId) });
  const accessScope = assistantAccessScope(context)!;
  memoryIndexes = allowedAssistantMemories(memoryIndexes, session.id, accessScope.memorySourceIds);
  payload = { ...payload, memorySourceIds: accessScope.memorySourceIds };
  const manager = payload.operation === 'general' && !explicitAtOperation(payload.prompt) && collaborationConversation(payload.agentOptions,roleCapabilities(context,payload.agentOptions,payload.sessionId).length>0,payload.prompt,payload.providerProfileId);
  let route = turnRoute ?? (manager ? collaborationManagerRoute(payload.prompt) : classifyAITurn(payload.prompt, explicitAtOperation(payload.prompt) ?? payload.operation));
  if (route.semanticFallback && workspaceRequirements(payload.prompt).length === 1) {
    const parsed = naturalCanvasOperation(payload.prompt);
    const nodes = await context.capabilities.request<ContentSummary[]>('content.summaries@1', undefined, signal)
      .catch(error => { if (isCapabilityUnavailable(error, 'content.summaries@1')) return []; throw error; });
    if (parsed?.names.length && parsed.names.every(name => nodes.some(node => normalizeCanvasTitle(node.title) === normalizeCanvasTitle(name)))) {
      route = { ...route, local: parsed, semanticFallback: false };
    }
  }
  if (personalTurn) {
    const instruction = personalTurn.instruction;
    if (instruction) {
      const resolved = await prepareAIContext(context, session, memoryIndexes, { ...payload, prompt: instruction, operation: 'canvas-control' },
        signal, report, budgetOverride, previousProposal, preparationId, undefined, undefined, selectionAtSend);
      const assembly = turnAssembly(resolved);
      return rememberTurnAssembly({ ...resolved, prompt: payload.prompt }, { ...assembly, personalTurn,
        ...(!assembly.route.native && !assembly.route.workspaceSteps && !assembly.route.catalogIntent ?
          { localInstructions: [instruction], expectedSelectionCount: personalTurn.expectedSelectionCount } : {}) });
    }
    const createdAt = Date.now();
    report(1);
    return rememberTurnAssembly({
      id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: instruction ? 'canvas-control' : 'general', contextMode: 'explicit-only', contextIntent: 'conversation', sources: [],
      totalCharacters: payload.prompt.length, estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route: instruction ? { ...classifyAITurn(instruction, 'canvas-control'), workspaceSteps: undefined } : route, personalTurn,
      ...(instruction ? { localInstructions: [instruction], expectedSelectionCount: personalTurn.expectedSelectionCount } : { localReply: personalTurn.reply }) });
  }
  if (route.archiveSession) {
    const createdAt = Date.now();
    return rememberTurnAssembly({
      id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'canvas-control', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length,
      estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route });
  }
  if (route.catalogIntent) {
    const { steps, clarify, needsModel } = await prepareCatalogIntent(
      context, route.catalogIntent, session.id, payload.assistantId, selectionAtSend, signal,
    );
    const createdAt = Date.now();
    signal.throwIfAborted();
    report(1);
    if (needsModel) route = { ...route, catalogIntent: undefined, local: undefined, native: undefined, workspaceSteps: undefined, semanticFallback: true };
    else return rememberTurnAssembly({
      id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'canvas-control', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length,
      estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route: { ...route, category: 'operation', workspaceSteps: steps }, clarify });
  }
  if (route.workspaceSteps) {
    const requiresNames = route.workspaceSteps.some(step =>
      step.arguments?.target || step.arguments?.targets || step.arguments?.from || step.arguments?.to || step.action === 'content.find');
    if (requiresNames) {
      const nodes = await context.capabilities.request<ContentSummary[]>('content.summaries@1', undefined, signal)
        .catch(error => { if (isCapabilityUnavailable(error, 'content.summaries@1')) return []; throw error; });
      const workspaceSteps = compileWorkspaceLanguage(payload.prompt, new Set(nodes.map(node => workspaceNameKey(node.title))));
      if (workspaceSteps) route = { ...route, workspaceSteps };
    }
    const workspaceLocalPrompt = workspaceDocumentInstruction(route.workspaceSteps);
    if (workspaceLocalPrompt) route = { ...route, workspaceSteps: undefined };
    signal.throwIfAborted();
    const createdAt = Date.now();
    report(1);
    return rememberTurnAssembly({
      id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'canvas-control', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length,
      estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route, workspaceLocalPrompt });
  }
  if (route.excludesHistory) {
    payload = { ...payload, contextMode: 'explicit-only', memorySourceIds: undefined };
    memoryIndexes = {};
  }
  if (route.category === 'chat' && route.operation === 'general' && !route.readCanvas && !payload.references?.length &&
    isStandaloneConversation(payload.prompt)) {
    const social = isAssistantIdentityQuestion(payload.prompt) || isSocialGreeting(payload.prompt);
    const selectedIndexes = Object.fromEntries((payload.memorySourceIds ?? []).flatMap(id =>
      memoryIndexes[id] ? [[id, memoryIndexes[id]]] : []));
    if (social || matchConversationMemories(payload.prompt, selectedIndexes).matches.length === 0) {
      const createdAt = Date.now();
      report(1);
      return rememberTurnAssembly({
        id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
        operation: 'general', contextIntent: 'conversation', contextMode: 'explicit-only', providerProfileId: payload.providerProfileId,
        ...(social ? {} : { webSearchEnabled: payload.webSearchEnabled }), promptTemplateId: payload.promptTemplateId,
        sources: [], totalCharacters: payload.prompt.length, estimatedTokens: estimateAITokens(payload.prompt),
        createdAt, expiresAt: createdAt + 10 * 60_000,
      }, { route });
    }
  }
  if (route.compound) {
    const compound = route.compound;
    const sourceIds = [...new Set([...(payload.references ?? []).filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId),
      ...parseExplicitReferences(payload.prompt)])];
    if (compound.deferred) {
      const createdAt = Date.now();
      report(1);
      return rememberTurnAssembly({
        id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
        operation: 'canvas-control', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length, estimatedTokens: 0,
        createdAt, expiresAt: createdAt + 10 * 60_000,
      }, { route: { ...route, category: 'operation' }, localSourceIds: sourceIds,
        localInstructions: compound.steps.flatMap(step => 'instruction' in step ? [step.instruction] : []) });
    }
    const binding = compound.clarification ? { clarification: compound.clarification } :
      await context.capabilities.request<CanvasCompoundPreparation>('canvasControl.prepareCompound@1', {
        preparationId, sessionId: session.id, prompt: payload.prompt, steps: compound.steps, sourceIds, selectedIds: selectionAtSend,
      }, signal);
    const createdAt = Date.now();
    let evidence: AIPreparedContext | undefined;
    let clarify = binding.clarification;
    if (binding.targets) {
      const generation = compound.requests.join('\n');
      const generationRefs = new Set([...(payload.references ?? []).filter(reference => generation.includes(reference.token)).map(reference => reference.sourceId),
        ...parseExplicitReferences(generation)]);
      const evidenceIds = [...new Set([...generationRefs, ...binding.targets.flatMap(target => target.sourceId ? [target.sourceId] : [])])];
      for (const id of evidenceIds) {
        const metadata = await readContextSource(context, { sourceId: id, start: 0, length: 0 }, signal);
        if (metadata.source?.automaticRetrieval === false && !generationRefs.has(id)) {
          clarify = '该正文已关闭自动使用。请在创作要求中明确引用它，或提供要改写的片段。';
          break;
        }
      }
      const history = route.history;
      if (!clarify && (history || evidenceIds.length)) {
        const evidencePrompt = [generation, ...evidenceIds.map(id => `@node:${id}`)].join('\n');
        const evidenceRoute = { ...classifyAITurn(evidencePrompt, 'general'), category: 'operation' as const, purpose: 'content' as const,
          history, compound: undefined, local: undefined, native: undefined, mechanical: false, geometryOnly: false, fieldTask: undefined,
          restructureTask: undefined, creationText: undefined, excludesHistory: route.excludesHistory };
        evidence = await prepareAIContext(context, session, memoryIndexes, { ...payload, prompt: evidencePrompt, operation: 'general', references: undefined,
          memorySourceIds: history ? payload.memorySourceIds : undefined,
          contextMode: history ? payload.contextMode : 'explicit-only' }, signal, report, budgetOverride, undefined, preparationId, evidenceRoute);
        clarify = turnAssembly(evidence).clarify;
        if (history && !evidence.sources.some(source => source.reason === 'conversation-memory' && source.text)) {
          clarify ??= '没有找到本轮所需的历史原文，请指定记忆或引用资料，画布尚未修改。';
        }
        if (binding.targets.some(target => target.sourceId && target.sourceLength && !evidence?.sources.some(source =>
          source.sourceId === target.sourceId && source.start === 0 && source.length === target.sourceLength))) {
          clarify ??= '改写目标的完整正文超出本轮范围，请指定要改写的段落，画布尚未修改。';
        }
      }
    }
    report(1);
    return rememberTurnAssembly({
      ...evidence, id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'canvas-control', providerProfileId: payload.providerProfileId, contextMode: 'explicit-only',
      sources: evidence?.sources.filter(source => source.reason !== 'recent-conversation') ?? [],
      totalCharacters: evidence?.totalCharacters ?? payload.prompt.length, estimatedTokens: evidence?.estimatedTokens ?? 0,
      createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route, clarify, compoundTargets: binding.targets });
  }
  const repeatCreation = route.repeatCreation && route.category === 'operation';
  if (route.revisePending || isCanvasStatusFollowup(payload.prompt) || repeatCreation) {
    const receipt = route.revisePending ? undefined : await readCanvasReceipt(context, session.id, signal);
    const creation = repeatCreation ? receipt?.repeatableCreation : undefined;
    const createdAt = Date.now();
    report(1);
    return rememberTurnAssembly({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId,
      prompt: payload.prompt, operation: creation ? 'canvas-control' : 'general', contextIntent: 'conversation', contextMode: 'explicit-only',
      sources: [], totalCharacters: payload.prompt.length, estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000,
    }, { route, ...(route.revisePending ? {} : creation ? { localInstructions: [creation] }
      : { localReply: repeatCreation ? '请说出要再创建哪张卡片，或提供新卡片的标题。' : canvasReceiptReply(receipt) }) });
  }
  if (route.disposition !== 'normal') payload = { ...payload, operation: route.operation };
  const fieldDelegation = !manager && route.category === 'chat' && !explicitAtOperation(payload.prompt) && !payload.references?.length
    ? await recoverFieldDelegation(context, session, payload.prompt, signal) : undefined;
  if (fieldDelegation) {
    const receipt = await readCanvasReceipt(context, session.id, signal, { goal: fieldDelegation });
    if (receipt) {
      const createdAt = Date.now();
      report(1);
      return rememberTurnAssembly({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
        operation: 'general', contextIntent: 'conversation', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length,
        estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000 }, { route, localReply: canvasReceiptReply(receipt) });
    }
    route = classifyAITurn(fieldDelegation, 'canvas-control');
    payload = { ...payload, operation: 'canvas-control' };
  }
  const recoveryPrompt = !manager && route.category === 'chat' && !explicitAtOperation(payload.prompt)
    ? await recoverCanvasRequest(context, session, payload.prompt, signal) : undefined;
  if (recoveryPrompt) {
    route = { ...classifyAITurn(payload.prompt, 'canvas-control'), continuation: true };
    payload = { ...payload, operation: 'canvas-control' };
    context.signals.emit(OPERATION_LOG_STAGE_V2, { id: preparationId, relatedId: preparationId,
      phase: 'ai-routing', state: 'completed', detail: { step: 'route', route: 'local', reason: 'local-rule' } } satisfies OperationStageUpdateV2);
  }
  const recentConversationValue = !route.excludesHistory && referencesRecentConversationValue(payload.prompt);
  const local = manager || recentConversationValue ? {} : recoveryPrompt
    ? { clarification: await checkCanvasRecovery(context, session.id, recoveryPrompt, signal) }
    : (!explicitAtOperation(payload.prompt) || explicitAtOperation(payload.prompt) === 'canvas-control') && !naturalMemoryDirective(payload.prompt)
      ? payload.providerProfileId==='local-commands'?compileLocalInstructions(payload.prompt,route)??{}:await interpretLocalTurn(context, payload.prompt, route, signal, payload.providerProfileId) : {};
  if (local.instructions) {
    route = { ...classifyAITurn(local.instructions[0]!, 'canvas-control'), workspaceSteps: undefined, purpose: 'general', geometryOnly: false };
    payload = { ...payload, operation: 'canvas-control' };
    context.signals.emit(OPERATION_LOG_STAGE_V2, { id: preparationId, relatedId: preparationId,
      phase: 'ai-routing', state: 'completed', detail: { step: 'route', route: 'local', reason: 'local-rule' } } satisfies OperationStageUpdateV2);
  }
  const completePreparation = (prepared: AIPreparedContext, binding: Omit<TurnAssembly, 'route'> = {}) =>
    rememberTurnAssembly(prepared, { route, recoveryPrompt, localInstructions: local.instructions,
      expectedSelectionCount: local.expectedSelectionCount,
      localSourceIds: local.instructions
        ? [...new Set([...(payload.references ?? []).filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId),
          ...parseExplicitReferences(payload.prompt)])] : undefined,
      ...(local.clarification ? { clarify: local.clarification, fallbackToModel: local.needsModel } : {}), ...binding });
  const localMemoryDirective = naturalMemoryDirective(payload.prompt);
  if (localMemoryDirective) {
    const createdAt = Date.now();
    report(1);
    return {
      id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'general', contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length, estimatedTokens: 0,
      createdAt, expiresAt: createdAt + 10 * 60_000, localMemoryDirective,
      review: { reason: 'memory-state-change', message: '确认后将这条变更记入当前对话的正式记忆。' },
    };
  }
  const contentTarget = route.category === 'operation' && route.local?.kind === 'content';
  const contentBinding = contentTarget ? await context.capabilities.request<{ ids: string[]; needsChoice: boolean }>('canvasControl.bindContent@1', {
    preparationId, sessionId: session.id, prompt: payload.prompt,
    sourceIds: payload.references?.filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId),
  }, signal) : undefined;
  if (!recentConversationValue && (route.compositionCandidate && !route.textComposition || route.native || local.instructions || local.clarification || route.clarification || route.applyItems ||
    (route.creationText && !route.history && !payload.references?.length && !parseExplicitReferences(payload.prompt).length) ||
    (route.category === 'operation' && !route.history && !route.fieldTask && !requestsCanvasTextGeneration(route) &&
      !payload.references?.length && !parseExplicitReferences(payload.prompt).length) ||
    (route.category === 'operation' && (!contentTarget || contentBinding?.needsChoice) && (route.local || route.interpretedSearch) && !payload.references?.length && !parseExplicitReferences(payload.prompt).length))) {
    const nativeSelection = route.native && nativeCanvasUsesSelection(route.native)
      ? selectionAtSend ?? (await context.capabilities.request<{ ids: string[] }>('selection.read@1', undefined, signal)).ids : undefined;
    const createdAt = Date.now();
    report(1);
    return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: payload.operation, providerProfileId: payload.providerProfileId, contextMode: 'explicit-only', sources: [], totalCharacters: payload.prompt.length,
      estimatedTokens: 0, createdAt, expiresAt: createdAt + 10 * 60_000 }, { nativeSelection,
      localSourceIds: [...new Set([...(payload.references ?? []).filter(reference => payload.prompt.includes(reference.token)).map(reference => reference.sourceId),
        ...parseExplicitReferences(payload.prompt)])] });
  }
  const resolvedBudget = budgetOverride
    ? { budget: budgetOverride, modelContextWindowTokens: undefined }
    : await resolveAIContextBudget(context, payload.providerProfileId, signal);
  const budget = resolvedBudget.budget;
  if (route.category === 'chat' && !route.excludesHistory && !route.readCanvas && session.turns > 0 && !payload.references?.length &&
    isNearConversationFollowup(payload.prompt)) {
    const source = (await readContextSource(context, { sourceId: sessionTranscriptSourceId(session), start: 0, length: 0 }, signal)).source;
    const promptTokens = estimateAITokens(payload.prompt);
    const block = source && await readTailEvidenceBlock(context, source,
      Math.min(budget.transcriptWindow, budget.characterLimit - payload.prompt.length), budget.tokenLimit - promptTokens, signal);
    if (source && block?.text) {
      const readback = source.length > block.length ? await readConversationReadback(context, source, payload.prompt,
        Math.max(0, budget.characterLimit - payload.prompt.length - block.length),
        Math.max(0, budget.tokenLimit - promptTokens - estimateAITokens(block.text)), [block], signal) : undefined;
      const readbackCharacters = readback?.sources.reduce((sum, item) => sum + item.text.length, 0) ?? 0;
      const createdAt = Date.now();
      report(1);
      return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId,
        prompt: payload.prompt, operation: payload.operation, providerProfileId: payload.providerProfileId,
        webSearchEnabled: payload.webSearchEnabled, promptTemplateId: payload.promptTemplateId,
        contextMode: 'explicit-only', contextIntent: 'conversation', createdAt, expiresAt: createdAt + 10 * 60_000,
        totalCharacters: payload.prompt.length + block.length + readbackCharacters,
        estimatedTokens: promptTokens + estimateAITokens(block.text) + (readback?.sources.reduce((sum, item) => sum + estimateAITokens(item.text), 0) ?? 0),
        sources: [{ ...source, ...block, reason: 'recent-conversation' }, ...(readback?.sources ?? [])],
        ...(readback ? { conversationReadback: { version: 1, scannedCharacters: readback.scannedCharacters, sourceLength: source.length, complete: readback.complete } } : {}),
        contextBudget: { modelContextWindowTokens: resolvedBudget.modelContextWindowTokens,
          evidenceTokenLimit: budget.tokenLimit, evidenceCharacterLimit: budget.characterLimit },
      });
    }
  }
  const draftRequest = route.category === 'chat' && session.turns > 0 && !payload.references?.length && !payload.memorySourceIds?.length &&
    previousProposal?.status !== 'pending' ? conversationDraftRequest(payload.prompt) : undefined;
  if (draftRequest) {
    const source = (await readContextSource(context, { sourceId: sessionTranscriptSourceId(session), start: 0, length: 0 }, signal)).source;
    const promptTokens = estimateAITokens(payload.prompt);
    const found = source && await readConversationDraft(context, source, draftRequest,
      budget.characterLimit - payload.prompt.length, budget.tokenLimit - promptTokens, signal);
    if (found?.draft || found?.clarify) {
      const original = found.draft;
      const firstSentence = draftRequest.keepFirstSentence && original
        ? (original.text.match(/^.*?[。！？!?][」』”’"]?/u)?.[0] ?? original.text.split(/\r?\n/u)[0]) : undefined;
      const exceeds = firstSentence && draftRequest.maxCharacters !== undefined && Array.from(firstSentence).length > draftRequest.maxCharacters;
      const clarify = exceeds ? '要保留的首句已经超过要求的字数。要保留原句还是放宽字数限制？' : found.clarify;
      const createdAt = Date.now();
      report(1);
      return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId,
        prompt: payload.prompt, operation: payload.operation, providerProfileId: payload.providerProfileId, promptTemplateId: payload.promptTemplateId,
        contextMode: 'explicit-only', contextIntent: 'analysis', createdAt, expiresAt: createdAt + 10 * 60_000,
        totalCharacters: payload.prompt.length + (original?.length ?? 0), estimatedTokens: promptTokens + (original?.estimatedTokens ?? 0),
        sources: source && original && !clarify ? [{ ...source, start: original.start, length: original.length, text: original.text,
          estimatedTokens: original.estimatedTokens, title: '当前对话中已定位的草稿', reason: 'conversation-memory', complete: true, boundary: 'range' }] : [],
      }, { clarify, ...(original && !clarify ? { conversationDraft: { firstSentence, maxCharacters: draftRequest.maxCharacters } } : {}) });
    }
  }
  const mechanicalCanvasTask = route.mechanical;
  const continuingCanvasTask = route.continuation;
  const canvasHistory = route.category !== 'chat' && route.history;
  const useDraft = route.draft && contentBinding?.ids.length === 1;
  const focusedContent = contentBinding?.ids.length === 1 && !route.history && isFocusedCanvasContentTask(payload.prompt);
  const selectedMemorySourceIds = mechanicalCanvasTask || route.draft || focusedContent ? [] : [...new Set(payload.memorySourceIds ?? [])];
  const selectedMemorySet = new Set(selectedMemorySourceIds);
  const memoryArtifactOwner = new Map<string, string>();
  for (const memory of mechanicalCanvasTask || route.draft ? [] : Object.values(memoryIndexes)) {
    memoryArtifactOwner.set(memory.sourceId, memory.sourceId);
    if (memory.indexNodeId) memoryArtifactOwner.set(memory.indexNodeId, memory.sourceId);
    if (memory.hubNodeId) memoryArtifactOwner.set(memory.hubNodeId, memory.sourceId);
  }
  const boundReferences = (payload.references ?? []).filter((reference) => payload.prompt.includes(reference.token));
  let unboundPrompt = payload.prompt;
  for (const reference of boundReferences) unboundPrompt = unboundPrompt.replaceAll(reference.token, ' ');
  const explicit = [...new Set([
    ...boundReferences.map((reference) => reference.sourceId),
    ...parseExplicitReferences(unboundPrompt),
    ...(contentBinding?.ids ?? []),
  ])];
  const commandText = canvasCommandText(stripOperationCommands(payload.prompt));
  const destination = route.disposition === 'normal' ? naturalResultDestination(commandText, payload.operation) : { input: commandText };
  const command = destination.input;
  const editIntent = operationCreatesWriteback(payload.operation) ? naturalWritebackIntent(command.trim()) : undefined;
  const conversationalFollowup = editIntent?.kind === 'followup' && (!previousProposal?.suggestedTarget?.range || previousProposal.status === 'dismissed');
  const naturalEdit = conversationalFollowup ? undefined : editIntent;
  const externalCatalog = await readContextCatalog(context);
  if (route.operation === 'canvas-control' && (route.textComposition || route.fieldTask || route.restructureTask)) {
    const limits = {
      characters: Math.max(0, budget.characterLimit - payload.prompt.length),
      tokens: Math.max(0, budget.tokenLimit - estimateAITokens(payload.prompt)),
    };
    const sourceId = sessionTranscriptSourceId(session);
    const needsTranscript = route.fieldTask?.kind === 'restore' || route.fieldTask?.kind === 'scan-old';
    const transcript = needsTranscript ? (await readContextSource(context, { sourceId, start: 0, length: 0 }, signal)).source : undefined;
    const { sources = [], ...binding } = route.textComposition
      ? await prepareTextComposition(context, route.textComposition, externalCatalog, boundReferences, session, selectionAtSend, limits, signal)
      : route.fieldTask
      ? await prepareStructuredFields(context, route.fieldTask, externalCatalog, limits, signal, boundReferences, transcript)
      : await prepareCardRestructure(context, route.restructureTask!, externalCatalog, boundReferences, limits, signal);
    const createdAt = Date.now();
    report(1);
    return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId,
      prompt: payload.prompt, operation: payload.operation, providerProfileId: payload.providerProfileId, contextMode: 'explicit-only', sources,
      totalCharacters: payload.prompt.length + sources.reduce((total, source) => total + source.text.length, 0),
      estimatedTokens: estimateAITokens(payload.prompt) + sources.reduce((total, source) => total + estimateAITokens(source.text), 0),
      createdAt, expiresAt: createdAt + 10 * 60_000,
    }, binding);
  }
  const mixedWrite = route.category === 'mixed' ? mixedCanvasWrite(payload.prompt) : undefined;
  let destinationId: string | undefined;
  let readIds: string[] | undefined;
  let clarify: string | undefined;
  if (mixedWrite) {
    const targetText = mixedWrite.destination.replace(/(?:的正文|里|内)$/u, '').trim();
    const targetRef = boundReferences.find(reference => targetText === reference.token);
    const targetName = normalizeCanvasTitle(targetText.replace(/^[「『“"]|[」』”"]$/gu, ''));
    const targets = externalCatalog.filter(source => source.kind === 'text' && (targetRef ? source.sourceId === targetRef.sourceId
      : source.automaticRetrieval !== false && canvasTitleAliases(source.title).includes(targetName)));
    destinationId = targets.length === 1 ? targets[0]!.sourceId : undefined;
    if (!destinationId) clarify = targets.length ? `「${targetText}」有多个匹配，请用 @ 指定要写入的卡片。` : `要写入哪张卡片？请用 @ 指定「${targetText}」。`;
    const readRefs = boundReferences.filter(reference => mixedWrite.readPrompt.includes(reference.token)).map(reference => reference.sourceId);
    const readOperation = /对比|比较/u.test(mixedWrite.readPrompt) ? 'compare' : 'summarize';
    if (!clarify) try {
      const readScope = readRefs.length ? undefined : await bindNaturalSourceScope(context,
        mixedWrite.readPrompt.replace(/这\s*(?:三|四|五|\d+)\s*张(?:卡片?|节点)?/u, '这几个'),
        readOperation, externalCatalog, signal);
      readIds = readRefs.length ? readRefs : readScope?.ids ?? [];
      const count = /这\s*(两|二|三|四|五|\d+)\s*(?:张|个)/u.exec(mixedWrite.readPrompt)?.[1];
      const expected = count && (({ 两: 2, 二: 2, 三: 3, 四: 4, 五: 5 } as Record<string, number>)[count] ?? Number(count));
      if (!readIds.length || (expected && readIds.length !== expected)) clarify = '请用 @ 指定要读取的卡片，或在画布选中原要求中的来源。';
    } catch (error) {
      if (isAbortError(error)) throw error;
      clarify = error instanceof Error ? error.message : '请用 @ 指定要读取的卡片。';
    }
    explicit.length = 0;
    if (!clarify) explicit.push(...new Set([...(readIds ?? []), destinationId!]));
  }
  const naturalScope = explicit.length || naturalEdit ? undefined : await bindNaturalSourceScope(context, command, payload.operation, externalCatalog, signal);
  explicit.push(...(naturalScope?.ids ?? []));
  scopeAssistantContext(context, { sessionId: session.id, explicitSourceIds: explicit });
  const transcriptSourceId = sessionTranscriptSourceId(session);
  const wholeConversation = route.category === 'chat' && !explicit.length &&
    /^(?:请|帮我)?\s*(?:回顾|复盘|总结|汇总|梳理)(?:一下)?(?:这段|本次|本轮)?(?:全部|所有|完整)(?:的)?(?:讨论|对话|聊天记录)[。！!]?$/u.test(command.trim());
  const wholeTranscript = wholeConversation ? (await readContextSource(context, { sourceId: transcriptSourceId, start: 0, length: 0 }, signal)).source : undefined;
  const fullSummary = wholeTranscript ? planFullSourceSummary([wholeTranscript.sourceId], [wholeTranscript], budget)
    : payload.operation === 'summarize' && explicit.length > 0 && (naturalScope?.group || /全文|完整总结|逐段汇总/u.test(command))
      ? planFullSourceSummary(explicit, externalCatalog, budget)
    : undefined;
  const paragraph = /(?:改写|修改|重写|润色)[\s\S]{0,30}?第\s*(\d+)\s*段/u.exec(command) ?? /第\s*(\d+)\s*段[\s\S]{0,30}?(?:改写|修改|重写|润色)/u.exec(command);
  const continuation = /续写|接着写|继续写|从末尾/u.test(command);
  const boundedEdit = (naturalEdit || (explicit.length === 1 && (paragraph || continuation) && operationCreatesWriteback(payload.operation))) &&
    !selectedMemorySet.size && !/历史|上次|之前|结合|参考|查找/u.test(command);
  const contextMode = payload.operation === 'canvas-control' || boundedEdit || fullSummary || conversationalFollowup || (naturalScope?.ids.length && !/历史|之前|记忆/u.test(command))
    ? 'explicit-only' : payload.contextMode ?? 'automatic';
  const contextIntent: AIContextIntent = classifyAIContextIntent(payload.prompt, payload.operation, {
    hasExplicitSource: explicit.length > 0,
    hasSelectedMemory: selectedMemorySet.size > 0,
  });
  const permitsAutomaticRetrieval = contextMode === 'automatic' && contextIntent !== 'conversation' &&
    !(route.category === 'chat' && route.readCanvas && !route.history && !selectedMemorySet.size);
  const scopedMemoryIndexes = selectedMemorySet.size > 0
    ? Object.fromEntries(Object.entries(memoryIndexes).filter(([sourceId, memory]) => selectedMemorySet.has(sourceId) || permitsAutomaticRetrieval && memory.sessionId === session.id))
    : permitsAutomaticRetrieval || (canvasHistory && payload.contextMode !== 'explicit-only') ? memoryIndexes : {};
  const recentValue = !route.excludesHistory && referencesRecentConversationValue(payload.prompt);
  const useTranscript = !clarify && !mixedWrite && (!naturalEdit || recentValue) && !fullSummary &&
    (!mechanicalCanvasTask || continuingCanvasTask) && (!route.lookupOnly || continuingCanvasTask);
  const transcriptMetadata = useTranscript || route.history ? await readContextSource(
    context,
    { sourceId: transcriptSourceId, start: 0, length: 0 },
    signal,
  ) : undefined;
  const baseCatalog = externalCatalog.some((source) => source.sourceId === transcriptSourceId) ||
    !transcriptMetadata?.source
    ? externalCatalog
    : [...externalCatalog, transcriptMetadata.source];
  const memorySources = (await Promise.all(Object.values(scopedMemoryIndexes).filter(memory => memory.enabled !== false).map(async (memory) => {
    try {
      return (await readContextSource(
        context,
        { sourceId: memory.sourceId, start: 0, length: 0 },
        signal,
      )).source;
    } catch {
      return undefined;
    }
  }))).filter((source): source is AIContextSource => Boolean(source));
  const catalog = [...new Map([...baseCatalog, ...memorySources]
    .map((source) => [source.sourceId, source])).values()];
  const mentionQuery = !route.excludesHistory && route.operation === 'general' && route.category === 'chat' ? conversationMentionRequest(payload.prompt) : undefined;
  if (mentionQuery) {
    const allowed = new Set(selectedMemorySet.size ? [transcriptSourceId, ...[...selectedMemorySet].filter(id => memoryIndexes[id]?.enabled !== false)] : explicit.length ? explicit :
      [transcriptSourceId, ...Object.values(scopedMemoryIndexes).filter(memory => memory.enabled !== false).map(memory => memory.sourceId)]);
    const sessions = new Map(Object.values(scopedMemoryIndexes).map(memory => [memory.sourceId, memory.sessionId]));
    sessions.set(transcriptSourceId, session.id);
    const result = await countConversationMentions(context, catalog.filter(source => allowed.has(source.sourceId)), mentionQuery, sessions, signal,
      [...allowed].filter(id => !catalog.some(source => source.sourceId === id)).length);
    const createdAt = Date.now();
    report(1);
    return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'general', contextMode: 'explicit-only', contextIntent: 'memory-recall', sources: result.sources,
      totalCharacters: payload.prompt.length + result.sources.reduce((total, source) => total + source.length, 0), estimatedTokens: 0,
      createdAt, expiresAt: createdAt + 10 * 60_000 }, { localReply: result.reply });
  }
  if (!route.excludesHistory && conversationOpeningRequest(payload.prompt)) {
    const allowed = new Set(selectedMemorySet.size ? [transcriptSourceId, ...[...selectedMemorySet].filter(id => memoryIndexes[id]?.enabled !== false)] : explicit.length ? explicit :
      [transcriptSourceId, ...Object.values(scopedMemoryIndexes).filter(memory => memory.enabled !== false).map(memory => memory.sourceId)]);
    const opening = await readConversationOpening(context, catalog.filter(source => allowed.has(source.sourceId)),
      budget.characterLimit - payload.prompt.length, budget.tokenLimit - estimateAITokens(payload.prompt), signal,
      [...allowed].filter(id => !catalog.some(source => source.sourceId === id)).length);
    const createdAt = Date.now();
    report(1);
    return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
      operation: 'general', contextMode: 'explicit-only', contextIntent: 'memory-recall', sources: opening.sources,
      totalCharacters: payload.prompt.length + opening.sources.reduce((sum, source) => sum + source.text.length, 0), estimatedTokens: 0,
      createdAt, expiresAt: createdAt + 10 * 60_000 }, { localReply: opening.reply });
  }
  let memoryTopicCoverage: AIPreparedContext['memoryTopicRecall'];
  const topicQuery = !route.excludesHistory && route.category === 'chat' ? conversationTopicRequest(payload.prompt) : undefined;
  if (topicQuery) {
    const allowed = new Set(selectedMemorySet.size ? [transcriptSourceId, ...[...selectedMemorySet].filter(id => memoryIndexes[id]?.enabled !== false)] : explicit.length ? explicit :
      [transcriptSourceId, ...Object.values(scopedMemoryIndexes).filter(memory => memory.enabled !== false).map(memory => memory.sourceId)]);
    const history = await readTopicHistory(context, catalog.filter(source => allowed.has(source.sourceId)), topicQuery,
      budget.characterLimit - payload.prompt.length, budget.tokenLimit - estimateAITokens(payload.prompt), signal);
    const unavailableOriginals = [...allowed].filter(id => !catalog.some(source => source.sourceId === id)).length;
    if (unavailableOriginals) { history.coverage.originals += unavailableOriginals; history.coverage.complete = false; }
    memoryTopicCoverage = history.coverage;
    if (history.sources.length) {
      const createdAt = Date.now();
      report(1);
      const unresolved = history.conflicts.some(conflict => conflict.resolution === 'unresolved');
      return completePreparation({ id: preparationId, sessionId: session.id, assistantId: payload.assistantId, prompt: payload.prompt,
        operation: payload.operation, providerProfileId: payload.providerProfileId, promptTemplateId: payload.promptTemplateId,
        contextIntent: 'memory-recall', contextMode: payload.contextMode, selectedMemorySourceIds,
        sources: history.sources, memoryTopicRecall: history.coverage, memoryConflicts: history.conflicts,
        ...(unresolved ? { review: { reason: 'unresolved-memory-conflict' as const, message: '相关原文中存在尚未解决的版本冲突，请核对来源。' } } : {}),
        totalCharacters: payload.prompt.length + history.sources.reduce((sum, source) => sum + source.length, 0),
        estimatedTokens: estimateAITokens(payload.prompt) + history.sources.reduce((sum, source) => sum + (source.estimatedTokens ?? 0), 0),
        contextBudget: { evidenceTokenLimit: budget.tokenLimit, evidenceCharacterLimit: budget.characterLimit, modelContextWindowTokens: resolvedBudget.modelContextWindowTokens },
        createdAt, expiresAt: createdAt + 10 * 60_000 });
    }
  }
  report(0.15);
  const sources: AIPreparedSource[] = [];
  let conversationReadback: AIPreparedContext['conversationReadback'];
  let writebackTarget: AIPreparedContext['writebackTarget'];
  let remainingCharacters = Math.max(0, budget.characterLimit - payload.prompt.length);
  let remainingTokens = Math.max(0, budget.tokenLimit - estimateAITokens(payload.prompt));
  const add = (source: AIPreparedSource) => {
    const existingIndex = sources.findIndex(item => item.sourceId === source.sourceId && item.revision === source.revision &&
      item.start <= source.start + source.text.length && source.start <= item.start + item.text.length);
    if (existingIndex >= 0) {
      const previous = sources[existingIndex]!;
      const overlapStart = Math.max(previous.start, source.start);
      const overlapEnd = Math.min(previous.start + previous.text.length, source.start + source.text.length);
      if (previous.text.slice(overlapStart - previous.start, overlapEnd - previous.start) !==
        source.text.slice(overlapStart - source.start, overlapEnd - source.start)) return false;
      const first = previous.start <= source.start ? previous : source;
      const last = previous.start + previous.text.length >= source.start + source.text.length ? previous : source;
      const text = first.text + last.text.slice(Math.max(0, first.start + first.text.length - last.start));
      const addedCharacters = text.length - previous.text.length;
      const estimatedTokens = estimateAITokens(text);
      const addedTokens = estimatedTokens - (previous.estimatedTokens ?? estimateAITokens(previous.text));
      if (addedCharacters > remainingCharacters || addedTokens > remainingTokens) return false;
      sources[existingIndex] = { ...previous, start: first.start, length: text.length, text, estimatedTokens,
        complete: previous.complete !== false && source.complete !== false, boundary: 'range' };
      remainingCharacters -= addedCharacters;
      remainingTokens -= addedTokens;
      return true;
    }
    if (remainingCharacters <= 0 || remainingTokens <= 0) return false;
    const estimatedTokens = estimateAITokens(source.text);
    if (!source.text || source.text.length > remainingCharacters || estimatedTokens > remainingTokens) return false;
    sources.push({ ...source, length: source.text.length, estimatedTokens });
    remainingCharacters -= source.text.length;
    remainingTokens -= estimatedTokens;
    return true;
  };

  if (naturalEdit) {
    writebackTarget = await bindNaturalWriteback(context, naturalEdit, catalog, explicit, previousProposal, signal);
    const source = catalog.find(item => item.sourceId === writebackTarget?.nodeId);
    if (!source || !writebackTarget) throw new Error('没有找到可改写的正文。');
    const block = await readBoundWriteback(context, source, writebackTarget, remainingCharacters, remainingTokens, signal);
    const evidence = { ...source, ...block, reason: 'explicit-reference' as const, boundary: 'range' as const, complete: true };
    if (block.length === 0 && writebackTarget.mode === 'append') sources.push(evidence);
    else if (!add(evidence)) throw new Error('目标正文超过本轮预算。');
  }
  const previousDraft = naturalEdit?.kind === 'followup' && previousProposal?.status === 'pending' ? previousProposal.text : undefined;
  const explicitCanvasIds: string[] = [];
  const taskInstructions = naturalEdit ? writebackTaskInstructions(payload.prompt, naturalEdit.kind === 'followup' ? previousProposal?.taskInstructions : []) : undefined;
  const carriedInstructions = taskInstructions?.filter(instruction => !payload.prompt.includes(instruction)).join('\n') ?? '';
  remainingCharacters -= carriedInstructions.length;
  remainingTokens -= estimateAITokens(carriedInstructions);
  if (remainingCharacters < 0 || remainingTokens < 0) throw new Error('任务约束和目标正文合计超出本轮预算，请缩小目标范围。');
  if (previousDraft && (previousDraft.length > remainingCharacters || estimateAITokens(previousDraft) > remainingTokens)) {
    throw new Error('上一版草稿超过本轮预算，请先应用草稿，再选中要继续调整的段落。');
  }
  for (const reference of naturalEdit || fullSummary ? [] : explicit) {
    const source = catalog.find((candidate) => candidate.sourceId === reference ||
      candidate.title.toLocaleLowerCase('zh-CN') === reference.toLocaleLowerCase('zh-CN'));
    if (!source) throw new Error(`没有找到 @ 引用：“${reference}”`);
    if (payload.operation === 'canvas-control') explicitCanvasIds.push(source.sourceId);
    if (explicit.length === 1 && paragraph && (operationCreatesWriteback(payload.operation) || payload.operation === 'canvas-control')) {
      const target = await readParagraphTarget(context, source, Number(paragraph[1]), signal);
      if (!add({ ...source, start: target.contextStart, length: target.text.length, text: target.text, reason: 'explicit-reference', boundary: 'range', complete: true })) throw new Error('目标段落超过本轮正文预算，请缩小修改范围');
      writebackTarget = { nodeId: source.sourceId, expectedRevision: source.revision, start: target.start, end: target.end, mode: 'replace' };
      continue;
    }
    const purpose = route.purpose;
    const omitBody = route.mechanical && !(route.history || route.draft) ||
      (purpose === 'appearance' && !/设计|方案|主题|根据|协调|参考|推荐|想法/u.test(canvasCommandText(payload.prompt))) ||
      (reference === destinationId && !readIds?.includes(reference));
    if (payload.operation === 'canvas-control' && (omitBody || source.length === 0)) {
      sources.push({ ...source, start: 0, length: 0, text: '', reason: 'explicit-reference', complete: true });
      continue;
    }
    if (continuation && explicit.length === 1) writebackTarget = { nodeId: source.sourceId, expectedRevision: source.revision, start: source.length, end: source.length, mode: 'append' };
    const readBlock = continuation ? readTailEvidenceBlock : readHeadEvidenceBlock;
    const block = await readBlock(
      context,
      source,
      Math.min(useDraft ? Math.min(1_200, Math.floor(remainingCharacters / 4)) : 3_500, remainingCharacters,
        naturalScope || mixedWrite ? Math.floor(budget.characterLimit / explicit.length) : Infinity),
      Math.min(remainingTokens, naturalScope || mixedWrite ? Math.floor(budget.tokenLimit / explicit.length) : Infinity),
      signal,
    );
    if (block.text) add({ ...source, ...block, reason: 'explicit-reference' });
    else if (mixedWrite) sources.push({ ...source, start: 0, length: 0, text: '', reason: 'explicit-reference', complete: source.length === 0 });
    else if (naturalScope?.ids.length) sources.push({ ...source, start: 0, length: 0, text: '', reason: 'explicit-reference', complete: source.length === 0 });
  }
  report(0.25);

  const transcriptMeta = catalog.find((source) => source.sourceId === transcriptSourceId);
  const exactHistory = !route.excludesHistory && !clarify && transcriptMeta?.length && exactHistoryRequest(payload.prompt);
  let exactHistoryFound = false;
  if (transcriptMeta && exactHistory) {
    const started = performance.now();
    const recalled = await recallConversation(context, transcriptMeta, payload.prompt, remainingCharacters, remainingTokens, signal);
    let sent = 0;
    for (const { start, length, text, estimatedTokens } of recalled.evidence) {
      if (add({ ...transcriptMeta, start, length, text, estimatedTokens, reason: 'conversation-memory', boundary: 'conversation-turn', complete: true })) sent++;
    }
    exactHistoryFound = sent > 0;
    if (recalled.ambiguousSubjects.length && !selectedMemorySet.size) {
      clarify = `找到多个对象的历史记录。你指的是${recalled.ambiguousSubjects.map(subject => '「' + subject + '」').join('、')}中的哪一个？`;
    } else if (recalled.competing && recalled.evidence.length > 1) {
      const differences = [...new Set(recalled.evidence.map(item => item.text.replace(/^\[[^\]\r\n]+\][ \t]*\r?\n/u, '').trim()))];
      if (differences.length > 1) clarify = '这些已确认的记录没有明确的替代关系。请选一项继续。\n' +
        recalled.evidence.map(item => `第 ${item.turn} 轮 · ${item.text.replace(/^\[[^\]\r\n]+\][ \t]*\r?\n/u, '').trim().slice(0, 260)}`).join('\n');
    }
    context.signals?.emit(OPERATION_LOG_STAGE_V2, { id: createId('ai-history-read'), relatedId: preparationId,
      phase: 'canvas-read', state: 'completed', elapsedMs: performance.now() - started, count: recalled.reads,
      detail: { step: 'read', route: 'local', scope: 'conversation', matched: sent, candidates: recalled.candidates,
        reason: recalled.boundedOut ? 'scope-limit' : sent ? 'local-rule' : 'empty-targets',
        readCharacters: recalled.evidence.reduce((total, entry) => total + entry.length, 0) },
    } satisfies OperationStageUpdateV2);
  }
  let canvasDraftBound = false;
  if (transcriptMeta?.length && useTranscript && !exactHistoryFound && !clarify) {
    const draft = useDraft ? await readCanvasDraftEvidence(context, transcriptMeta, remainingCharacters, remainingTokens, signal,
      { topic: canvasDraftTopic(payload.prompt) }) : undefined;
    const block = useDraft ? draft : await readTailEvidenceBlock(
      context,
      transcriptMeta,
      Math.min(mechanicalCanvasTask ? 1_000 : budget.transcriptWindow, remainingCharacters),
      remainingTokens,
      signal,
    );
    if (block?.text) canvasDraftBound = add({ ...transcriptMeta, ...block, reason: 'recent-conversation' }) && draft?.complete === true;
    else if (draft) {
      sources.push({ ...transcriptMeta, ...draft, complete: false, reason: 'recent-conversation' });
      clarify = '上一版草稿超出本轮可用范围。请指定要填入的段落。';
    }
    if (!useDraft && route.category === 'chat' && block && transcriptMeta.length > block.length) {
      const readback = await readConversationReadback(context, transcriptMeta, payload.prompt, remainingCharacters, remainingTokens, [block], signal);
      for (const excerpt of readback.sources) add(excerpt);
      conversationReadback = { version: 1, scannedCharacters: readback.scannedCharacters, sourceLength: transcriptMeta.length, complete: readback.complete };
    }
  }
  if (useDraft && !canvasDraftBound && !clarify) clarify = '没有找到可原样写入的完整草稿。请贴出要写入的正文，或指定上一段草稿。';

  const memoryMatchSet = matchConversationMemories(payload.prompt, exactHistoryFound && !selectedMemorySet.size ? {} : scopedMemoryIndexes, selectedMemorySet);
  const memoryMatches = memoryMatchSet.matches;
  const memoryIssues: NonNullable<AIPreparedContext['memoryIssues']> = [];
  const usableMemoryMatches: MemoryMatch[] = [];
  const staleMemoryMatches: MemoryMatch[] = [];
  for (const match of memoryMatches) {
    const source = catalog.find((candidate) => candidate.sourceId === match.index.sourceId);
    const reason = !source
      ? 'source-missing'
      : match.index.schemaVersion === 2 && source.revision !== match.index.sourceRevision
        ? 'source-revision-changed'
        : undefined;
    if (!reason) {
      usableMemoryMatches.push(match);
      continue;
    }
    memoryIssues.push({
      sourceId: match.index.sourceId,
      title: match.index.title,
      reason,
      ...(reason === 'source-revision-changed' ? { recovery: 'rebuild-pending' as const } : {}),
    });
    if (reason === 'source-revision-changed' && source) staleMemoryMatches.push(match);
  }
  const memoryConflicts = detectMemoryConflicts(
    usableMemoryMatches.map((match) => match.index),
    payload.prompt,
  );
  const evidenceMatches = orderMemoryMatches(
    [...usableMemoryMatches, ...staleMemoryMatches],
    new Set<number>(),
  );
  const evidenceCoveredBranches = new Set<number>();
  let incompleteBlocksSkipped = 0;
  const staleCandidatesRecovered = new Set<string>();
  for (let anchorPass = 0; anchorPass < 2; anchorPass += 1) {
    const ordered = orderMemoryMatches(evidenceMatches, evidenceCoveredBranches);
    for (const match of ordered) {
      if (remainingCharacters < 80 || remainingTokens < 24) break;
      const source = catalog.find((candidate) => candidate.sourceId === match.index.sourceId);
      if (!source) continue;
      const explicitlySelected = selectedMemorySet.has(match.index.sourceId);
      const selectedWithoutLexicalAnchor = explicitlySelected && match.anchorStarts.length === 0;
      const anchorStarts = match.anchorStarts.length > 0
        ? match.anchorStarts
        : [explicitlySelected ? Math.max(0, source.length - 1) : 0];
      const anchorStart = anchorStarts[anchorPass];
      if (anchorStart === undefined) continue;
      const maxLength = Math.min(
        selectedWithoutLexicalAnchor && selectedMemorySet.size === 1
          ? budget.transcriptWindow
          : MEMORY_SOURCE_WINDOW,
        remainingCharacters,
      );
      const block = selectedWithoutLexicalAnchor
        ? await readTailEvidenceBlock(context, source, maxLength, remainingTokens, signal)
        : await readNaturalEvidenceBlock(
            context,
            source,
            anchorStart,
            maxLength,
            remainingTokens,
            signal,
          );
      if (!block.text) continue;
      if (!block.complete) {
        incompleteBlocksSkipped += 1;
        continue;
      }
      const stale = source.revision !== match.index.sourceRevision;
      if (stale && !explicitlySelected && !staleEvidenceStillMatches(block.text, match, payload.prompt)) continue;
      const added = add({
        ...source,
        ...block,
        reason: 'conversation-memory',
        ...(stale ? { staleIndexRevision: match.index.sourceRevision } : {}),
      });
      if (!added) continue;
      for (const branchIndex of match.coveredBranches) evidenceCoveredBranches.add(branchIndex);
      if (stale) {
        staleCandidatesRecovered.add(match.index.sourceId);
        const issue = memoryIssues.find((item) =>
          item.sourceId === match.index.sourceId && item.reason === 'source-revision-changed');
        if (issue) issue.recovery = 'current-source-verified';
      }
    }
  }
  report(0.5);

  const terms = extractTerms(payload.prompt);
  let retrievalDetails: SemanticRetrievalResult | undefined;
  if (!exactHistoryFound && permitsAutomaticRetrieval && remainingCharacters > 0 && remainingTokens > 0 && terms.length > 0) {
    try {
      let contributions: AIContextSearchContribution[] = [];
      try {
        contributions = await context.capabilities.requestAll<AIContextSearchContribution>(
          'context.search@3',
          { terms, query: stripOperationCommands(payload.prompt), maxResults: 12 },
          signal,
        );
      } catch (error) {
        if (isAbortError(error)) throw error;
        context.diagnostics.warn('混合检索暂不可用，回退到旧版索引', error);
      }
      if (contributions.length === 0) {
        try {
          contributions = await context.capabilities.requestAll<AIContextSearchContribution>(
            'context.search@2',
            { terms, query: stripOperationCommands(payload.prompt), maxResults: 12 },
            signal,
          );
        } catch (error) {
          if (isAbortError(error)) throw error;
          context.diagnostics.warn('索引检索暂不可用，回退到内容提供者检索', error);
        }
      }
      if (contributions.length === 0) {
        contributions = await context.capabilities.requestAll<AIContextSearchContribution>(
          'context.search@1',
          { terms, maxResults: 12 },
          signal,
        );
      }
      let semantic: AIContextSearchContribution[] = [];
      try {
        const query = { terms, query: stripOperationCommands(payload.prompt), maxResults: 12,
          ...(selectedMemorySet.size ? { sourceIds: [...selectedMemorySet].slice(0, 100) } : {}) };
        try {
          if (route.category !== 'chat') {
            semantic = await context.capabilities.requestAll<AIContextSearchContribution>('context.localSemanticSearch@1', query, signal);
          } else {
            retrievalDetails = await context.capabilities.request<SemanticRetrievalResult>('context.semanticSearch@3', {
              ...query, lexicalHits: new Set(contributions.flatMap(part => part.hits.map(hit => hit.source.sourceId))).size,
            }, signal);
            semantic = retrievalDetails.contributions;
          }
        } catch (error) {
          if (!isCapabilityUnavailable(error, 'context.semanticSearch@3')) throw error;
          semantic = await context.capabilities.requestAll<AIContextSearchContribution>('context.localSemanticSearch@1', query, signal);
        }
      } catch (error) {
        if (isAbortError(error)) throw error;
        context.diagnostics.warn('语义检索暂不可用，继续使用关键词结果', error);
      }
      const hits = mergeContextSearchContributions([...contributions, ...semantic]);
      for (const hit of hits) {
        const memoryOwner = memoryArtifactOwner.get(hit.source.sourceId);
        if (selectedMemorySet.size > 0 && memoryOwner && !selectedMemorySet.has(memoryOwner)) continue;
        if (sources.some((source) => source.sourceId === hit.source.sourceId) ||
          remainingCharacters <= 0 || remainingTokens <= 0) continue;
        const block = await readNaturalEvidenceBlock(
          context,
          hit.source,
          hit.start,
          Math.min(1_500, remainingCharacters),
          remainingTokens,
          signal,
        );
        if (block.text && block.complete) add({ ...hit.source, ...block, reason: 'keyword-match' });
        else if (block.text) incompleteBlocksSkipped += 1;
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
      context.diagnostics.warn('可选的 AI 关键词检索不可用', error);
    }
  }
  report(1);
  const createdAt = Date.now();
  const evidenceMemoryIds = new Set(sources
    .filter((source) => source.reason === 'conversation-memory' || selectedMemorySet.has(source.sourceId))
    .map((source) => source.sourceId));
  const deferredMemories = Math.max(0, memoryMatchSet.report.candidatesMatched - evidenceMemoryIds.size);
  const totalCharacters = payload.prompt.length + (previousDraft?.length ?? 0) + carriedInstructions.length + sources.reduce((total, source) => total + source.text.length, 0);
  const estimatedTokens = estimateAITokens(payload.prompt) + estimateAITokens(previousDraft ?? '') + estimateAITokens(carriedInstructions) +
    sources.reduce((total, source) => total + (source.estimatedTokens ?? estimateAITokens(source.text)), 0);
  const unresolvedConflictCount = memoryConflicts.filter((conflict) => conflict.resolution === 'unresolved').length;
  const changesMemoryState = /(^|[\s，。！？、；：,.!?;:])@(确认|修改|废弃|分支)(?=\s|$|[，。！？、；：,.!?;:])/u
    .test(payload.prompt);
  const review = fullSummary
    ? { reason: 'full-source-summary' as const, message: `将分批读取 ${fullSummary.sources.length} 个来源的全文（${fullSummary.characters.toLocaleString()} 字符）。确认后发送至当前模型。` }
    : unresolvedConflictCount > 0
    ? {
        reason: 'unresolved-memory-conflict' as const,
        message: `发现 ${unresolvedConflictCount} 项尚未解决的历史信息冲突，请确认后继续`,
      }
    : changesMemoryState
      ? {
          reason: 'memory-state-change' as const,
          message: '本次要求会确认或改变历史信息状态，请确认后继续',
        }
      : undefined;
  return completePreparation({
    id: preparationId,
    ...(conversationReadback ? { conversationReadback } : {}),
    stableMemoryOrientation: stableMemoryContext({ sources, memoryConflicts } as AIPreparedContext, scopedMemoryIndexes),
    ...(taskInstructions?.length ? { taskInstructions } : {}),
    ...(retrievalDetails ? { retrievalDetails: { ...retrievalDetails, contributions: [] } } : {}),
    sessionId: session.id,
    ...(payload.assistantId ? { assistantId: payload.assistantId } : {}),
    prompt: payload.prompt,
    operation: payload.operation,
    ...(writebackTarget && !destination.title ? { writebackTarget } : {}),
    ...(destination.title ? { outputNodeTitle: destination.title } : {}),
    ...(fullSummary ? { fullSummary } : {}),
    ...(previousDraft && previousProposal ? { previousWritebackProposalId: previousProposal.id, previousWritebackDraft: previousDraft } : {}),
    ...(payload.providerProfileId ? { providerProfileId: payload.providerProfileId } : {}),
    ...(payload.webSearchEnabled ? { webSearchEnabled: true } : {}),
    ...(payload.promptTemplateId ? { promptTemplateId: payload.promptTemplateId } : {}),
    ...(selectedMemorySourceIds.length > 0 ? { selectedMemorySourceIds } : {}),
    ...(contextMode === 'explicit-only' ? { contextMode } : {}),
    contextIntent,
    createdAt,
    expiresAt: createdAt + 10 * 60_000,
    totalCharacters,
    estimatedTokens,
    contextBudget: {
      ...(resolvedBudget.modelContextWindowTokens
        ? { modelContextWindowTokens: resolvedBudget.modelContextWindowTokens }
        : {}),
      evidenceTokenLimit: budget.tokenLimit,
      evidenceCharacterLimit: budget.characterLimit,
    },
    sources,
    memoryConflicts,
    memoryIssues,
    ...(review ? { review } : {}),
    memoryRetrieval: {
      ...memoryMatchSet.report,
      usableCandidates: evidenceMatches.length,
      evidenceMemories: evidenceMemoryIds.size,
      deferredMemories,
      contextBudgetExhausted: deferredMemories > 0 &&
        (remainingCharacters < budget.minimumMemoryWindow || remainingTokens < 160),
      evidenceCoveredBranches: evidenceCoveredBranches.size,
      incompleteBlocksSkipped,
      staleCandidates: staleMemoryMatches.length,
      staleCandidatesRecovered: staleCandidatesRecovered.size,
    },
    ...(memoryTopicCoverage ? { memoryTopicRecall: memoryTopicCoverage } : {}),
  }, { destinationId, readIds, clarify, contentTargetId: contentBinding?.ids.length === 1 ? contentBinding.ids[0] : undefined,
    explicitCanvasIds, canvasDraftBound });
}

export function deriveAIContextBudget(contextWindowTokens?: number): Readonly<AIContextBudget> {
  if (!Number.isInteger(contextWindowTokens) || (contextWindowTokens ?? 0) < 4_000) {
    return DEFAULT_AI_CONTEXT_BUDGET;
  }
  const tokenLimit = clamp(Math.floor(contextWindowTokens! * 0.375), 1_500, 36_000);
  const characterLimit = tokenLimit * 2;
  return Object.freeze({
    tokenLimit,
    characterLimit,
    transcriptWindow: clamp(Math.floor(characterLimit * 0.65), 1_600, 48_000),
    minimumMemoryWindow: clamp(Math.floor(characterLimit * 0.04), 240, 1_200),
  });
}

async function resolveAIContextBudget(
  context: PluginContext,
  profileId: string | undefined,
  signal: AbortSignal,
): Promise<{ budget: Readonly<AIContextBudget>; modelContextWindowTokens?: number }> {
  try {
    const catalog = await context.capabilities.request<AIProviderCatalog>(
      'ai.provider.catalog@1',
      undefined,
      signal,
    );
    const option = catalog.options.find((candidate) => candidate.id === profileId) ??
      catalog.options.find((candidate) => candidate.id === catalog.activeId) ?? catalog.options[0];
    return {
      budget: deriveAIContextBudget(option?.contextWindowTokens),
      modelContextWindowTokens: option?.contextWindowTokens,
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return { budget: DEFAULT_AI_CONTEXT_BUDGET };
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function parseExplicitReferences(prompt: string): string[] {
  const linkedPattern = /@\[[^\]\r\n]{1,120}\]\((node:[a-z0-9:-]+)\)/giu;
  const linkedIds = [...prompt.matchAll(linkedPattern)].map((match) => match[1]);
  const withoutLinkedReferences = prompt.replace(linkedPattern, ' ');
  const bracketed = [...withoutLinkedReferences.matchAll(/@\[([^\]\r\n]{1,120})\]/gu)]
    .map((match) => match[1].trim());
  const ids = [...withoutLinkedReferences.matchAll(/@(node:[a-z0-9:-]+)/giu)].map((match) => match[1]);
  return [...new Set([...linkedIds, ...bracketed, ...ids])];
}

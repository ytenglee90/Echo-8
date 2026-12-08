import { createId, type PluginContext, type TaskHandle, type CommandOutcome } from '../../core/contracts.ts';
import { OPERATION_LOG_STAGE, OPERATION_LOG_STAGE_V2, type OperationStageUpdate, type OperationStageUpdateV2 } from '../../protocols/operation-log.ts';
import type {
  AIGenerateResult,
  AIMemoryIndexRecord,
  AIPreparedContext,
  AISessionRecord,
  AIStatusSignal,
  AIProposalRecord,
} from '../../protocols/ai.ts';
import { explicitAtOperation } from './command-parser.ts';
import { classifyAITurn, isCanvasReceiptTurn } from './turn-route.ts';
import { canvasCommandText } from '../../services/ai-task-route.ts';
import { catalogUsesSelection } from '../../services/workspace-catalog-intent.ts';
import { naturalWritebackIntent } from './natural-writeback.ts';
import { naturalMemoryDirective } from './memory-suggestion.ts';
import { LOCAL_LANGUAGE_TIMEOUT_MS, mayUseLocalLanguage } from './local-turn-routing.ts';
import { CANVAS_CONTROL_RESUME, CANVAS_CONTROL_RESULT, type CanvasControlResume, type CanvasControlResult } from '../../protocols/canvas-control.ts';
import {
  isGenerationCancelPayload,
  isGenerationRetryPayload,
  isPreparationIdPayload,
  isPreparePayload,
  type GenerationCancelPayload,
  type GenerationRetryPayload,
  type PreparationIdPayload,
  type PreparePayload,
} from './command-payloads.ts';
import { prepareAIContext } from './context-preparation.ts';
import { assistantMemoryGrants } from './assistant-access.ts';
import type { PersonalTurn } from './personal-preferences.ts';
import {
  readContextSourceRevision,
  revalidatePreparedSources,
} from './context-source-reader.ts';
import { isAbortError } from './runtime-errors.ts';
import { advanceConversationState, readConversationState } from './conversation-state.ts';
import {
  AI_SESSION_NAMESPACE,
  formatAITranscriptEntry,
  planTranscriptAppend,
  sessionTranscriptSourceId,
} from './transcript-storage.ts';
import { collaborationConversation, collaborationManagerRoute } from './collaboration-manager.ts';
import { roleCapabilities } from './role-access.ts';
import {
  AI_GENERATION_ACTION_TTL_MS,
  type AIGenerationAction,
  type AIAssistantInstanceState,
  type AIAssistantState,
} from './types.ts';

export type PreparedGeneration = AIPreparedContext & {
  originalPrompt?:string;
  workflowInteraction?:import('../../protocols/assistant-workbench.ts').WorkflowTakeover;
  usageTaskId?: string;
  transcriptRevisionAfterUser?: number;
  transcriptRevisionAfterAssistant?: number;
  followupAction?: 'retry' | 'repeat';
  userEntryStart?: number;
  userEntryLength?: number;
  userTurn?: number;
  replayRequest?: PreparePayload;
  selectionAtSend?: string[];
  appliedItemsMessage?: string;
};

export interface AIRequestRuntimeOptions {
  collaborationInteraction?(sessionId:string):import('../../protocols/assistant-workbench.ts').WorkflowTakeover|undefined;
  bindCanvasTask?(prepared:AIPreparedContext,outcome:CommandOutcome<{queued:true}>):Promise<CommandOutcome<{queued:true}>>;
  collaborationBusy?(sessionId: string): boolean;
  cancelConversation?(sessionId: string): boolean;
  planPersonalTurn?(prompt: string, sessionId: string, previousPrompt?: string): PersonalTurn | undefined | Promise<PersonalTurn | undefined>;
  observeAppliedPreference?(prompt: string, sessionId: string, preparationId: string): Promise<void>;
  preparations: Map<string, PreparedGeneration>;
  preparationTasks: Map<string, TaskHandle<AIPreparedContext>>;
  generationTasks: Map<string, TaskHandle<AIGenerateResult>>;
  generationStateBySession: Map<
    string,
    AIAssistantState['generationRuntimeBySession'][string]
  >;
  generationActionBySession: Map<string, AIGenerationAction>;
  lastPrepareRequestBySession: Map<string, PreparePayload>;
  lastMemoryUseBySession: Map<
    string,
    AIAssistantState['lastMemoryUseBySession'][string]
  >;
  readSessions(): Record<string, AISessionRecord>;
  readMemoryIndexes(): Record<string, AIMemoryIndexRecord>;
  readAssistantInstances(): AIAssistantInstanceState[];
  readProposals?(): Record<string, AIProposalRecord>;
}

export function registerAIRequestRuntime(
  context: PluginContext,
  options: AIRequestRuntimeOptions,
): void {
  context.signals.subscribe<CanvasControlResult>(CANVAS_CONTROL_RESULT, message => {
    if (message.sourcePlugin !== 'canvas-control') return;
    const result = message.payload;
    const previous = options.lastPrepareRequestBySession.get(result.sessionId);
    if (!previous || previous.prompt !== result.prompt || options.generationTasks.has(result.sessionId)) return;
    if (result.status === 'applied' && result.verification === 'verified' && result.count >= 2) {
      void options.observeAppliedPreference?.(result.prompt, result.sessionId, result.preparationId)
        .catch(error => context.diagnostics.warn('记录偏好候选失败', error));
    }
    context.signals.emit('ai.status', { sessionId: result.sessionId, state: result.status === 'failed' ? 'error' : 'complete',
      message: result.status === 'applied' ? result.message ?? `已在画布应用 ${result.count} 项操作；${result.verification === 'verified' ? '已完成回读核对，可一次撤销。' : result.verification ? '回读核对尚未通过，请查看画布控制。' : '可一次撤销。'}` :
        result.status === 'dismissed' ? '已放弃这份画布计划。' : '画布提交失败，请查看实时操作日志。' } satisfies AIStatusSignal);
  });
  context.signals.subscribe<CanvasControlResume>(CANVAS_CONTROL_RESUME, message => {
    if (message.sourcePlugin !== 'canvas-control') return;
    const input = message.payload;
    const previous = options.lastPrepareRequestBySession.get(input.sessionId);
    if (!previous || previous.prompt !== input.prompt || !options.readSessions()[input.sessionId]) return;
    if (!input.sourceIds.length || input.sourceIds.length > 32) return;
    context.commands.defer('ai.context.prepare', { ...previous, autoStart: true,
      references: input.sourceIds.map(sourceId => ({ sourceId, token: input.prompt })) });
  });
  context.commands.register<PreparePayload, { taskId: string }>({
    type: 'ai.context.prepare',
    validate: isPreparePayload,
    handle: async (payload) => {
      const originalPrompt=payload.prompt,interaction=options.collaborationInteraction?.(payload.sessionId);
      if(interaction?.mode==='discuss')payload={...payload,prompt:'只讨论，不修改画布。'+payload.prompt,operation:'general'};
      if(interaction?.mode==='edit'&&interaction.targetId)payload={...payload,references:[{sourceId:interaction.targetId,token:'当前成果'},...payload.references??[]]};
      const session = options.readSessions()[payload.sessionId];
      if (!session) throw new Error('AI 对话已经不存在');
      if (options.collaborationBusy?.(session.id)) throw new Error('这个助手正在执行协作任务，请完成或取消后再发送对话');
      const boundAssistant = payload.assistantId
        ? options.readAssistantInstances().find((assistant) =>
            assistant.id === payload.assistantId && assistant.sessionId === payload.sessionId)
        : undefined;
      if (payload.assistantId && !boundAssistant) throw new Error('当前 AI 助手窗口已经不存在');
      const explicit = explicitAtOperation(payload.prompt);
      const manager = !explicit && collaborationConversation(boundAssistant?.agentOptions ?? payload.agentOptions,roleCapabilities(context,boundAssistant?.agentOptions??payload.agentOptions,payload.sessionId).length>0,payload.prompt,payload.providerProfileId);
      const route = manager ? collaborationManagerRoute(payload.prompt) : classifyAITurn(payload.prompt, explicit, payload.operation);
      const personalTurn = !manager && options.planPersonalTurn && !explicit && !route.archiveSession && !route.compound && !route.applyItems &&
        (!route.workspaceSteps && !route.catalogIntent && !route.native || route.local?.kind === 'arrange') ? await options.planPersonalTurn?.(
        payload.prompt, session.id, options.lastPrepareRequestBySession.get(session.id)?.prompt,
      ) : undefined;
      const selectionAtSend = route.compound || catalogUsesSelection(route.catalogIntent) || route.workspaceSteps?.some(step => step.selection) ||
        personalTurn?.instruction || route.operation === 'canvas-control' && /选中|选区/u.test(payload.prompt)
        ? (await context.capabilities.request<{ ids: string[] }>('selection.read@1').catch(() => undefined))?.ids : undefined;
      const mayLoadLocalLanguage = !manager && !personalTurn && !route.archiveSession && (!explicit || explicit === 'canvas-control') && !naturalMemoryDirective(payload.prompt) && mayUseLocalLanguage(payload.prompt, route);
      const normalizedPayload: PreparePayload = {
        ...payload,
        memorySourceIds: assistantMemoryGrants(context, session.id),
        operation: manager ? 'general' : personalTurn?.instruction ? 'canvas-control' : personalTurn?.reply ? 'general' :
          route.operation === 'general' && route.disposition === 'normal' && !explicit && naturalWritebackIntent(canvasCommandText(payload.prompt).trim())
          ? 'rewrite' : route.operation,
        ...(boundAssistant
          ? {
              memorySourceIds: boundAssistant.memorySourceIds ?? [],
              contextMode: manager ? 'explicit-only' : boundAssistant.contextMode ?? 'automatic',
              webSearchEnabled: boundAssistant.webSearchEnabled === true,
              agentOptions: boundAssistant.agentOptions,
            }
          : {}),
      };
      options.lastPrepareRequestBySession.set(session.id, normalizedPayload);
      options.generationActionBySession.delete(session.id);
      options.generationStateBySession.delete(session.id);
      options.preparationTasks.get(session.id)?.cancel();
      const preparationMessage = mayLoadLocalLanguage ? '正在解析指令并核对工作区' : '正在按目录与关键词准备上下文';
      options.generationStateBySession.set(session.id, {
        state: 'preparing', message: preparationMessage, sequence: 0, text: '', reasoning: '',
      });
      context.signals.emit('ai.state.invalidated');
      context.signals.emit('ai.status', {
        state: 'preparing',
        message: preparationMessage,
        sessionId: session.id,
      } satisfies AIStatusSignal);
      const preparationId = createId('ai-context');
      const local = route.operation === 'canvas-control' || route.clarification || route.applyItems || route.native;
      context.signals.emit(OPERATION_LOG_STAGE_V2, {
        id: preparationId, relatedId: preparationId, phase: 'ai-routing', state: 'completed',
        detail: { step: 'route', route: normalizedPayload.operation !== 'canvas-control' ? 'conversation' :
          local ? 'local' : 'model',
          reason: normalizedPayload.operation === 'canvas-control' ? local ? 'local-rule' : 'model-plan' : undefined },
      } satisfies OperationStageUpdateV2);
      const task = context.tasks.schedule<AIPreparedContext>({
        category: 'ai-context-retrieval',
        operationLogRelatedId: preparationId,
        label: '正在准备 AI 上下文',
        priority: 18,
        timeoutMs: 2 * 60_000 + (mayLoadLocalLanguage ? LOCAL_LANGUAGE_TIMEOUT_MS : 0),
        estimatedCost: 4,
        run: (signal, report) => prepareAIContext(
          context,
          session,
          options.readMemoryIndexes(),
          normalizedPayload,
          signal,
          report,
          undefined,
          Object.values(options.readProposals?.() ?? {}).filter(proposal => proposal.sessionId === session.id).sort((a, b) => b.createdAt - a.createdAt)[0],
          preparationId,
          route,
          personalTurn,
          selectionAtSend,
        ),
      });
      options.preparationTasks.set(session.id, task);
      void task.result.then(
        (prepared) => {
          if (options.preparationTasks.get(session.id) !== task) return;
          options.preparationTasks.delete(session.id);
          options.generationStateBySession.delete(session.id);
          (prepared as PreparedGeneration).replayRequest = normalizedPayload;
          (prepared as PreparedGeneration).originalPrompt = interaction?.mode==='discuss'?originalPrompt:undefined;
          (prepared as PreparedGeneration).workflowInteraction = interaction;
          (prepared as PreparedGeneration).selectionAtSend = selectionAtSend;
          prepared.agentOptions = normalizedPayload.agentOptions;
          options.preparations.set(prepared.id, prepared);
          options.lastMemoryUseBySession.set(prepared.sessionId, {
            sourceIds: prepared.sources
              .filter((source) => source.reason === 'conversation-memory' ||
                prepared.selectedMemorySourceIds?.includes(source.sourceId))
              .map((source) => source.sourceId),
            candidatesMatched: prepared.memoryRetrieval?.candidatesMatched ?? prepared.memoryTopicRecall?.originalsRead ?? 0,
            evidenceMemories: new Set(prepared.sources.filter(source => source.reason === 'conversation-memory' && source.length > 0).map(source => source.sourceId)).size,
            at: Date.now(),
          });
          prunePreparedContexts(options.preparations);
          context.signals.emit('ai.state.invalidated');
          context.signals.emit('ai.context.ready', prepared);
          if (normalizedPayload.autoStart && !prepared.review) {
            void context.commands.dispatch('ai.generation.start', {
              preparationId: prepared.id,
            }).catch((error) => {
              recordRequestError(context, options, session.id, error, prepared.id);
              context.signals.emit('ai.status', {
                state: 'error',
                message: error instanceof Error ? error.message : String(error),
                sessionId: session.id,
              } satisfies AIStatusSignal);
            });
          } else {
            context.signals.emit(OPERATION_LOG_STAGE, { id: prepared.id, relatedId: prepared.id, phase: 'ai-context-review', state: 'pending', expiresAt: prepared.expiresAt } satisfies OperationStageUpdate);
            context.signals.emit('ai.status', {
              state: 'ready',
              message: prepared.review?.message ?? (prepared.contextIntent === 'conversation'
                ? '已保留当前对话；未自动检索历史记忆'
                : prepared.contextMode === 'explicit-only'
                  ? `已准备 ${prepared.sources.length} 个明确来源；未自动检索`
                  : `已准备 ${prepared.sources.length} 个来源`),
              sessionId: session.id,
              preparationId: prepared.id,
            } satisfies AIStatusSignal);
          }
        },
        (error) => {
          if (options.preparationTasks.get(session.id) !== task) return;
          options.preparationTasks.delete(session.id);
          if (isAbortError(error)) return;
          const failure = error instanceof Error && error.name === 'TimeoutError'
            ? new Error('准备 AI 上下文超时。请重试，或减少本轮引用的资料。') : error;
          recordRequestError(context, options, session.id, failure);
          context.signals.emit('ai.status', {
            state: 'error',
            message: failure instanceof Error ? failure.message : String(failure),
            sessionId: session.id,
          } satisfies AIStatusSignal);
        },
      );
      return { result: { taskId: task.id } };
    },
  });
  context.commands.register<PreparationIdPayload, { discarded: boolean }>({
    type: 'ai.context.discard',
    validate: isPreparationIdPayload,
    handle: (payload) => {
      const prepared = options.preparations.get(payload.preparationId);
      if (!prepared) return { result: { discarded: false } };
      options.preparations.delete(payload.preparationId);
      context.signals.emit(OPERATION_LOG_STAGE, { id: prepared.id, phase: 'ai-context-review', state: 'dismissed' } satisfies OperationStageUpdate);
      context.signals.emit('ai.status', {
        state: 'idle',
        message: '已返回修改本次要求',
        sessionId: prepared.sessionId,
      } satisfies AIStatusSignal);
      return { result: { discarded: true } };
    },
  });
  context.commands.register<PreparationIdPayload, { queued: true }>({
    type: 'ai.generation.start',
    validate: isPreparationIdPayload,
    handle: async (payload) => {
      const prepared = requirePreparedContext(options.preparations, payload.preparationId);
      const session = options.readSessions()[prepared.sessionId];
      if (!session) throw new Error('AI 对话已经不存在');
      if (options.collaborationBusy?.(session.id)) throw new Error('这个助手正在执行协作任务，请完成或取消后再发送对话');
      if(JSON.stringify(prepared.workflowInteraction)!==JSON.stringify(options.collaborationInteraction?.(session.id)))throw new Error('人工接管方式已变化，请重新准备对话');
      if (prepared.localMemoryDirective && prepared.transcriptRevisionAfterUser !== undefined) {
        throw new Error('这条正式记忆已经确认。');
      }
      await revalidatePreparedSources(context, prepared.sources);
      const transcriptSourceId = sessionTranscriptSourceId(session);
      const transcript = prepared.sources.find((source) =>
        source.sourceId === transcriptSourceId && source.reason === 'recent-conversation');
      const currentRevision = transcript?.revision ??
        await readContextSourceRevision(context, transcriptSourceId);
      const summaryTranscript = prepared.fullSummary?.sources.find(source => source.sourceId === transcriptSourceId);
      if (summaryTranscript && summaryTranscript.revision !== currentRevision) throw new Error('对话已变化，请重新准备全文回顾。');
      const userText = prepared.originalPrompt??(prepared.localMemoryDirective && prepared.prompt.trim() !== prepared.localMemoryDirective.trim()
        ? `${prepared.prompt}\n${prepared.localMemoryDirective}` : prepared.prompt);
      const userEntry = formatAITranscriptEntry('用户', userText, prepared.operation, Date.now());
      const append = await planTranscriptAppend(
        context,
        session,
        userEntry,
        currentRevision,
      );
      prepared.transcriptRevisionAfterUser = append.revision;
      // The only new text is this admitted user request. Existing evidence was checked above.
      for (const source of prepared.sources) if (source.sourceId === transcriptSourceId) source.revision = append.revision;
      if (summaryTranscript) summaryTranscript.revision = append.revision;
      prepared.transcriptRevisionAfterAssistant = undefined;
      prepared.followupAction = undefined;
      prepared.userEntryStart = append.start;
      prepared.userEntryLength = userEntry.length;
      prepared.userTurn = session.turns + 1;
      const nextSession: AISessionRecord = {
        ...session,
        continuity: advanceConversationState(session, currentRevision, append.revision),
        transcriptRevision: append.revision,
        transcriptLength: append.length,
        transcriptEntries: append.entries,
        revision: session.revision + 1,
        turns: session.turns + 1,
        updatedAt: Date.now(),
      };
      const outcome:CommandOutcome<{queued:true}> = {
        result: { queued: true },
        transaction: {
          label: '记录 AI 用户消息',
          ...(isCanvasReceiptTurn(prepared)||roleCapabilities(context,prepared.agentOptions,prepared.sessionId).some(capability=>capability==='history-undo'||capability==='history-redo') ? { history: false } : {}),
          patches: [
            ...append.patches,
            {
              op: 'set',
              domain: 'document',
              namespace: AI_SESSION_NAMESPACE,
              key: session.id,
              value: nextSession,
            },
          ],
          events: [
            ...(append.events ?? []),
            { type: 'ai.generation.requested', payload: { preparationId: prepared.id } },
          ],
        },
      };
      return options.bindCanvasTask?options.bindCanvasTask(prepared,outcome):outcome;
    },
  });
  context.commands.register<GenerationRetryPayload, { queued: true; mode: 'retry' | 'repeat' }>({
    type: 'ai.generation.retry',
    validate: isGenerationRetryPayload,
    handle: async (payload) => {
      const session = options.readSessions()[payload.sessionId];
      if (!session) throw new Error('AI 对话已经不存在');
      if (options.generationTasks.has(session.id) || options.preparationTasks.has(session.id)) {
        throw new Error('当前内容仍在处理中，请稍候');
      }
      const action = options.generationActionBySession.get(session.id);
      if (!action && readConversationState(session)?.task?.status && readConversationState(session)?.task?.status !== 'completed') {
        const resumed = await context.commands.invoke('ai.conversation.resume@1', { sessionId: session.id });
        if (!resumed.resumed) throw new Error('没有可以恢复的任务');
        return { result: { queued: true, mode: 'retry' } };
      }
      if (!action || action.expiresAt < Date.now()) {
        options.generationActionBySession.delete(session.id);
        context.signals.emit('ai.state.invalidated');
        throw new Error('上一次发送已经失效，请重新输入要求');
      }
      if (!action.preparationId) {
        const previousRequest = options.lastPrepareRequestBySession.get(session.id);
        if (!previousRequest) throw new Error('没有可以重试的发送内容');
        options.generationActionBySession.delete(session.id);
        options.generationStateBySession.delete(session.id);
        context.signals.emit('ai.state.invalidated');
        context.commands.defer('ai.context.prepare', { ...previousRequest, autoStart: true });
        return { result: { queued: true, mode: 'retry' } };
      }
      const prepared = requirePreparedContext(options.preparations, action.preparationId);
      if (prepared.sessionId !== session.id) throw new Error('重试内容不属于当前 AI 对话');
      const transcriptSourceId = sessionTranscriptSourceId(session);
      const currentRevision = await readContextSourceRevision(context, transcriptSourceId);
      const expectedRevision = prepared.transcriptRevisionAfterAssistant ?? prepared.transcriptRevisionAfterUser;
      if (expectedRevision === undefined || currentRevision !== expectedRevision) {
        throw new Error('上次发送后对话内容已经变化，请重新输入要求');
      }
      const memoryIndexes = options.readMemoryIndexes();
      const currentConversationMemorySources = new Set(prepared.sources
        .filter((source) => source.reason === 'conversation-memory' &&
          memoryIndexes[source.sourceId]?.sessionId === session.id)
        .map((source) => source.sourceId));
      if (action.kind !== 'retry' || !prepared.replayRequest) await revalidatePreparedSources(
        context,
        prepared.sources.filter((source) => source.sourceId !== transcriptSourceId),
        { allowUnchangedRangeRevisionAdvanceFor: currentConversationMemorySources },
      );
      const marker = action.kind === 'repeat' ? '再来一次' : '重试';
      const userEntry = formatAITranscriptEntry('用户', marker, prepared.operation, Date.now());
      const append = await planTranscriptAppend(context, session, userEntry, currentRevision);
      const summaryTranscript = prepared.fullSummary?.sources.find(source => source.sourceId === transcriptSourceId);
      if (summaryTranscript) summaryTranscript.revision = append.revision;
      prepared.transcriptRevisionAfterUser = append.revision;
      prepared.transcriptRevisionAfterAssistant = undefined;
      for (const source of prepared.sources) if (source.sourceId === transcriptSourceId) source.revision = append.revision;
      prepared.followupAction = action.kind;
      prepared.userTurn = session.turns + 1;
      prepared.expiresAt = Date.now() + AI_GENERATION_ACTION_TTL_MS;
      options.generationActionBySession.delete(session.id);
      options.generationStateBySession.delete(session.id);
      context.signals.emit('ai.state.invalidated');
      const nextSession: AISessionRecord = {
        ...session,
        continuity: advanceConversationState(session, currentRevision, append.revision),
        transcriptRevision: append.revision,
        transcriptLength: append.length,
        transcriptEntries: append.entries,
        revision: session.revision + 1,
        turns: session.turns + 1,
        updatedAt: Date.now(),
      };
      return {
        result: { queued: true, mode: action.kind },
        transaction: {
          label: action.kind === 'repeat' ? '记录 AI 再来一次请求' : '记录 AI 重试请求',
          ...(isCanvasReceiptTurn(prepared) ? { history: false } : {}),
          patches: [
            ...append.patches,
            {
              op: 'set',
              domain: 'document',
              namespace: AI_SESSION_NAMESPACE,
              key: session.id,
              value: nextSession,
            },
          ],
          events: [
            ...(append.events ?? []),
            { type: 'ai.generation.requested', payload: { preparationId: prepared.id } },
          ],
        },
      };
    },
  });
  context.commands.register<GenerationCancelPayload | undefined, { cancelled: boolean }>({
    type: 'ai.generation.cancel',
    validate: isGenerationCancelPayload,
    handle: (payload) => {
      const targets = payload?.sessionId ? [payload.sessionId] : [...new Set([
        ...options.preparationTasks.keys(), ...options.generationTasks.keys(),
      ])];
      let cancelled = false;
      for (const sessionId of targets) {
        const preparation = options.preparationTasks.get(sessionId);
        const generation = options.generationTasks.get(sessionId);
        const batch = options.generationStateBySession.get(sessionId)?.batchProgress;
        let pending = false;
        for (const [id, prepared] of options.preparations) {
          if (prepared.sessionId === sessionId && prepared.transcriptRevisionAfterAssistant === undefined) {
            options.preparations.delete(id);
            pending = true;
          }
        }
        const conversationStopped = options.cancelConversation?.(sessionId);
        const stopped = Boolean(preparation || generation || pending || conversationStopped);
        cancelled ||= stopped;
        // Relinquish ownership before aborting so late completions cannot
        // publish a response or start a queued generation for this turn.
        options.preparationTasks.delete(sessionId);
        options.generationTasks.delete(sessionId);
        preparation?.cancel();
        generation?.cancel();
        options.generationStateBySession.delete(sessionId);
        options.generationActionBySession.delete(sessionId);
        context.signals.emit('ai.status', {
          state: 'idle',
          message: stopped ? batch ? `已停止剩余批次；已创建 ${batch.completed}/${batch.total} 个节点，已提交批次可逐批撤销。` :
            '已停止本次生成；已取消上下文准备并中断模型请求，未保存不完整内容' : '当前没有正在生成的内容',
          sessionId,
        } satisfies AIStatusSignal);
      }
      context.signals.emit('ai.state.invalidated');
      return { result: { cancelled } };
    },
  });
}

function recordRequestError(
  context: PluginContext,
  options: AIRequestRuntimeOptions,
  sessionId: string,
  error: unknown,
  preparationId?: string,
): void {
  const message = error instanceof Error ? error.message : String(error);
  options.generationStateBySession.set(sessionId, {
    state: 'error',
    message,
    ...(preparationId ? { preparationId } : {}),
    sequence: 0,
    text: '',
    reasoning: '',
  });
  options.generationActionBySession.set(sessionId, {
    kind: 'retry',
    ...(preparationId ? { preparationId } : {}),
    expiresAt: Date.now() + AI_GENERATION_ACTION_TTL_MS,
  });
  context.signals.emit('ai.state.invalidated');
}

export function requirePreparedContext(
  preparations: Map<string, PreparedGeneration>,
  id: string,
): PreparedGeneration {
  const prepared = preparations.get(id);
  if (!prepared) throw new Error('上下文预览已经不存在，请重新准备');
  if (prepared.expiresAt < Date.now()) {
    preparations.delete(id);
    throw new Error('上下文预览已经过期，请重新准备');
  }
  return prepared;
}

export function prunePreparedContexts(
  preparations: Map<string, PreparedGeneration>,
  limit = 8,
  now = Date.now(),
): void {
  for (const [id, prepared] of preparations) {
    if (prepared.expiresAt < now) preparations.delete(id);
  }
  while (preparations.size > limit) preparations.delete(preparations.keys().next().value!);
}

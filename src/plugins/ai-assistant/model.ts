import { createMemoryMaintenance, MEMORY_AUTO_REINDEX_DELAY_MS } from './memory-maintenance.ts';
import { createId, isRecord, type PatchOperation, type PluginDefinition, type TaskHandle } from '../../core/contracts.ts';
import { isAIAgentOptions } from '../../protocols/ai-agent.ts';
import type { AIAssistantState, AIResponseDetail, AssistantContextModePayload, AssistantIdPayload, AssistantMemoriesPayload, AssistantRectPayload, AssistantResourcePayload, AssistantTogglePayload, AssistantViewPayload, CommitMemoryRebuildPayload, ComposerHeightPayload, ContinueMemoryPayload, PreparePayload, SaveSessionPayload, SessionIdPayload } from '../../protocols/ai-assistant-requests.ts';
import { AI_COLLABORATION_NAMESPACE, type CollaborationGraph } from '../../protocols/ai-collaboration.ts';
import type { AIGenerateResult, AIMemoryCandidateRecord, AIMemoryIndexRecord, AIPreparedContext, AIPromptTemplateCatalog, AIProposalRecord, AISessionRecord, AIStatusSignal } from '../../protocols/ai.ts';
import { AUTOSAVE_DISABLED_INTERVAL_MS, type FileDirectoryTarget } from '../../protocols/files.ts';
import { isFloatingRect, normalizeFloatingRect, type FloatingPanelRect } from '../../protocols/floating.ts';
import { canReusePersistedFileHandle } from '../../services/native-file-permission.ts';
import { registerAIAgentOptions } from './agent-options-runtime.ts';
import { AI_UI_NAMESPACE, DEFAULT_AI_RECT, buildAssistantWorkspacePatches, createAssistantInstance, createAssistantSession, readAssistantInstancesFromWorkspace, selectPrimaryAssistant, type AssistantSessionSettings } from './assistant-workspace.ts';
import { BUILTIN_SKILLS } from './builtin-skills.ts';
import { collaborationRolePatches, collaborationSessionBusy, registerAICollaboration } from './collaboration-runtime.ts';
import { isAssistantContextModePayload, isAssistantIdPayload, isAssistantInstanceState, isAssistantMemoriesPayload, isAssistantRectCommandPayload, isAssistantResourcePayload, isAssistantTogglePayload, isAssistantViewCommandPayload, isCommitMemoryRequest, isComposerHeightPayload, isContinueMemoryPayload, isFileDirectoryTarget, isSaveSessionPayload, isSessionIdPayload, readAssistantView, type MemoryCandidateCommitPayload } from './command-payloads.ts';
import { readContextSourceRevision as readSourceRevision } from './context-source-reader.ts';
import { invalidateConversationDirectories } from './conversation-recall.ts';
import { registerAIConversationRuntime } from './conversation-runtime.ts';
import { readConversationState } from './conversation-state.ts';
import { registerAIEventRuntime } from './event-runtime.ts';
import { registerAIGenerationRuntime } from './generation-runtime.ts';
import { createAIAssistantManifest } from './manifest.ts';

import { AI_MEMORY_CANDIDATE_NAMESPACE, registerAIMemoryCandidateRuntime } from './memory-candidate-runtime.ts';
import { AI_MEMORY_NAMESPACE, prepareMemoryCommit, type PreparedMemoryCommit } from './memory-commit.ts';
import { type PreparedMemoryFileImport } from './memory-file-io.ts';

import { registerAIMemoryManagementRuntime } from './memory-management-runtime.ts';
import { PERSONAL_AI_MEMORY_DIRECTORY_KEY } from './memory-protocol.ts';
import { registerPersonalPreferences } from './personal-preferences.ts';
import { normalizePromptTemplateCatalog } from './prompt-template-files.ts';
import { registerPromptTemplateRuntime } from './prompt-template-runtime.ts';
import { AI_PROPOSAL_NAMESPACE, AI_RESPONSE_NAMESPACE, registerAIProposalRuntime } from './proposal-runtime.ts';
import { registerAIQueryRuntime } from './query-runtime.ts';
import { registerAIRequestInspection } from './request-inspection-runtime.ts';
import { registerAIRequestRuntime, requirePreparedContext, type PreparedGeneration } from './request-runtime.ts';
import { roleCapabilities } from './role-access.ts';
import { isAbortError } from './runtime-errors.ts';
import { registerSkillPackagePersistence } from './skill-package-persistence.ts';
import { installedAISkills } from './skill-packages.ts';
import { registerAISkills } from './skills-runtime.ts';
import { registerAITaskUsage } from './task-usage-runtime.ts';
import { registerToolsAccess } from './tools-access.ts';
import { AI_SESSION_NAMESPACE, AI_TRANSCRIPT_NAMESPACE, sessionTranscriptSourceId, type AITranscriptChunkRecord } from './transcript-storage.ts';
import { normalizeAIComposerHeight, type AIAssistantInstanceState, type AIAssistantView } from './types.ts';
import { registerAIAssistantUI } from './ui-runtime.ts';

export { AI_UI_NAMESPACE } from './assistant-workspace.ts';
export { estimateAITokens } from './evidence-boundaries.ts';
export { AI_MEMORY_CANDIDATE_NAMESPACE } from './memory-candidate-runtime.ts';
export { AI_MEMORY_NAMESPACE } from './memory-commit.ts';
export { AI_PROPOSAL_NAMESPACE,AI_RESPONSE_NAMESPACE } from './proposal-runtime.ts';
export { AI_SESSION_NAMESPACE,AI_TRANSCRIPT_NAMESPACE } from './transcript-storage.ts';

export function createAIAssistantPlugin(
  panel?: unknown,
  toolbar?: unknown,
  memoryDeleteDialog?: unknown,
  requestInspectionDialog?: unknown,
  personalPreferencesPanel?: unknown,
  agentOptionsDialog?: unknown,
  collaborationLayer?: unknown,
  _collaborationDialog?: unknown,
  collaborationControls?: unknown,
): PluginDefinition {
  const preparations = new Map<string, PreparedGeneration>();
  const preparationTasks = new Map<string, TaskHandle<AIPreparedContext>>();
  const generationTasks = new Map<string, TaskHandle<AIGenerateResult>>();
  const memoryTasks = new Map<string, TaskHandle<PreparedMemoryCommit>>();
  const memoryCommitPreparations = new Map<string, PreparedMemoryCommit>();
  const autoSaveDelayTasks = new Map<string, TaskHandle<void>>();
  const memoryRebuildTasks = new Map<string, TaskHandle<CommitMemoryRebuildPayload>>();
  const memoryFileTasks = new Map<string, TaskHandle<void>>();
  const previousMemoryFileStems = new Map<string, Set<string>>();
  const memoryFileImportTasks = new Map<string, TaskHandle<PreparedMemoryFileImport>>();
  const memoryFileImportPreparations = new Map<string, PreparedMemoryFileImport>();
  const memoryCandidateTasks = new Map<string, TaskHandle<MemoryCandidateCommitPayload>>();
  const generationRuntimeBySession = new Map<
    string,
    AIAssistantState['generationRuntimeBySession'][string]
  >();
  const generationActionBySession = new Map<string, AIAssistantState['generationActionBySession'][string]>();
  const lastPrepareRequestBySession = new Map<string, PreparePayload>();
  let memoryDirectory: FileDirectoryTarget | undefined;
  let memoryFileError: string | undefined;
  let releaseMemoryDirectoryLease: (() => void) | undefined;
  let lifecycleGeneration = 0;

  return {
    manifest: createAIAssistantManifest(),
    async start(context) {
      const taskUsage = registerAITaskUsage(context);
      registerAIRequestInspection(context, requestInspectionDialog);
      const generation = ++lifecycleGeneration;
      // A memory save plans content-node titles and then commits those plans.
      // Keep that planning/commit window exclusive so concurrent sessions do
      // not both reserve the same title against the same document snapshot.
      let memoryCommitQueue: Promise<void> = Promise.resolve();
      let activeAssistantId: string | undefined;
      const pendingMemoryDeletion: { sourceId?: string } = {};
      const composerDrafts = new Map<string, string>();
      const lastMemoryUseBySession = new Map<string, AIAssistantState['lastMemoryUseBySession'][string]>();
      preparations.clear();
      preparationTasks.clear();
      generationTasks.clear();
      memoryTasks.clear();
      memoryCommitPreparations.clear();
      autoSaveDelayTasks.clear();
      for (const task of memoryRebuildTasks.values()) task.cancel();
      memoryRebuildTasks.clear();
      for (const task of memoryFileTasks.values()) task.cancel();
      for (const task of memoryFileImportTasks.values()) task.cancel();
      for (const task of memoryCandidateTasks.values()) task.cancel();
      memoryFileTasks.clear();
      previousMemoryFileStems.clear();
      memoryFileImportTasks.clear();
      memoryFileImportPreparations.clear();
      memoryCandidateTasks.clear();
      generationRuntimeBySession.clear();
      generationActionBySession.clear();
      lastPrepareRequestBySession.clear();
      memoryFileError = undefined;
      const readSessions = () => context.store.readNamespace<Record<string, AISessionRecord>>(AI_SESSION_NAMESPACE);
      const readProposals = () => context.store.readNamespace<Record<string, AIProposalRecord>>(AI_PROPOSAL_NAMESPACE);
      const readResponseDetails = () => context.store.readNamespace<Record<string, AIResponseDetail>>(AI_RESPONSE_NAMESPACE);
      const readMemoryIndexes = () =>
        context.store.readNamespace<Record<string, AIMemoryIndexRecord>>(AI_MEMORY_NAMESPACE);
      const readPendingMemoryDeletion = () => {
        const memory = pendingMemoryDeletion.sourceId
          ? readMemoryIndexes()[pendingMemoryDeletion.sourceId]
          : undefined;
        return memory ? { sourceId: memory.sourceId, title: memory.title } : undefined;
      };
      const publishPendingMemoryDeletion = () => {
        context.signals.emit('ai.memory.deleteConfirmation.changed', readPendingMemoryDeletion());
      };
      const readMemoryCandidates = () => context.store.readNamespace<Record<string, AIMemoryCandidateRecord>>(
        AI_MEMORY_CANDIDATE_NAMESPACE,
      );
      const readPromptTemplates = (): AIPromptTemplateCatalog => normalizePromptTemplateCatalog(
        context.store.readValue(AI_UI_NAMESPACE, 'promptTemplates'),
        context.store.readValue(AI_UI_NAMESPACE, 'activePromptTemplateId'),
      );
      context.queries.register<undefined, { sourceId: string; title: string } | undefined>({
        type: 'ai.memory.deleteConfirmation',
        handle: readPendingMemoryDeletion,
      });
      const invalidateState = () => context.signals.emit('ai.state.invalidated');
      context.events.subscribe('ai.skills.changed@1',invalidateState);
      const scheduleConversationAutosave = async (sessionId: string, reschedule = false) => {
        const session = readSessions()[sessionId];
        const transcriptRevision = session?.transcriptSourceId
          ? await readSourceRevision(context, session.transcriptSourceId).catch(() => -1)
          : Math.max(0, session?.transcriptRevision ?? 0);
        if (!session || session.turns === 0 || session.savedTranscriptRevision === transcriptRevision) return;
        const existingDelay = autoSaveDelayTasks.get(sessionId);
        if (existingDelay && !reschedule) return;
        existingDelay?.cancel();
        const persistence = await context.queries.ask('system.persistence');
        if (persistence.autosaveIntervalMs === AUTOSAVE_DISABLED_INTERVAL_MS) {
          autoSaveDelayTasks.delete(sessionId);
          return;
        }
        const task = context.tasks.schedule<void>({
          category: 'ai-conversation-autosave-delay',
          label: '等待自动保存 AI 对话',
          delayMs: persistence.autosaveIntervalMs,
          noticeAfterMs: 60_000,
          priority: 1,
          estimatedCost: 1,
          run: async () => undefined,
        });
        autoSaveDelayTasks.set(sessionId, task);
        void task.result.then(
          () => context.commands.dispatch('ai.session.save', { sessionId, automatic: true }),
          (error) => {
            if (!isAbortError(error)) context.diagnostics.warn('AI 对话自动保存计时失败', error);
          },
        ).catch((error) => {
          if (!isAbortError(error)) context.diagnostics.warn('AI 对话自动保存失败', error);
        }).finally(() => {
          if (autoSaveDelayTasks.get(sessionId) === task) autoSaveDelayTasks.delete(sessionId);
        });
      };
      const { scheduleMemoryRebuild, scheduleOutdatedMemoryRebuilds, scheduleMemoryFileExport } = createMemoryMaintenance({ memoryRebuildTasks, context, readMemoryIndexes, getDirectory:()=>memoryDirectory, memoryFileTasks, setFileError:error=>{memoryFileError=error;}, previousMemoryFileStems, invalidateState });
      const readAssistantInstances = (): AIAssistantInstanceState[] => {
        const sessions = readSessions();
        const sessionSettings = context.store.readValue<Record<string, AssistantSessionSettings>>(
          AI_UI_NAMESPACE,
          'sessionSettings',
        ) ?? {};
        return readAssistantInstancesFromWorkspace({
          sessions,
          sessionSettings,
          storedAssistants: context.store.readValue<unknown>(AI_UI_NAMESPACE, 'assistants'),
        });
      };
      const assistantWorkspacePatches = (assistants: AIAssistantInstanceState[]): PatchOperation[] => {
        const sessions = readSessions();
        const previousSettings = context.store.readValue<Record<string, AssistantSessionSettings>>(
          AI_UI_NAMESPACE,
          'sessionSettings',
        ) ?? {};
        return buildAssistantWorkspacePatches(assistants, activeAssistantId, sessions, previousSettings);
      };
      const assistantWorkspaceTransaction = (label: string, assistants: AIAssistantInstanceState[]) => {
        const roles = collaborationRolePatches(context, assistants);
        if(roles.length)context.commands.defer('ai.collaboration.syncRoles@2',{roles:assistants.map(a=>({sessionId:a.sessionId,agentOptions:a.agentOptions??{version:1,mode:'auto',skillIds:[]},providerId:a.providerProfileId,memorySourceIds:a.memorySourceIds??[]}))});
        return {transaction:{label,history:false,patches:assistantWorkspacePatches(assistants)}};
      };
      registerAISkills(context,id=>{
        const remove=(options:AIAssistantInstanceState['agentOptions'])=>options && {...options,skillIds:options.skillIds.filter(skill=>skill!==id)};
        const patches=assistantWorkspacePatches(readAssistantInstances().map(assistant=>({...assistant,agentOptions:remove(assistant.agentOptions)})));
        const settings=patches.find(patch=>patch.op==='set' && patch.namespace===AI_UI_NAMESPACE && patch.key==='sessionSettings');
        if(settings?.op==='set' && isRecord(settings.value))for(const entry of Object.values(settings.value))if(isRecord(entry) && isAIAgentOptions(entry.agentOptions))entry.agentOptions=remove(entry.agentOptions);
        return patches;
      });
      await registerSkillPackagePersistence(context);
      await registerToolsAccess(context,input=>collaboration.automationPlan(input));
      const readState = (): AIAssistantState => {
        const namedSkills=[...installedAISkills(context),...BUILTIN_SKILLS];
        const assistants = readAssistantInstances().map(assistant=>({...assistant,skillNames:assistant.agentOptions?.skillIds.map(id=>namedSkills.find(skill=>skill.id===id)?.name??id),automationEnabled:roleCapabilities(context,assistant.agentOptions,assistant.sessionId).length>0}));
        const visible = assistants.filter((assistant) => assistant.minimized !== true);
        const primary = selectPrimaryAssistant(assistants, activeAssistantId);
        const rect = primary?.rect ?? normalizeFloatingRect(
          context.store.readValue(AI_UI_NAMESPACE, 'panelRect'),
          DEFAULT_AI_RECT,
        );
        return {
          open: visible.length > 0,
          rect,
          composerHeight: primary?.composerHeight ?? normalizeAIComposerHeight(
            context.store.readValue(AI_UI_NAMESPACE, 'composerHeight'), rect.height,
          ),
          view: primary?.view ?? readAssistantView(context.store.readValue(AI_UI_NAMESPACE, 'view')),
          activeSessionId: primary?.sessionId ?? context.store.readValue<string>(AI_UI_NAMESPACE, 'activeSessionId') ?? Object.values(readSessions()).sort((a,b)=>b.updatedAt-a.updatedAt)[0]?.id,
          assistants,
          sessions: Object.values(readSessions()).sort((left, right) => right.updatedAt - left.updatedAt),
          memoryCandidates: Object.values(readMemoryCandidates())
            .sort((left, right) => right.updatedAt - left.updatedAt)
            .slice(0, 80),
          proposals: Object.values(readProposals()).sort((left, right) => right.createdAt - left.createdAt).slice(0, 24),
          responseDetails: Object.values(readResponseDetails()).sort((left, right) => left.createdAt - right.createdAt).slice(-200),
          lastMemoryUseBySession: Object.fromEntries(lastMemoryUseBySession),
          memoryFiles: {
            linked: Boolean(memoryDirectory),
            ...(memoryDirectory ? { directoryName: memoryDirectory.name } : {}),
            writingSourceIds: [...memoryFileTasks.keys()],
            ...(memoryFileError ? { lastError: memoryFileError } : {}),
          },
          generationRuntimeBySession: Object.fromEntries(generationRuntimeBySession),
          generationActionBySession: Object.fromEntries([
            ...Object.values(readSessions()).filter(session => {
              const task = readConversationState(session)?.task;
              return task && task.status !== 'completed' && !generationTasks.has(session.id) && !preparationTasks.has(session.id);
            }).map(session => [session.id, { kind: 'retry' as const, expiresAt: Date.now() + 24 * 60 * 60_000 }]),
            ...generationActionBySession,
          ]),
        };
      };
      const createSession = (ordinal: number) => {
          const now = Date.now();
          return createAssistantSession(ordinal, createId('ai-session'), now);
      };
      const createAssistant = (
        sessionId: string,
        view?: AIAssistantView,
        offset = 0,
        inheritLayout = true,
      ): AIAssistantInstanceState => {
        const storedSettings = context.store.readValue<Record<string, AssistantSessionSettings>>(
          AI_UI_NAMESPACE,
          'sessionSettings',
        )?.[sessionId];
        const collaboration = context.store.readValue<CollaborationGraph>(AI_COLLABORATION_NAMESPACE, 'graph');
        const card = collaboration?.version === 1 ? collaboration.cards.find(c => c.sessionId === sessionId) : undefined;
        const settings = { ...storedSettings, ...(card ? { agentOptions: card.agentOptions, providerProfileId: card.providerId, memorySourceIds:card.memorySourceIds } : {}) };
        return createAssistantInstance({
          id: createId('ai-assistant'),
          sessionId,
          view,
          offset,
          inheritLayout,
          panelRect: context.store.readValue(AI_UI_NAMESPACE, 'panelRect'),
          composerHeight: context.store.readValue(AI_UI_NAMESPACE, 'composerHeight'),
          settings,
          createdAt: Date.now(),
        });
      };
      const openAssistant = async (view?: AIAssistantView) => {
          const assistants = readAssistantInstances();
          if (assistants.length > 0) {
            const target = assistants.find((assistant) => assistant.id === activeAssistantId) ?? assistants[0];
            activeAssistantId = target.id;
            const next = assistants.map((assistant) => assistant.id === target.id
              ? { ...assistant, minimized: false, ...(view ? { view } : {}) }
              : assistant);
            return assistantWorkspaceTransaction(
              '打开 AI 助手',
              next,
            );
          }
          const sessions = Object.values(readSessions());
          const requested = context.store.readValue<string>(AI_UI_NAMESPACE, 'activeSessionId');
          const active = sessions.find((session) => session.id === requested) ??
            sessions.sort((left, right) => right.updatedAt - left.updatedAt)[0];
          const session = active ?? createSession(sessions.length + 1);
          const assistant = createAssistant(session.id, view);
          if (active) {
            return assistantWorkspaceTransaction(
              '打开 AI 助手',
              [assistant],
            );
          }
          return {
            transaction: {
              label: '初始化并打开 AI 助手',
              history: false,
              patches: [
                { op: 'set' as const, domain: 'document' as const, namespace: AI_SESSION_NAMESPACE, key: session.id, value: session },
              ],
              events: [
                { type: 'ai.session.initialized', payload: { id: session.id, assistant } },
              ],
            },
          };
      };

      context.commands.register({
        type: 'ai.open',
        handle: async () => {
          const result = await openAssistant();
          const assistants = readAssistantInstances();
          activeAssistantId = assistants.find((item) => item.id === activeAssistantId)?.id ?? assistants[0]?.id;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return result;
        },
      });
      context.commands.register({
        type: 'ai.assistant.openNew',
        handle: async () => {
          const assistant = await context.commands.invoke('ai.assistant.initialize@1');
          await context.commands.invoke('ai.assistant.attach', assistant);
          return { result: { assistantId: assistant.id, sessionId: assistant.sessionId } };
        },
      });
      context.commands.register({
        type: 'ai.assistant.initialize@1',
        handle: () => {
          const assistants = readAssistantInstances();
          const sessions = Object.values(readSessions());
          const session = createSession(sessions.length + 1);
          const assistant = createAssistant(session.id, 'chat', assistants.length, false);
          activeAssistantId = assistant.id;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return {
            result: assistant,
            transaction: {
              label: '新开独立 AI 助手',
              history: false,
              patches: [
                { op: 'set' as const, domain: 'document' as const, namespace: AI_SESSION_NAMESPACE, key: session.id, value: session },
              ],
              events: [{ type: 'ai.session.initialized', payload: { id: session.id, assistant } }],
            },
          };
        },
      });
      context.commands.register({ type: 'ai.collaboration.addCurrent@1', handle: async () => {
        const assistants = readAssistantInstances();
        const assistant = assistants.find(item => item.id === activeAssistantId && !item.minimized) ??
          (assistants.filter(item => !item.minimized).length === 1 ? assistants.find(item => !item.minimized) : undefined);
        if (!assistant) throw new Error('请先打开并聚焦要加入协作画布的 AI 助手');
        const cardId = await context.commands.invoke('ai.collaboration.add@1', { assistantId: assistant.id });
        return { result: { cardId, assistantId: assistant.id, sessionId: assistant.sessionId } };
      } });
      context.commands.register<AIAssistantInstanceState>({
        type: 'ai.assistant.attach',
        validate: isAssistantInstanceState,
        handle: (assistant) => {
          if (!readSessions()[assistant.sessionId]) throw new Error('AI 对话已经不存在');
          const assistants = readAssistantInstances();
          if (assistants.some((candidate) => candidate.id === assistant.id)) return { result: { unchanged: true } };
          activeAssistantId = assistant.id;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return assistantWorkspaceTransaction('挂载独立 AI 助手窗口', [...assistants, assistant]);
        },
      });
      context.commands.register<AssistantIdPayload>({
        type: 'ai.assistant.focus',
        validate: (payload): payload is AssistantIdPayload =>
          isRecord(payload) && typeof payload.assistantId === 'string' && payload.assistantId.length > 0,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          if (!payload.assistantId || !assistants.some((item) => item.id === payload.assistantId)) {
            throw new Error('AI 助手窗口已经关闭');
          }
          activeAssistantId = payload.assistantId;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return {
            result: { focused: true },
            transaction: {
              label: '恢复并聚焦 AI 助手',
              history: false,
              patches: assistantWorkspacePatches(assistants.map((assistant) =>
                assistant.id === payload.assistantId ? { ...assistant, minimized: false } : assistant)),
              events: [{ type: 'ai.assistant.focused', payload: { assistantId: payload.assistantId } }],
            },
          };
        },
      });
      context.commands.register({type:'ai.execution.open@1',validate:isSessionIdPayload,handle:async payload=>{
        const result=await context.commands.invoke('ai.assistant.openSession',payload) as {assistantId:string};
        await context.commands.invoke('ai.agent.options.open@1',{assistantId:result.assistantId,section:'process'});
        return {};
      }});
      context.commands.register<SessionIdPayload>({
        type: 'ai.assistant.openSession',
        validate: isSessionIdPayload,
        handle: (payload) => {
          const session = readSessions()[payload.sessionId];
          if (!session) throw new Error('AI 对话已经不存在');
          const assistants = readAssistantInstances();
          const opened = assistants.find((assistant) => assistant.sessionId === payload.sessionId);
          if (opened) {
            activeAssistantId = opened.id;
            context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
            return {
              result: { assistantId: opened.id, reopened: false },
              transaction: {
                label: '恢复已有 AI 对话窗口',
                history: false,
                patches: assistantWorkspacePatches(assistants.map((assistant) =>
                  assistant.id === opened.id ? { ...assistant, minimized: false } : assistant)),
                events: [{ type: 'ai.assistant.focused', payload: { assistantId: opened.id } }],
              },
            };
          }
          const assistant = createAssistant(payload.sessionId, 'chat', assistants.length, false);
          activeAssistantId = assistant.id;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return {
            result: { assistantId: assistant.id, reopened: true },
            transaction: {
              ...assistantWorkspaceTransaction('重新打开 AI 对话', [...assistants, assistant]).transaction,
              events: [{ type: 'ai.assistant.focused', payload: { assistantId: assistant.id } }],
            },
          };
        },
      });
      const setAssistantResource = (
        label: string,
        payload: AssistantResourcePayload,
        key: 'providerProfileId' | 'promptTemplateId',
      ) => {
        const assistants = readAssistantInstances();
        if (!assistants.some((assistant) => assistant.id === payload.assistantId)) {
          throw new Error('AI 助手窗口已经关闭');
        }
        return assistantWorkspaceTransaction(label, assistants.map((assistant) =>
          assistant.id === payload.assistantId
            ? { ...assistant, [key]: payload.resourceId || undefined }
            : assistant));
      };
      context.commands.register<AssistantResourcePayload>({
        type: 'ai.assistant.setProvider',
        validate: isAssistantResourcePayload,
        handle: (payload) => setAssistantResource('切换当前 AI 助手的模型', payload, 'providerProfileId'),
      });
      context.commands.register<AssistantTogglePayload>({
        type: 'ai.assistant.setWebSearch',
        validate: isAssistantTogglePayload,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          if (!assistants.some((assistant) => assistant.id === payload.assistantId)) {
            throw new Error('AI 助手窗口已经关闭');
          }
          return assistantWorkspaceTransaction('切换当前 AI 助手联网', assistants.map((assistant) =>
            assistant.id === payload.assistantId
              ? { ...assistant, webSearchEnabled: payload.enabled || undefined }
              : assistant));
        },
      });
      context.commands.register<AssistantContextModePayload>({
        type: 'ai.assistant.setContextMode',
        validate: isAssistantContextModePayload,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          if (!assistants.some((assistant) => assistant.id === payload.assistantId)) {
            throw new Error('AI 助手窗口已经关闭');
          }
          return assistantWorkspaceTransaction(
            payload.mode === 'explicit-only' ? '限制当前 AI 助手上下文来源' : '恢复当前 AI 助手自动检索',
            assistants.map((assistant) => assistant.id === payload.assistantId
              ? { ...assistant, contextMode: payload.mode === 'explicit-only' ? payload.mode : undefined }
              : assistant),
          );
        },
      });
      context.commands.register<AssistantTogglePayload>({
        type: 'ai.assistant.setAutoMemoryCandidates',
        validate: isAssistantTogglePayload,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          if (!assistants.some((assistant) => assistant.id === payload.assistantId)) {
            throw new Error('AI 助手窗口已经关闭');
          }
          return assistantWorkspaceTransaction(
            payload.enabled ? '开启 AI 自动提炼记忆候选' : '关闭 AI 自动提炼记忆候选',
            assistants.map((assistant) => assistant.id === payload.assistantId
              ? { ...assistant, autoMemoryCandidates: payload.enabled || undefined }
              : assistant),
          );
        },
      });
      context.commands.register<AssistantResourcePayload>({
        type: 'ai.assistant.setPromptTemplate',
        validate: isAssistantResourcePayload,
        handle: (payload) => setAssistantResource('切换当前 AI 助手的 Prompt 模板', payload, 'promptTemplateId'),
      });
      context.commands.register<AssistantMemoriesPayload>({
        type: 'ai.assistant.setMemories',
        validate: isAssistantMemoriesPayload,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          if (!assistants.some((assistant) => assistant.id === payload.assistantId)) {
            throw new Error('AI 助手窗口已经关闭');
          }
          const memoryIndexes = readMemoryIndexes();
          const sourceIds = [...new Set(payload.sourceIds)];
          const missing = sourceIds.find((sourceId) => !memoryIndexes[sourceId]);
          if (missing) throw new Error('选择的记忆已经不存在，请刷新记忆中心');
          const unavailable = sourceIds.find((sourceId) => memoryIndexes[sourceId]?.enabled === false);
          if (unavailable) throw new Error('已暂停的记忆不能用于当前助手');
          const sessionId = assistants.find(assistant => assistant.id === payload.assistantId)!.sessionId;
          const hadPendingWork = preparationTasks.has(sessionId) || generationTasks.has(sessionId) ||
            [...preparations.values()].some(prepared => prepared.sessionId === sessionId && prepared.transcriptRevisionAfterUser === undefined);
          preparationTasks.get(sessionId)?.cancel();
          generationTasks.get(sessionId)?.cancel();
          conversationRuntime.cancel(sessionId);
          preparationTasks.delete(sessionId);
          generationTasks.delete(sessionId);
          generationRuntimeBySession.delete(sessionId);
          generationActionBySession.delete(sessionId);
          lastPrepareRequestBySession.delete(sessionId);
          lastMemoryUseBySession.delete(sessionId);
          for (const [id, prepared] of preparations) if (prepared.sessionId === sessionId) preparations.delete(id);
          if (hadPendingWork) {
            context.signals.emit('ai.state.invalidated');
            context.signals.emit('ai.status', { sessionId, state: 'idle', message: '已停止旧上下文任务；下次发送会重新核对记忆授权。' } satisfies AIStatusSignal);
          }
          return assistantWorkspaceTransaction('设置当前 AI 助手使用的记忆', assistants.map((assistant) =>
            assistant.id === payload.assistantId
              ? { ...assistant, memorySourceIds: sourceIds.length > 0 ? sourceIds : undefined }
              : assistant));
        },
      });
      context.commands.register<ContinueMemoryPayload>({
        type: 'ai.assistant.continueMemory',
        validate: isContinueMemoryPayload,
        handle: (payload) => {
          const memory = readMemoryIndexes()[payload.sourceId];
          if (!memory || memory.enabled === false) throw new Error('这份记忆当前不可用');
          const sessions = readSessions();
          if (!sessions[memory.sessionId]) {
            const current = readAssistantInstances().find((assistant) => assistant.id === payload.assistantId);
            if (!current) throw new Error('AI 助手窗口已经关闭');
            const now = Date.now();
            const restoredSession: AISessionRecord = {
              id: memory.sessionId,
              title: memory.title,
              transcriptSourceId: memory.sourceId,
              transcriptRevision: memory.sourceRevision,
              transcriptLength: memory.sourceLength,
              transcriptEntries: 0,
              revision: 1,
              turns: memory.sourceLength > 0 ? 1 : 0,
              createdAt: memory.createdAt,
              updatedAt: now,
              savedAt: memory.updatedAt ?? memory.createdAt,
              savedTranscriptRevision: memory.sourceRevision,
            };
            const assistant = {
              ...createAssistant(restoredSession.id, 'chat', readAssistantInstances().length, false),
              memorySourceIds: [memory.sourceId],
            };
            activeAssistantId = assistant.id;
            context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
            return {
              result: { assistantId: assistant.id, reused: false, restored: true },
              transaction: {
                label: '从原文记忆恢复 AI 对话',
                history: false,
                patches: [{
                  op: 'set' as const,
                  domain: 'document' as const,
                  namespace: AI_SESSION_NAMESPACE,
                  key: restoredSession.id,
                  value: restoredSession,
                }],
                events: [{
                  type: 'ai.session.initialized',
                  payload: { id: restoredSession.id, assistant, restoredFromMemory: memory.sourceId },
                }],
              },
            };
          }
          const assistants = readAssistantInstances();
          const alreadyOpen = assistants.find((assistant) => assistant.sessionId === memory.sessionId);
          if (alreadyOpen) {
            activeAssistantId = alreadyOpen.id;
            context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
            return {
              result: { assistantId: alreadyOpen.id, reused: true },
              transaction: {
                label: '继续已有 AI 记忆',
                history: false,
                patches: assistantWorkspacePatches(assistants.map((assistant) =>
                  assistant.id === alreadyOpen.id
                    ? { ...assistant, minimized: false, view: 'chat' as const, memorySourceIds: [memory.sourceId] }
                    : assistant)),
                events: [{ type: 'ai.assistant.focused', payload: { assistantId: alreadyOpen.id } }],
              },
            };
          }
          const current = assistants.find((assistant) => assistant.id === payload.assistantId);
          if (!current) throw new Error('AI 助手窗口已经关闭');
          const currentSession = sessions[current.sessionId];
          const currentAlreadyArchived = Object.values(readMemoryIndexes()).some((item) =>
            item.sessionId === current.sessionId);
          const keepCurrent = Boolean(currentSession?.turns && !currentAlreadyArchived);
          const continued = keepCurrent
            ? {
                ...createAssistant(memory.sessionId, 'chat', assistants.length, false),
                memorySourceIds: [memory.sourceId],
              }
            : {
                ...current,
                sessionId: memory.sessionId,
                view: 'chat' as const,
                minimized: false,
                draft: '',
                memorySourceIds: [memory.sourceId],
              };
          const next = keepCurrent
            ? [...assistants, continued]
            : assistants.map((assistant) => assistant.id === current.id ? continued : assistant);
          activeAssistantId = continued.id;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return {
            result: { assistantId: continued.id, reused: false },
            transaction: {
              label: '继续选中的 AI 记忆',
              history: false,
              patches: assistantWorkspacePatches(next),
              events: [{ type: 'ai.assistant.focused', payload: { assistantId: continued.id } }],
            },
          };
        },
      });
      context.commands.register<AssistantIdPayload>({
        type: 'ai.assistant.activate',
        validate: (payload): payload is AssistantIdPayload =>
          isRecord(payload) && typeof payload.assistantId === 'string' && payload.assistantId.length > 0,
        handle: (payload) => {
          if (!readAssistantInstances().some((item) => item.id === payload.assistantId)) return { result: false };
          activeAssistantId = payload.assistantId;
          context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return { result: true };
        },
      });
      context.commands.register<AssistantIdPayload | undefined>({
        type: 'ai.close',
        validate: isAssistantIdPayload,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          const targetId = payload?.assistantId ??
            assistants.find((assistant) => assistant.id === activeAssistantId)?.id ??
            assistants.at(-1)?.id;
          const next = targetId ? assistants.map((assistant) => assistant.id === targetId
            ? { ...assistant, minimized: true, draft: composerDrafts.get(assistant.id) ?? assistant.draft }
            : assistant) : assistants;
          const visible = next.filter((assistant) => assistant.minimized !== true);
          activeAssistantId = visible.at(-1)?.id;
          if (visible.length === 0) context.ui.deactivateSurface('overlay.floating', 'ai.panel');
          else context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return assistantWorkspaceTransaction('最小化 AI 助手', next);
        },
      });
      context.commands.register({
        type: 'ai.closeAll',
        handle: () => {
          const assistants = readAssistantInstances();
          const visible = assistants.filter((assistant) => assistant.minimized !== true);
          if (visible.length === 0) return { result: { closed: 0 } };
          const next = assistants.map((assistant) => ({
            ...assistant,
            minimized: true,
            draft: composerDrafts.get(assistant.id) ?? assistant.draft,
          }));
          activeAssistantId = undefined;
          context.ui.deactivateSurface('overlay.floating', 'ai.panel');
          return {
            result: { closed: visible.length },
            ...assistantWorkspaceTransaction('关闭全部 AI 助手窗口', next),
          };
        },
      });
      context.commands.register<SessionIdPayload>({
        type: 'ai.assistant.removeDeletedWindow',
        validate: isSessionIdPayload,
        handle: (payload) => {
          const next = readAssistantInstances().filter((assistant) => assistant.sessionId !== payload.sessionId);
          const visible = next.filter((assistant) => assistant.minimized !== true);
          activeAssistantId = visible.at(-1)?.id;
          if (visible.length === 0) context.ui.deactivateSurface('overlay.floating', 'ai.panel');
          else context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
          return assistantWorkspaceTransaction('清理已删除的 AI 助手窗口', next);
        },
      });
      const deleteSession = (sessionId: string, assistantId?: string) => {
          const session = readSessions()[sessionId];
          if (!session) return { result: { deleted: false } };
          generationTasks.get(sessionId)?.cancel();
          preparationTasks.get(sessionId)?.cancel();
          memoryTasks.get(sessionId)?.cancel();
          memoryCandidateTasks.get(sessionId)?.cancel();
          autoSaveDelayTasks.get(sessionId)?.cancel();
          generationTasks.delete(sessionId);
          preparationTasks.delete(sessionId);
          memoryTasks.delete(sessionId);
          memoryCandidateTasks.delete(sessionId);
          autoSaveDelayTasks.delete(sessionId);
          generationRuntimeBySession.delete(sessionId);
          generationActionBySession.delete(sessionId);
          lastPrepareRequestBySession.delete(sessionId);
          for (const [id, prepared] of preparations) {
            if (prepared.sessionId === sessionId) preparations.delete(id);
          }
          const transcriptChunks = context.store.readNamespace<Record<string, AITranscriptChunkRecord>>(AI_TRANSCRIPT_NAMESPACE);
          const proposals = readProposals();
          const responseDetails = readResponseDetails();
          const memoryCandidates = readMemoryCandidates();
          return {
            result: { deleted: true },
            transaction: {
              label: '删除独立 AI 助手及其当前对话',
              patches: [
                { op: 'delete' as const, domain: 'document' as const, namespace: AI_SESSION_NAMESPACE, key: sessionId },
                ...Object.entries(transcriptChunks).filter(([, chunk]) => chunk.sessionId === sessionId).map(([key]) => ({
                  op: 'delete' as const,
                  domain: 'document' as const,
                  namespace: AI_TRANSCRIPT_NAMESPACE,
                  key,
                })),
                ...Object.entries(proposals).filter(([, proposal]) => proposal.sessionId === sessionId).map(([key]) => ({
                  op: 'delete' as const,
                  domain: 'document' as const,
                  namespace: AI_PROPOSAL_NAMESPACE,
                  key,
                })),
                ...Object.entries(responseDetails).filter(([, detail]) => detail.sessionId === sessionId).map(([key]) => ({
                  op: 'delete' as const,
                  domain: 'document' as const,
                  namespace: AI_RESPONSE_NAMESPACE,
                  key,
                })),
                ...Object.entries(memoryCandidates).filter(([, candidate]) => candidate.sessionId === sessionId).map(([key]) => ({
                  op: 'delete' as const,
                  domain: 'document' as const,
                  namespace: AI_MEMORY_CANDIDATE_NAMESPACE,
                  key,
                })),
              ],
              events: [{ type: 'ai.assistant.deleted', payload: { assistantId, sessionId } }],
            },
          };
      };
      context.commands.register<AssistantIdPayload>({
        type: 'ai.assistant.delete',
        validate: (payload): payload is AssistantIdPayload =>
          isRecord(payload) && typeof payload.assistantId === 'string' && payload.assistantId.length > 0,
        handle: (payload) => {
          const assistants = readAssistantInstances();
          const removed = assistants.find((assistant) => assistant.id === payload.assistantId);
          if (!removed) return { result: { deleted: false } };
          return deleteSession(removed.sessionId, removed.id);
        },
      });
      context.commands.register<SessionIdPayload>({
        type: 'ai.assistant.deleteSession',
        validate: isSessionIdPayload,
        handle: (payload) => {
          const assistant = readAssistantInstances().find((item) => item.sessionId === payload.sessionId);
          return deleteSession(payload.sessionId, assistant?.id);
        },
      });
      context.commands.register<AssistantViewPayload>({
        type: 'ai.setView',
        validate: isAssistantViewCommandPayload,
        handle: async (payload) => {
          const { view, assistantId } = payload;
          if(view==='chat')await context.commands.invoke('ai.agent.options.close@1');
          if(view==='memory'){const target=assistantId??readAssistantInstances()[0]?.id;if(target)await context.commands.invoke('ai.agent.options.open@1',{assistantId:target,section:'memory'});return {};}
          if(view==='prompt'){const target=assistantId??readAssistantInstances()[0]?.id;
            if(target) return {result:await context.commands.invoke('ai.agent.options.open@1',{assistantId:target})};return {};}
          const assistants = readAssistantInstances();
          return assistantWorkspaceTransaction('切换 AI 助手视图', assistants.map((assistant, index) =>
            assistant.id === assistantId || (!assistantId && index === 0) ? { ...assistant, view } : assistant));
        },
      });
      context.commands.register<FloatingPanelRect | AssistantRectPayload>({
        type: 'ai.setPanelRect',
        validate: isAssistantRectCommandPayload,
        handle: (payload) => {
          const { rect: rectPayload, assistantId } = isFloatingRect(payload)
            ? { rect: payload, assistantId: undefined }
            : payload;
          return assistantWorkspaceTransaction('调整 AI 助手窗口', readAssistantInstances().map((assistant, index) =>
            assistant.id === assistantId || (!assistantId && index === 0)
              ? { ...assistant, rect: normalizeFloatingRect(rectPayload, DEFAULT_AI_RECT) }
              : assistant));
        },
      });
      context.commands.register<ComposerHeightPayload>({
        type: 'ai.setComposerHeight',
        validate: isComposerHeightPayload,
        handle: (payload) => {
          return assistantWorkspaceTransaction('调整 AI 输入框高度', readAssistantInstances().map((assistant, index) =>
            assistant.id === payload.assistantId || (!payload.assistantId && index === 0)
              ? { ...assistant, composerHeight: normalizeAIComposerHeight(payload.height, assistant.rect.height) }
              : assistant));
        },
      });
      const promptTemplateRuntime = registerPromptTemplateRuntime(context, readPromptTemplates);
      context.commands.register<SaveSessionPayload | undefined, { taskId: string }>({
        type: 'ai.session.save',
        validate: isSaveSessionPayload,
        handle: (payload = {}) => {
          const sessionId = payload.sessionId ?? context.store.readValue<string>(AI_UI_NAMESPACE, 'activeSessionId');
          const session = sessionId ? readSessions()[sessionId] : undefined;
          if (!session) throw new Error('AI 对话已经不存在');
          if (session.turns === 0) throw new Error('当前对话还没有可以保存的内容');
          const transcriptRevision = session.transcriptSourceId
            ? undefined
            : Math.max(0, session.transcriptRevision ?? 0);
          if (payload.automatic && session.savedTranscriptRevision === transcriptRevision) {
            return { result: { taskId: 'already-saved' } };
          }
          const activeMemoryTask = memoryTasks.get(session.id);
          if (payload.automatic && activeMemoryTask) return { result: { taskId: activeMemoryTask.id } };
          if (!payload.automatic) {
            autoSaveDelayTasks.get(session.id)?.cancel();
            autoSaveDelayTasks.delete(session.id);
          }
          activeMemoryTask?.cancel();
          if (!payload.automatic) {
            context.signals.emit('ai.status', {
              state: 'indexing',
              message: '正在保存对话并建立关键索引',
              sessionId: session.id,
            } satisfies AIStatusSignal);
          }
          const previousMemoryCommit = memoryCommitQueue;
          let releaseMemoryCommit!: () => void;
          memoryCommitQueue = new Promise<void>((resolve) => {
            releaseMemoryCommit = resolve;
          });
          const task = context.tasks.schedule<PreparedMemoryCommit>({
            category: 'ai-memory-index',
            label: '正在建立对话关键索引',
            priority: 12,
            timeoutMs: 3 * 60_000,
            estimatedCost: 5,
            run: async (signal, report, control) => {
              await previousMemoryCommit;
              signal.throwIfAborted();
              return prepareMemoryCommit(
                context,
                session,
                signal,
                report,
                control.waitIfPaused,
                payload.automatic,
              );
            },
          });
          memoryTasks.set(session.id, task);
          void task.result.then(
            async (prepared) => {
              memoryCommitPreparations.set(prepared.id, prepared);
              await context.commands.dispatch('ai.session.memory.commit', { preparationId: prepared.id });
              if (!payload.automatic) {
                context.signals.emit('ai.status', {
                  state: 'complete',
                  message: `对话原文与索引已保存，索引包含 ${prepared.index.keywords.length} 个词`,
                  sessionId: session.id,
                } satisfies AIStatusSignal);
              }
            },
          ).catch((error) => {
            if (isAbortError(error)) return;
            if (!payload.automatic) {
                context.signals.emit('ai.status', {
                  state: 'error',
                  message: error instanceof Error ? error.message : String(error),
                  sessionId: session.id,
                } satisfies AIStatusSignal);
              }
          }).finally(() => {
            if (memoryTasks.get(session.id) === task) memoryTasks.delete(session.id);
            releaseMemoryCommit();
          });
          return { result: { taskId: task.id } };
        },
      });
      context.commands.register({
        type: 'ai.session.memory.commit',
        validate: isCommitMemoryRequest,
        handle: async (payload) => {
          const prepared = memoryCommitPreparations.get(payload.preparationId);
          memoryCommitPreparations.delete(payload.preparationId);
          if (!prepared) throw new Error('对话保存准备已经失效，请重新保存');
          const session = readSessions()[prepared.sessionId];
          if (!session) throw new Error('AI 对话已经不存在');
          if (session.revision !== prepared.expectedSessionRevision) {
            throw new Error('准备保存期间对话状态发生变化，请重新保存');
          }
          const transcriptSourceId = sessionTranscriptSourceId(session);
          const currentRevision = await readSourceRevision(context, transcriptSourceId);
          if (currentRevision !== prepared.expectedSourceRevision) {
            throw new Error('建立索引期间对话内容发生变化，请重新保存');
          }
          const existingMemory = Object.values(readMemoryIndexes())
            .find((item) => item.sessionId === session.id);
          if (prepared.expectedMemory) {
            if (existingMemory?.sourceId !== prepared.expectedMemory.sourceId ||
              (existingMemory.updatedAt ?? 0) !== prepared.expectedMemory.updatedAt) {
              throw new Error('准备保存期间记忆记录发生变化，请重新保存');
            }
          } else if (existingMemory) {
            throw new Error('准备保存期间已经建立了另一份记忆，请重新保存');
          }
          const targets = prepared.expectedTargets.length > 0
            ? await context.capabilities.request('content.summariesById@1', {
                nodeIds: prepared.expectedTargets.map((target) => target.id),
              })
            : [];
          const byId = new Map(targets.map((target) => [target.id, target]));
          for (const expected of prepared.expectedTargets) {
            if (byId.get(expected.id)?.revision !== expected.revision) {
              throw new Error('准备保存期间原文或索引节点发生变化，请重新保存');
            }
          }
          if (prepared.createdTitles.length > 0) {
            const occupied = new Set(
              (await context.capabilities.request('content.summaries@1', undefined))
                .map((summary) => summary.title.trim().toLocaleLowerCase('zh-CN')),
            );
            if (prepared.createdTitles.some((title) => occupied.has(title.trim().toLocaleLowerCase('zh-CN')))) {
              throw new Error('准备保存期间节点标题发生冲突，请重新保存');
            }
          }
          return {
            result: { archiveNodeId: prepared.archiveNodeId, indexNodeId: prepared.indexNodeId },
            transaction: {
              label: prepared.label,
              patches: prepared.patches,
              events: prepared.events,
              ...(prepared.automatic
                ? { mergeKey: `ai-conversation-autosave:${prepared.sessionId}`, mergeWindowMs: 30 * 60_000 }
                : {}),
            },
          };
        },
      });
      const personalPreferences = registerPersonalPreferences(context, personalPreferencesPanel);
      context.commands.register({type:'ai.assistant.rename@1',validate:(v):v is {assistantId:string;name:string}=>isRecord(v)&&typeof v.assistantId==='string'&&typeof v.name==='string'&&v.name.trim().length>0&&v.name.length<=80,
        handle:input=>{const assistant=readAssistantInstances().find(a=>a.id===input.assistantId),session=assistant&&readSessions()[assistant.sessionId];if(!session)throw new Error('助手已不存在');
          const plan=collaboration.renameSession(session.id,input.name.trim());
          return {transaction:{label:'重命名助手',patches:[{op:'set',domain:'document',namespace:AI_SESSION_NAMESPACE,key:session.id,value:{...session,title:input.name.trim(),revision:session.revision+1,updatedAt:Date.now()}},...plan.patches],events:[...plan.events??[],{type:'ai.state.invalidated',payload:{}}]}};
        }});
      const collaboration=registerAICollaboration(context, { layer: collaborationLayer, controls:collaborationControls }, { assistants: readAssistantInstances, sessions: readSessions,
        chatBusy: sessionId => generationTasks.has(sessionId) || preparationTasks.has(sessionId) });
      registerAIAgentOptions(context, agentOptionsDialog, {
        session:assistantId=>{const assistant=readAssistantInstances().find(item=>item.id===assistantId),session=assistant&&readSessions()[assistant.sessionId];if(!session)throw new Error('助手已经不存在');return {sessionId:session.id,sessionRevision:session.revision};},
        collaboration:collaboration.state,
        updateSettings:async input=>{
          const assistants=readAssistantInstances(),assistant=assistants.find(item=>item.id===input.assistantId),session=assistant&&readSessions()[assistant.sessionId];
          if(!assistant||!session||session.revision!==input.expectedSessionRevision)throw new Error('助手已变化，请重新打开设置');
          const patches:PatchOperation[]=[{op:'set',domain:'document',namespace:AI_SESSION_NAMESPACE,key:session.id,value:{...session,title:input.name.trim(),revision:session.revision+1,updatedAt:Date.now()}}];
          return collaboration.configure(input,{transaction:{label:'保存助手设置',patches,events:[{type:'ai.state.invalidated',payload:{}},{type:'ai.assistant.settings.saved@1',payload:{assistantId:assistant.id,sessionId:session.id,expectedSessionRevision:session.revision+1,mode:input.mode,skillIds:input.skillIds}}]}},assistant);
        },
        name:assistantId=>{const a=readAssistantInstances().find(a=>a.id===assistantId);return a&&readSessions()[a.sessionId]?.title;},
        read: assistantId => {
          const assistant = readAssistantInstances().find(item => item.id === assistantId);
          if (!assistant) throw new Error('AI 助手窗口已经关闭');
          return isAIAgentOptions(assistant.agentOptions) ? assistant.agentOptions : { version: 1, mode: 'auto', skillIds: [] };
        },
        update: (assistantId, next) => {
          const assistants = readAssistantInstances();
          if (!assistants.some(item => item.id === assistantId)) throw new Error('AI 助手窗口已经关闭');
          return assistantWorkspaceTransaction('设置 AI 工作方式与技能', assistants.map(item => item.id === assistantId ? { ...item, promptTemplateId:undefined, agentOptions: next } : item));
        },
      });
      const conversationRuntime = registerAIConversationRuntime(context);
      registerAIRequestRuntime(context, {
        collaborationInteraction:sessionId=>collaboration.interaction(sessionId),
        bindCanvasTask:collaboration.captureInstruction,
        collaborationBusy: sessionId => !collaboration.interaction(sessionId)&&collaborationSessionBusy(context, sessionId),
        cancelConversation: conversationRuntime.cancel,
        planPersonalTurn: personalPreferences.plan,
        observeAppliedPreference: personalPreferences.observeApplied,
        preparations,
        preparationTasks,
        generationTasks,
        generationStateBySession: generationRuntimeBySession,
        generationActionBySession,
        lastPrepareRequestBySession,
        lastMemoryUseBySession,
        readSessions,
        readMemoryIndexes,
        readAssistantInstances,
        readProposals,
      });
      registerAIMemoryCandidateRuntime(context, {
        taskForSession: taskUsage.taskFor,
        tasks: memoryCandidateTasks,
        readSessions,
        readCandidates: readMemoryCandidates,
        readMemoryIndexes,
        readAssistantInstances,
      });
      registerAIProposalRuntime(context, {
        readSessions,
        readProposals,
        requirePreparation: (id) => requirePreparedContext(preparations, id),
      });
      registerAIMemoryManagementRuntime({
        context,
        readMemoryIndexes,
        readSessions,
        renameSessionPlan:collaboration.renameSession,
        setMemoryDirectory: (directory) => {
          releaseMemoryDirectoryLease?.();
          memoryDirectory = directory;
          memoryFileError = undefined;
          releaseMemoryDirectoryLease = context.resources.track('file', () => {
            if (memoryDirectory === directory) memoryDirectory = undefined;
          });
        },
        scheduleMemoryFileExport,
        invalidateState,
        memoryFileImportTasks,
        memoryFileImportPreparations,
        pendingMemoryDeletion,
        publishPendingMemoryDeletion,
        scheduleMemoryRebuild,
      });

      registerAIQueryRuntime(context, {
        preparations,
        readState,
        readPromptTemplates,
        readMemoryIndexes,
        readSessions,
      });

      registerAIGenerationRuntime(context, {
        conversation: conversationRuntime,
        archiveSession: async (sessionId, signal, report, waitIfPaused) => {
          const session = readSessions()[sessionId];
          if (!session) throw new Error('当前对话已经不存在。');
          autoSaveDelayTasks.get(sessionId)?.cancel();
          autoSaveDelayTasks.delete(sessionId);
          memoryTasks.get(sessionId)?.cancel();
          const prepared = await prepareMemoryCommit(context, session, signal, report, waitIfPaused, false);
          signal.throwIfAborted();
          memoryCommitPreparations.set(prepared.id, prepared);
          const cancelPreparation = () => { memoryCommitPreparations.delete(prepared.id); };
          signal.addEventListener('abort', cancelPreparation, { once: true });
          try {
            const result = await context.commands.dispatch('ai.session.memory.commit', { preparationId: prepared.id });
            signal.throwIfAborted();
            if (!isRecord(result) || typeof result.archiveNodeId !== 'string' || readMemoryIndexes()[result.archiveNodeId]?.sessionId !== sessionId) {
              throw new Error('未读回当前对话的存档记录。');
            }
          } finally {
            signal.removeEventListener('abort', cancelPreparation);
            memoryCommitPreparations.delete(prepared.id);
          }
        },
        planPersonalTurn: personalPreferences.plan,
        observeAppliedPreference: personalPreferences.observeApplied,
        taskForSession: taskUsage.taskFor,
        preparations,
        tasks: generationTasks,
        stateBySession: generationRuntimeBySession,
        actionBySession: generationActionBySession,
        readPromptTemplates,
        readMemoryIndexes,
        readSessions,
        shouldAutoExtractMemoryCandidates: (prepared) => readAssistantInstances().some((assistant) =>
          assistant.id === prepared.assistantId && assistant.autoMemoryCandidates === true),
      });
      registerAIEventRuntime(context, {
        readSessions,
        readMemoryIndexes,
        readAssistantInstances,
        scheduleConversationAutosave,
        scheduleMemoryRebuild,
        scheduleMemoryFileExport,
        scheduleOutdatedMemoryRebuilds,
        rescheduleConversationAutosaves: () => {
          for (const sessionId of autoSaveDelayTasks.keys()) {
            void scheduleConversationAutosave(sessionId, true).catch((error) => {
              context.diagnostics.warn('更新 AI 对话自动保存时间失败', error);
            });
          }
        },
        rememberPreviousFileStem: (sourceId, stem) => {
          const stems = previousMemoryFileStems.get(sourceId) ?? new Set<string>();
          stems.add(stem);
          previousMemoryFileStems.set(sourceId, stems);
        },
        rememberComposerDraft: (assistantId, draft) => composerDrafts.set(assistantId, draft),
        resetTransientRuntime: () => {
          for (const task of preparationTasks.values()) task.cancel();
          for (const task of generationTasks.values()) task.cancel();
          for (const task of memoryTasks.values()) task.cancel();
          for (const task of autoSaveDelayTasks.values()) task.cancel();
          for (const task of memoryRebuildTasks.values()) task.cancel();
          for (const task of memoryFileTasks.values()) task.cancel();
          for (const task of memoryFileImportTasks.values()) task.cancel();
          preparationTasks.clear();
          generationTasks.clear();
          memoryTasks.clear();
          memoryCommitPreparations.clear();
          autoSaveDelayTasks.clear();
          memoryRebuildTasks.clear();
          memoryFileTasks.clear();
          previousMemoryFileStems.clear();
          memoryFileImportTasks.clear();
          memoryFileImportPreparations.clear();
          for (const task of memoryCandidateTasks.values()) task.cancel();
          memoryCandidateTasks.clear();
          generationRuntimeBySession.clear();
          generationActionBySession.clear();
          lastPrepareRequestBySession.clear();
          preparations.clear();
        },
        memoryAutoReindexDelayMs: MEMORY_AUTO_REINDEX_DELAY_MS,
      });
      registerAIAssistantUI(context, panel, toolbar, memoryDeleteDialog);
      const restoredAssistants = readAssistantInstances();
      if (restoredAssistants.length > 0) {
        activeAssistantId = restoredAssistants.at(-1)?.id;
        context.ui.activateSurface('overlay.floating', 'ai.panel', 'ai.close');
      }
      promptTemplateRuntime.restorePersonal();
      void context.queries.ask('system.preferences.read@1', { key: PERSONAL_AI_MEMORY_DIRECTORY_KEY }).then(receipt => receipt.value)
        .then(async (value) => {
          if (generation !== lifecycleGeneration) return;
          if (!isFileDirectoryTarget(value)) return;
          if (!await canReusePersistedFileHandle(value)) return;
          if (generation !== lifecycleGeneration) return;
          releaseMemoryDirectoryLease?.();
          memoryDirectory = value;
          memoryFileError = undefined;
          releaseMemoryDirectoryLease = context.resources.track('file', () => {
            if (memoryDirectory === value) memoryDirectory = undefined;
          });
          invalidateState();
        })
        .catch((error) => context.diagnostics.warn('读取本机 AI 记忆文件夹授权失败', error));
      void scheduleOutdatedMemoryRebuilds().catch((error) => {
        context.diagnostics.warn('启动时检查记忆索引失败', error);
      });
      for (const session of Object.values(readSessions())) {
        void scheduleConversationAutosave(session.id).catch((error) => {
          context.diagnostics.warn('恢复 AI 对话自动保存失败', error);
        });
      }
    },

    stop(context) {
      lifecycleGeneration += 1;
      invalidateConversationDirectories(context);
      releaseMemoryDirectoryLease?.();
      releaseMemoryDirectoryLease = undefined;
      memoryDirectory = undefined;
      memoryFileError = undefined;
      context.ui.deactivateSurface('overlay.modal', 'ai.memory.deleteConfirm');
      for (const task of preparationTasks.values()) task.cancel();
      for (const task of generationTasks.values()) task.cancel();
      for (const task of memoryTasks.values()) task.cancel();
      for (const task of autoSaveDelayTasks.values()) task.cancel();
      for (const task of memoryRebuildTasks.values()) task.cancel();
      for (const task of memoryFileTasks.values()) task.cancel();
      for (const task of memoryFileImportTasks.values()) task.cancel();
      for (const task of memoryCandidateTasks.values()) task.cancel();
      preparationTasks.clear();
      generationTasks.clear();
      memoryTasks.clear();
      memoryCommitPreparations.clear();
      autoSaveDelayTasks.clear();
      memoryRebuildTasks.clear();
      memoryFileTasks.clear();
      memoryFileImportTasks.clear();
      memoryFileImportPreparations.clear();
      memoryCandidateTasks.clear();
      generationRuntimeBySession.clear();
      generationActionBySession.clear();
      lastPrepareRequestBySession.clear();
      preparations.clear();
    },
  };
}

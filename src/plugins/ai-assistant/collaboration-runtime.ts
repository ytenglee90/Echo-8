import type {DocumentRevisionSnapshot} from '../../protocols/files.ts';
import {agentToolFailure} from './agent-failures.ts';
import {assertTaskAcceptance} from './engine/acceptance.ts';
import {projectWorkflowRoute,projectWorkflowImpact} from './engine/workflow-diagnostics.ts';
import type {WorkflowContinueInput} from '../../protocols/assistant-diagnostics.ts';
import {AssistantFault,type AssistantFailure} from '../../protocols/assistant-fault.ts';
import {revisedTaskOutputs,revisionRerunReason,retainLoopOutputs} from './engine/rerun-context.ts';
import {registerArtifactDirectory,planWorkflowAdoption} from './engine/artifact-directory.ts';
import {registerSourceVersions,inheritSourceArchive} from './engine/source-versions.ts';
import {registerWorkflowTemplates} from './engine/workflow-templates.ts';
import type {WorkflowTakeover,WorkflowWorkbenchState} from '../../protocols/assistant-workbench.ts';
import {registerAssistantContextRuntime} from './engine/context-runtime.ts';
import {resolveAssistantContextInputs} from './engine/context-inputs.ts';
import {engineExecutionLease} from './engine/execution-lease.ts';
import {registerEngineToolOperations,recoverEngineToolOperations,engineToolGuard} from './engine/tool-operations.ts';
import {compileAssistantEngine,assertEngineCardSources,assertEngineModel,LEGACY_CHECK_NOTICE} from './engine/compiler.ts';
import {registerCollaborationExecution,collaborationGenerateWithBudget,AssistantUnsentAttemptError} from './collaboration-execution.ts';
import {assertCollaborationExecution} from '../../protocols/ai-collaboration-execution.ts';
import {
  assertCollaborationBindings,
  changedCollaborationTasks,
  invalidateCollaboration,
  pendingEditableOutputIds,
  sourceMatches,
} from './collaboration-integrity.ts';
import { isAIAgentOptions, type AIAssistantSettingsUpdate, type AIAutomationUpdate } from '../../protocols/ai-agent.ts';
import { readToolsAccess } from './tools-access.ts';
import type {EntityDeletePlan} from '../../protocols/selection.ts';
import {registerCollaborationAppearance} from './collaboration-appearance.ts';
import {collaborationOutputTitle} from './collaboration-title.ts';
import {canvasRequestDisposition} from '../../services/ai-task-route.ts';
import {AI_EXECUTION_KINDS,type AIExecutionStepRequest} from '../../protocols/ai-execution.ts';
import {projectExecution} from './execution-state.ts';
import {recordExecutionStep} from './execution-progress.ts';
import {isStandaloneConversation} from './context-intent.ts';
import type {GroupRecord} from '../../protocols/groups.ts';
import {registerCollaborationBindingPlans} from './collaboration-binding-plans.ts';
import {registerCollaborationOperations} from './collaboration-operations.ts';
import {cleanCollaborationInsertion} from './collaboration-relations.ts';
import type {CanvasControlAction,CanvasOperationReceipt} from '../../protocols/canvas-control.ts';
import {
  createId,
  isRecord,
  type CommandRegistration,
  type CommandRegistrar,
  type CommandOutcome,
  type PatchOperation,
  type PluginContext,
  type TaskHandle,
} from '../../core/contracts.ts';
import {
  type CollaborationRoleSync,
  AI_COLLABORATION_NAMESPACE as NS,
  assertCollaborationGraph,
  collaborationId,
  emptyCollaborationGraph,
  isCollaborationCard,
  isCollaborationPlan,
  type CollaborationCard,
  type CollaborationGraph,
  type CollaborationRun,
  type CollaborationState,
  type CollaborationTask,
  type CollaborationTaskKey,
  type CollaborationLinkLabels,
  type CollaborationInputsRequest,
  type CollaborationReviseFailedRequest,
  type CollaborationSource,
  type CollaborationStartFromV2,
} from '../../protocols/ai-collaboration.ts';
import { MAX_CONNECTION_LABEL_LENGTH } from '../../protocols/connections.ts';
import type { AIAssistantInstanceState } from './types.ts';
import { AI_SESSION_NAMESPACE, formatAITranscriptEntry, planTranscriptAppend } from './transcript-storage.ts';
import type { AISessionRecord } from '../../protocols/ai.ts';
import {
  assertCollaborationSources,
  collaborationTextSnapshot,
  collaborationMemorySources,
  collaborationTextSources,
  readCollaborationSource,
  generateCollaboration,
} from './collaboration-generation.ts';
import {
  AI_UI_NAMESPACE,
  createAssistantSession,
  type AssistantSessionSettings,
} from './assistant-workspace.ts';
import { registerCollaborationCanvas, collaborationLinks } from './collaboration-canvas.ts';
import {
  collaborationWorkCard,
  publishCollaborationWork,
} from './collaboration-sequence.ts';
import {
  initializeCollaborationLoops,
  resolveCollaborationLoopLimits,
  loopWorkCard,
  registerCollaborationLoops,
} from './collaboration-loops.ts';
import {
  collaborationRunComplete,
  collaborationLoopMembers,
} from '../../protocols/ai-collaboration-loop.ts';
import {
  assertCollaborationExecutionOrder,
  assertCollaborationExecutionScope,
  assertCollaborationRunConstraints,
  collaborationExecutionScope,
  collaborationTaskReady,
  collaborationStallReason,
} from '../../protocols/ai-collaboration-scheduling.ts';
import {readAISkillCatalog} from './skills-runtime.ts';
import {collaborationForwardScope} from '../../protocols/ai-collaboration-entry.ts';

const changed = 'ai.collaboration.changed@1';
const cardKey = (v: unknown): v is { cardId: string } => isRecord(v) && collaborationId(v.cardId);
const runCardKey = (v: unknown): v is { cardId: string; runId: string } => cardKey(v) && collaborationId((v as { runId?: unknown }).runId);
const taskKey = (v: unknown): v is CollaborationTaskKey => runCardKey(v) && collaborationId((v as { attempt?: unknown }).attempt);
const failureText=(error:unknown)=>{const text=error instanceof Error?error.message:String(error);return /HTTP\s*401\b|Authentication Fails/iu.test(text)?'模型连接认证失败（HTTP 401）。请在助手设置中重新保存有效的 API Key 后重试。':text;};
const patch = (key: string, value: unknown): PatchOperation => ({ op: 'set', domain: 'document', namespace: NS, key, value });
export function collaborationSessionBusy(context: PluginContext, sessionId: string): boolean {
  const id = context.store.readValue<string>(NS, 'latestRunId');
  const run = id ? context.store.readValue<CollaborationRun>(NS, 'run:' + id) : undefined;
  return !!run && run.version === 1 && run.state === 'running' && run.graph.cards.some(c => c.sessionId === sessionId && run.tasks[c.id]?.status === 'running');
}
export function collaborationRolePatches(context: PluginContext, assistants: AIAssistantInstanceState[]): PatchOperation[] {
  const graph = context.store.readValue<CollaborationGraph>(NS, 'graph'); if (!graph || graph.version !== 1) return [];
  const cards = graph.cards.map(card => { const assistant = assistants.find(a => a.sessionId === card.sessionId); return assistant ? { ...card,
    agentOptions: assistant.agentOptions ?? { version: 1 as const, mode: 'auto' as const, skillIds: [] }, providerId: assistant.providerProfileId, memorySourceIds: assistant.memorySourceIds ?? [] } : card; });
  return JSON.stringify(cards) === JSON.stringify(graph.cards) ? [] : [patch('graph', { ...graph, revision: graph.revision + 1, cards })];
}

/** AI owns roles, sessions and orchestration. Text remains exclusively owned by content capabilities. */
export function registerAICollaboration(context: PluginContext, components: { layer?: unknown; controls?:unknown }, options: {
  assistants(): AIAssistantInstanceState[]; sessions(): Record<string, AISessionRecord>; chatBusy?(sessionId: string): boolean;
}) {
  const ownership=engineExecutionLease(context);
  let executionSlots=8;
  const capacityReady=context.capabilities.request<import('../../protocols/network.ts').ExecutionCapacity>('execution.capacity@1').then(capacity=>{executionSlots=Math.max(1,Math.min(capacity.taskSlots,capacity.generationSlots));}).catch(()=>undefined);
  let editingId: string | undefined, stopped = false, historyHeld = false, historyEpoch = 0;
  let validation:TaskHandle<void>|undefined;const delivering=new Set<string>();
  let preparation:{id:string;cardId?:string;identity:Promise<DocumentRevisionSnapshot>;handle:TaskHandle<unknown>}|undefined;
  let startedPreparation:{id:string;runId:string}|undefined;
  const cancelPreparation=()=>{const previous=preparation;preparation=undefined;startedPreparation=undefined;previous?.handle.cancel();context.signals.emit(changed);};
  context.resources.track('other',cancelPreparation);
  const handles = new Map<string, TaskHandle<void>>();
  const failures = new Map<string, {message:string;failure:AssistantFailure}>(), pending = new Set<string>(),unsentAttempts=new Set<string>();
  let stopPolling:(()=>void)|undefined;
  const pollExecution=()=>{if(!stopPolling)stopPolling=context.resources.interval(()=>{if(handles.size)context.signals.emit('ai.execution.changed@1');else{stopPolling?.();stopPolling=undefined;}},1000);};
  let takeover:WorkflowTakeover|undefined;
  let recoveredEpoch=-1;
  context.events.subscribe('document.replaced',()=>{takeover=undefined;});
  const evidenceCache=new Map<string,import('../../protocols/skill-acceptance.ts').AcceptanceSource[]>();
  context.resources.track('other',()=>evidenceCache.clear());context.events.subscribe('document.replaced',()=>evidenceCache.clear());
  context.events.subscribe('ai.toolsAccess.changed@1',()=>evidenceCache.clear());
  registerArtifactDirectory(context,{evidence:(runId,attempt)=>evidenceCache.get(runId+':'+attempt)});
  const graph = (): CollaborationGraph => {
    const rules=context.store.readValue<{version:number}>(NS,'loopRules');if(rules&&rules.version!==2)throw new Error('循环协议版本不受支持，已保留原数据');
    const value = context.store.readValue<CollaborationGraph>(NS, 'graph') ?? emptyCollaborationGraph();
    assertCollaborationGraph(value); return value;
  };
  const currentRun = (): CollaborationRun | undefined => {
    const id = context.store.readValue<string>(NS, 'latestRunId'), run = id ? context.store.readValue<CollaborationRun>(NS, 'run:' + id) : undefined;
    if (run && run.version !== 1) throw new Error('协作执行记录版本暂不支持，已保留原始数据');
    if (run) {
      assertCollaborationExecution(run);
      assertCollaborationGraph(run.graph);
      if(run.automation!==undefined||run.entry!==undefined)assertCollaborationRunConstraints(graph(),run);
      if (Object.values(run.tasks).some(task => task.sequence && (task.sequence.version !== 1 || !Array.isArray(task.sequence.completed)))) throw new Error('逐项执行记录版本暂不支持，已保留原始数据');
    }
    return run;
  };
  const linkLabels = (): CollaborationLinkLabels => {
    const value=context.store.readValue<CollaborationLinkLabels>(NS,'linkLabels')??{version:1,revision:1,values:{}};
    if(value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||!isRecord(value.values)||Object.keys(value.values).length>2000||Object.entries(value.values).some(([id,label])=>id.length>1500||typeof label!=='string'||label.length>MAX_CONNECTION_LABEL_LENGTH))throw new Error('连线文字版本或内容不受支持，原始数据已保留');
    if (value.sizes && (!isRecord(value.sizes) || Object.keys(value.sizes).length > 2000 || Object.values(value.sizes).some(size => !isRecord(size) || !Number.isFinite(size.width) || !Number.isFinite(size.height)))) throw new Error('连线文字框数据无效，原始数据已保留');
    return value;
  };
  const operations=registerCollaborationOperations(context,{graph,run:currentRun,labels:linkLabels});
  registerEngineToolOperations(context,()=>historyHeld);
  const execution=registerCollaborationExecution(context,{current:currentRun,graph,held:()=>historyHeld});
  registerCollaborationAppearance(context,graph);
  registerAssistantContextRuntime(context,{graph,current:currentRun,held:()=>historyHeld});
  registerSourceVersions(context,{current:currentRun,held:()=>historyHeld});
  const register=((registration:CommandRegistration)=>context.commands.register({...registration,handle:async(input,envelope,prepared)=>{
    const result=await registration.handle(input,envelope,prepared);
    return result.transaction?.patches.some(p=>p.namespace===NS)?operations.execute(result):result;
  }})) as CommandRegistrar;
  const invalidate = () => context.signals.emit(changed);
  const outcome = (label: string, patches: PatchOperation[], result?: unknown, history = true): CommandOutcome => ({ result,
    transaction: { label, patches, history, events: [{ type: changed, payload: {} }] } });
  const editGraph = (label: string, next: CollaborationGraph): CommandOutcome => {
    if (currentRun()?.state === 'running') throw new Error('请先结束或取消当前协作，再修改任务配置');
    assertCollaborationGraph(next);assertCollaborationExecutionOrder(next); return outcome(label, [patch('graph', { ...next, revision: graph().revision + 1 }),
      { op: 'delete', domain: 'document', namespace: NS, key: 'latestRunId' }]);
  };
  registerCollaborationBindingPlans(context,{graph,run:currentRun,bindings:operations.bindings,busy:operations.busy,plan:next=>editGraph('同步画布连线与助手输入',{...next,cards:next.cards.map(cleanCollaborationInsertion)}).transaction!});
  const saveRun = (run: CollaborationRun, label: string, history = false) => outcome(label, [patch('run:' + run.id, run)], undefined, history);
  registerWorkflowTemplates(context,{graph,instantiate:async(cards,expectedRevision)=>{
    const before=graph();if(before.revision!==expectedRevision)throw new Error('画布流程已变化，请重新检查模板');
    const offset=before.cards.length?Math.max(...before.cards.map(c=>c.x))+600:0;cards=cards.map(c=>({...c,x:c.x+offset}));
    const result=editGraph('从模板创建独立流程',{...before,cards:[...before.cards,...cards]}),sessions=cards.map((card,i):PatchOperation=>({op:'set',domain:'document',namespace:AI_SESSION_NAMESPACE,key:card.sessionId,value:{...createAssistantSession(i+1,card.sessionId,Date.now()),title:card.name}}));
    result.transaction!.patches.unshift(...sessions);const applied=await operations.execute(result);return {...applied,result:{cardIds:cards.map(c=>c.id)}};
  }});
  const loops=registerCollaborationLoops(context,{graph,current:currentRun,held:()=>historyHeld,register,save:saveRun,execute:operations.execute});
  const rolePatches = (cards: CollaborationCard[]): PatchOperation[] => {
    const settings = { ...context.store.readValue<Record<string, AssistantSessionSettings>>(AI_UI_NAMESPACE, 'sessionSettings') ?? {} };
    for (const card of cards) settings[card.sessionId] = { ...settings[card.sessionId], agentOptions: card.agentOptions, providerProfileId: card.providerId, memorySourceIds: card.memorySourceIds };
    const assistants = options.assistants().map(a => { const card = cards.find(c => c.sessionId === a.sessionId); return card ? { ...a, agentOptions: card.agentOptions, providerProfileId: card.providerId, memorySourceIds: card.memorySourceIds } : a; });
    return [{ op: 'set', domain: 'workspace', namespace: AI_UI_NAMESPACE, key: 'sessionSettings', value: settings },
      { op: 'set', domain: 'workspace', namespace: AI_UI_NAMESPACE, key: 'assistants', value: assistants }];
  };
  const requireRun = (id: string): CollaborationRun => {
    const run = currentRun(); if (!run || run.id !== id || run.state !== 'running') throw new Error('协作执行已结束或失效'); return structuredClone(run);
  };
  const requireTask = (key: CollaborationTaskKey): { run: CollaborationRun; task: CollaborationTask } => {
    const run = requireRun(key.runId), task = run.tasks[key.cardId]; if (!task || task.attempt !== key.attempt) throw new Error('任务尝试已失效'); return { run, task };
  };
  const close = () => { editingId = undefined; invalidate(); };
  const show = (id: string,sessionId?:string) => { const card=graph().cards.find(card=>card.id===id)??(id==='@run-options'?graph().cards[0]:undefined),session=card?.sessionId??sessionId;if(!session)throw new Error('助手卡片不存在');context.commands.defer('ai.assistant.openSession',{sessionId:session});context.commands.defer('ai.collaboration.openSettings@1',{cardId:card?.id??id}); };
  const ready=collaborationTaskReady;
  const assertLoopBudget=(run:CollaborationRun)=>{if(Object.values(run.loops??{}).some(loop=>loop.status==='exhausted'||loop.status==='blocked'))throw new Error('循环已达轮数上限，请停止流程后调整循环设置再运行');};
  const assertRunExecution=(run:CollaborationRun)=>assertCollaborationRunConstraints(graph(),run);
  const holdExecution=(run:CollaborationRun,reason:string)=>{
    run.paused=true;
    for(const task of Object.values(run.tasks))if(task.delivery)task.delivery.held=true;
    const blocked=Object.values(run.tasks).find(task=>task.status==='waiting')??Object.values(run.tasks).find(task=>task.status==='running')??Object.values(run.tasks)[0];
    if(blocked){blocked.status='failed';blocked.error=reason;}
    return saveRun(run,'执行依赖检查未通过，保留成果并暂停');
  };
  const reconcile = (admit: boolean) => {
    if (stopped) return;
    const run = currentRun();
    if(!run||run.state!=='running')void ownership.release();
    for (const [attempt, handle] of handles) if (!run || run.state !== 'running' || !Object.values(run.tasks).some(t => t.attempt === attempt && t.status === 'running')) {
      handle.cancel(); handles.delete(attempt); failures.delete(attempt);unsentAttempts.delete(attempt);
    }
    if (!admit || historyHeld || !run || run.state !== 'running' || run.paused) return;
    try{assertRunExecution(run);}catch{if(!run.paused)context.commands.defer('ai.collaboration.validate@1',{runId:run.id});return;}
    loops.schedule(run);
    for (const card of run.graph.cards) {
      const task=run.tasks[card.id];if(task?.status!=='running')continue;
      const key={runId:run.id,cardId:card.id,attempt:task.attempt};
      if(task.delivery){if(!task.delivery.held&&!delivering.has(task.attempt)){delivering.add(task.attempt);context.commands.defer('ai.collaboration.deliver@1',key);}continue;}
      if(handles.has(task.attempt)||handles.size>=executionSlots)continue;
      const limits=execution.attemptLimits(run.id,task);
      const handle=context.tasks.schedule({category:'ai-collaboration',label:card.name,priority:20,timeoutMs:limits.timeoutMs,maxRetries:0,run:async(signal,_report,control)=>{
        const deadline=Date.now()+limits.timeoutMs;
        const dispatch=control.commands?.dispatch??control.dispatch;if(!dispatch||!task.lease)throw new Error('执行尝试缺少已登记的授权，未调用模型');
        const begin=await dispatch('ai.collaboration.execution.begin@1',{...key,leaseId:task.lease.id});if(!begin.started){const current=await context.queries.ask<CollaborationState>('ai.collaboration.state@1'),snapshot=context.store.readValue<{started:boolean}>(NS,`attempt:${key.runId}:${key.attempt}`);if(current.run?.id===key.runId&&current.run.paused&&snapshot?.started===false)throw new AssistantUnsentAttemptError(new Error('任务在开始执行前已暂停'));throw new Error(begin.reason??'尝试已经执行过，未重复调用模型');}
        let sequence=task.execution?.sequence??0;
        const progress:import('./collaboration-generation.ts').CollaborationProgress=async(kind,status,message,resources)=>{await dispatch('ai.collaboration.step@1',{version:1,...key,leaseId:task.lease!.id,sequence:++sequence,kind,status,message,resources});};
        const frozenProvider=run.engine?.cards.find(plan=>plan.cardId===card.id)?.provider;
        const verify=async()=>{await ownership.assert(run.engine!.scopeId);await assertEngineModel(context,run,card.id);};
        const workCard=loopWorkCard(run,collaborationWorkCard(card,task));
        const generated=await generateCollaboration(context,{...workCard,providerId:frozenProvider?.id??workCard.providerId},task.inputs,task.attempt,signal,task.retryContext,collaborationGenerateWithBudget(context,key,task.lease.id,dispatch,signal,verify),progress,engineToolGuard(context,key,task.lease.id,dispatch,signal,verify),run.engine?.cards.find(plan=>plan.cardId===card.id)?.outputContracts,{previousIds:[...task.previousOutputs?.sources??[],...task.outputs].map(s=>s.id),connectedIds:task.groups?.filter(g=>card.objectBindings?.inputGroupIds.includes(g.id)).flatMap(g=>g.memberIds),policy:run.engine?.cards.find(plan=>plan.cardId===card.id)?.contextPolicy,limits,deadline,recovery:{binding:JSON.stringify([run.id,card.id,workCard,run.engine?.cards.find(plan=>plan.cardId===card.id)]),checkpoints:execution.preparations(run.id,task),save:async checkpoints=>{await verify();await dispatch('ai.collaboration.preparation.save@1',{version:1,...key,leaseId:task.lease!.id,checkpoints});}},record:async (report,evidence)=>{if(report.status==='ready'){evidenceCache.set(run.id+':'+task.attempt,evidence);while(evidenceCache.size>10)evidenceCache.delete(evidenceCache.keys().next().value!);}await dispatch('ai.collaboration.context.record@1',{version:1,...key,leaseId:task.lease!.id,report});if(report.status==='ready')await dispatch('ai.collaboration.sources.record@1',{version:1,...key,leaseId:task.lease!.id,evidence});}});
        signal.throwIfAborted();await dispatch('ai.collaboration.stage@1',{...key,leaseId:task.lease.id,bodies:generated.bodies,provider:generated.result.provider,model:generated.result.model,quality:generated.quality,loopVerdict:generated.loopVerdict});
      }});
      handles.set(task.attempt,handle);pollExecution();
      void handle.result.catch(error=>{if(stopped||handles.get(task.attempt)!==handle)return;if(error instanceof AssistantUnsentAttemptError)unsentAttempts.add(task.attempt);failures.set(task.attempt,{message:failureText(error),failure:agentToolFailure(error,'generation').failure as AssistantFailure});context.commands.defer('ai.collaboration.fail@1',key);});
    }
    if (run.paused) return;
    let slots = Math.min(run.graph.concurrency,executionSlots) - Object.values(run.tasks).filter(t => t.status === 'running').length - pending.size;
    for (const card of run.graph.cards) if (slots > 0 && ready(run, card) && !pending.has(card.id) && !options.chatBusy?.(card.sessionId)) {
      pending.add(card.id); slots--; context.commands.defer('ai.collaboration.claim@1', { runId: run.id, cardId: card.id });
    }
    if(collaborationStallReason(run))context.commands.defer('ai.collaboration.validate@1',{runId:run.id});
  };
  context.events.subscribe(changed, () => { invalidate(); context.signals.emit('ai.state.invalidated'); context.signals.emit('selection.entities.invalidated@1'); context.signals.emit('connection.targets.invalidated'); context.signals.emit('connections.invalidated');const run=currentRun();if(run){context.commands.defer('ai.collaboration.execution.init@1',{runId:run.id});context.commands.defer('ai.collaboration.observe@1',{runId:run.id});} reconcile(true); context.commands.defer('ai.collaboration.applyRoles@1'); });
  context.events.subscribe('ai.collaboration.telemetry@1',()=>{context.signals.emit('ai.collaboration.telemetry@1');reconcile(true);});
  context.signals.subscribe('ai.state.invalidated',()=>reconcile(true));
  context.events.subscribe('history.changed',envelope=>{if(envelope.sourcePlugin==='core.persistence')return;cancelPreparation();historyHeld=true;historyEpoch++;for(const handle of handles.values())handle.cancel();handles.clear();const run=currentRun();if(run?.state==='running')context.commands.defer('ai.collaboration.hold@1',{runId:run.id,epoch:historyEpoch});invalidate();reconcile(false);});
  const scheduleValidation=()=>{const run=currentRun();if(validation||!run||run.state==='cancelled')return;const id=run.id;const handle=context.tasks.schedule({category:'ai-collaboration-validation',priority:10,delayMs:25,run:async(_signal,_report,control)=>{await (control.commands?.dispatch??control.dispatch)?.('ai.collaboration.validate@1',{runId:id});}});validation=handle;void handle.result.finally(()=>{if(validation===handle)validation=undefined;}).catch(()=>undefined);};
  for(const type of ['content.changed','node.renamed','node.presentation.changed','nodes.deleted','group.members.changed','group.ungrouped','ai.skills.changed@1'] as const)context.events.subscribe(type,scheduleValidation);
  context.commands.register({type:'ai.collaboration.validate@1',validate:(v):v is {runId:string}=>isRecord(v)&&collaborationId(v.runId),handle:async input=>{
    const current=currentRun();if(!current||current.id!==input.runId||current.state==='cancelled')return {};const run=structuredClone(current);
    if(run.state==='running'){
      try{assertRunExecution(run);}catch(error){return run.paused?{}:holdExecution(run,error instanceof Error?error.message:String(error));}
      const stalled=collaborationStallReason(run);if(stalled)return holdExecution(run,stalled);
    }
    const invalid=await changedCollaborationTasks(context,run);return invalidateCollaboration(run,invalid)?saveRun(run,'标记过期成果并停止受影响任务'):{};
  }});
  context.commands.register({type:'ai.collaboration.hold@1',validate:(v):v is {runId:string;epoch:number}=>isRecord(v)&&collaborationId(v.runId)&&Number.isSafeInteger(v.epoch),handle:input=>{const current=currentRun();if(!historyHeld||input.epoch!==historyEpoch||current?.id!==input.runId||current.state!=='running')return {};const run=structuredClone(current);run.paused=true;for(const task of Object.values(run.tasks))if(task.status==='running'&&!task.delivery){task.status='failed';task.error='历史已变更，执行已暂停；不会自动重放请求，请明确重试';}return saveRun(run,'历史变更后暂停自动执行');}});
  context.events.subscribe('document.replaced', envelope => { const previous=preparation,payload=envelope.payload as {identity?:{version:1;epoch:number}};if(previous)void previous.identity.then(snapshot=>{const identity=snapshot.identity;if(preparation===previous&&(!identity||payload.identity?.version!==1||identity.epoch<payload.identity.epoch))cancelPreparation();}).catch(()=>{if(preparation===previous)cancelPreparation();});void ownership.release();close(); pending.clear(); for (const handle of handles.values()) handle.cancel(); handles.clear(); delivering.clear(); validation?.cancel();validation=undefined; failures.clear(); if(payload.identity)context.commands.defer('ai.collaboration.recover@2',{epoch:payload.identity.epoch});else context.commands.defer('ai.collaboration.recover@1'); });
  context.resources.track('other', () => { stopped = true; for (const handle of handles.values()) handle.cancel(); handles.clear(); pending.clear(); delivering.clear();validation?.cancel();validation=undefined; failures.clear(); close(); });
  context.ui.contribute({ id: 'ai.collaboration.layer', slot: 'canvas.entities', kind: 'view', label: '协作助手', component: components.layer, priority: 20 });
  register({type:'ai.collaboration.openSettings@1',validate:cardKey,handle:async input=>{const card=graph().cards.find(card=>card.id===input.cardId),assistant=card&&options.assistants().find(assistant=>assistant.sessionId===card.sessionId);if(!assistant)throw new Error('助手已经关闭');await context.commands.invoke('ai.agent.options.open@1',{assistantId:assistant.id});return {};}});
  context.queries.register({ type: 'ai.collaboration.state@1', handle: (): CollaborationState => {
    try { return { graph: graph(), run: currentRun(),takeover,...preparation?{preparation:{version:1 as const,id:preparation.id,cardId:preparation.cardId}}:{}, editingId, linkLabels:linkLabels() }; }
    catch (error) { return { graph: emptyCollaborationGraph(), error: error instanceof Error ? error.message : '协作数据不可用，已保留原始数据' }; }
  } });
  context.queries.register({type:'ai.execution.state@1',validate:(v):v is {sessionId:string;offset?:number}=>isRecord(v)&&collaborationId(v.sessionId)&&(v.offset===undefined||Number.isSafeInteger(v.offset)&&Number(v.offset)>=0),handle:async input=>{
    const run=currentRun(),view=projectExecution({graph:graph(),run},input.sessionId,input.offset);if(!run||view.status!=='running'||view.current!=='generate'||!view.cardId||!view.attempt)return view;
    const ledger=context.store.readValue<import('../../protocols/ai-collaboration-execution.ts').CollaborationLedger>(NS,'execution:'+run.id),receipt=ledger?.pending.map(id=>context.store.readValue<import('../../protocols/ai-collaboration-execution.ts').CollaborationRequestReceipt>(NS,'request:'+id)).find(r=>!!r&&r.cardId===view.cardId&&r.attempt===view.attempt&&r.status==='reserved');
    if(!receipt)return view;
    const statuses=await context.capabilities.requestAll<import('../../protocols/network.ts').NetworkAdmissionSnapshot>('ai.provider.admission@1'),status=statuses.length===1?statuses[0]:undefined;if(!status||status.version!==1||status.queued<=0)return view;
    const pages=await context.capabilities.requestAll<import('../../protocols/ai-request-inspection.ts').AIWorkflowTracePage>('ai.provider.requestTrace@2',{sessionId:input.sessionId,workflow:{version:1,runId:run.id,cardId:view.cardId,attempt:view.attempt,requestId:receipt.id}});if(pages.length!==1||pages[0]!.requests.length)return view;
    return {...view,status:'waiting' as const,label:status.reason==='rate-limit'?'等待发送 · 当前连接限流':'等待发送 · 当前网络并发已满',detail:`本卡请求尚未出现在实际发送记录；当前连接有 ${status.queued} 个排队请求。${status.retryAt?'预计 '+new Date(status.retryAt).toLocaleTimeString('zh-CN')+' 可再次准入。':''}`};
  }});
  context.commands.register({type:'ai.collaboration.step@1',validate:(v):v is AIExecutionStepRequest=>taskKey(v)&&isRecord(v)&&v.version===1&&collaborationId(v.leaseId)&&Number.isSafeInteger(v.sequence)&&Number(v.sequence)>0&&AI_EXECUTION_KINDS.includes(v.kind as import('../../protocols/ai-execution.ts').AIExecutionKind)&&['running','completed'].includes(String(v.status))&&(v.message===undefined||typeof v.message==='string'&&v.message.length<=400)&&(v.resources===undefined||Array.isArray(v.resources)&&v.resources.length<=24&&v.resources.every(path=>typeof path==='string'&&path.length<=240)),handle:input=>{
    const current=currentRun();if(!current||current.id!==input.runId||current.state!=='running')return {};
    const existing=current.tasks[input.cardId];if(!existing||existing.attempt!==input.attempt||existing.status!=='running'||existing.lease?.id!==input.leaseId||existing.stale||input.sequence<=(existing.execution?.sequence??0))return {};
    const run=structuredClone(current);recordExecutionStep(run.tasks[input.cardId]!,input.kind,input.status,input.message,input.resources);
    run.tasks[input.cardId]!.execution!.sequence=input.sequence;
    return {transaction:{label:'记录助手执行步骤',history:false,patches:[patch('run:'+run.id,run),...execution.recordProgress(run,run.tasks[input.cardId]!)],events:[{type:'ai.collaboration.telemetry@1',payload:{}},{type:'ai.execution.changed@1',payload:{sessionId:run.graph.cards.find(c=>c.id===input.cardId)?.sessionId}}]}};
  }});
  context.events.subscribe('ai.execution.changed@1',event=>context.signals.emit('ai.execution.changed@1',event.payload));
  registerCollaborationCanvas(context, { graph,
    graphPlan:(label,next)=>{
      if(label==='移动助手卡片'){assertCollaborationGraph(next);return {patches:[patch('graph',{...next,revision:graph().revision+1})],events:[{type:changed,payload:{}}]};}
      return editGraph(label,next).transaction!;
    },
    deletePlan:async ids=>{
      if(operations.busy())return {patches:[]};
      const before=graph(),links=collaborationLinks(before,currentRun());
      const logical=await context.capabilities.requestAll<import('../../protocols/connections.ts').ConnectionLogicalGraph>('connections.logicalGraph@1');
      for(const path of logical.flatMap(part=>part.links))if(path.segments.some(id=>ids.has(id)))ids.add(path.id);
      for(const [logical,edge]of Object.entries(operations.bindings().values))if(ids.has(edge.id))ids.add(logical);
      const cards=before.cards.filter(c=>!ids.has(c.id)).map(c=>{
        const deleted=links.filter(l=>l.cardId===c.id&&ids.has(l.id));
        return cleanCollaborationInsertion({...c,loopEnabled:c.loopEnabled??!!c.loop,loop:c.loop&&(collaborationLoopMembers(before,c.id).some(id=>ids.has(id))||deleted.some(link=>link.kind==='loop'))?undefined:c.loop,inputNodeIds:c.inputNodeIds.filter(id=>!ids.has(id)&&!deleted.some(l=>l.kind==='input'&&l.from===id)),
          ...c.objectBindings?{objectBindings:{...c.objectBindings,inputGroupIds:c.objectBindings.inputGroupIds.filter(id=>!ids.has(id)&&!deleted.some(l=>l.kind==='input'&&l.from===id)),insertionGroupIds:c.objectBindings.insertionGroupIds.filter(id=>!ids.has(id)&&!deleted.some(l=>l.kind==='input'&&l.from===id)),outputGroupId:c.objectBindings.outputGroupId&&(ids.has(c.objectBindings.outputGroupId)||deleted.some(l=>l.kind==='output'&&l.to===c.objectBindings?.outputGroupId))?undefined:c.objectBindings.outputGroupId}}:{},
          upstreamIds:c.upstreamIds.filter(id=>!ids.has(id)&&!deleted.some(l=>l.kind==='upstream'&&l.from===id||l.kind==='input'&&l.inheritedFrom?.includes(id))),
          ...(c.outputNodeIds?{outputNodeIds:c.outputNodeIds.filter(id=>!ids.has(id)&&!deleted.some(l=>l.kind==='output'&&l.to===id))}:{}),
          ...(c.hiddenOutputNodeIds||deleted.some(l=>l.kind==='output')?{hiddenOutputNodeIds:[...new Set([...(c.hiddenOutputNodeIds??[]),...deleted.filter(l=>l.kind==='output').map(l=>l.to)])]}:{})});
      });
      if(JSON.stringify(cards)===JSON.stringify(before.cards))return {patches:[]};
      const run=currentRun(),patches=[patch('graph',{...before,revision:before.revision+1,cards})];
      const values=Object.fromEntries(Object.entries(operations.bindings().values).filter(([key,edge])=>!ids.has(edge.id)&&(!key.startsWith('assistant-link:loop:')||cards.some(card=>card.id===edge.from&&card.loop?.entryId===edge.to))));
      patches.push(patch('canvasBindings',{version:2,values}));
      if(run?.state==='running')patches.push(patch('run:'+run.id,{...run,state:'cancelled'}));
      return {patches,events:[{type:changed,payload:{}}]};
    },
  });
  register<CollaborationInputsRequest, {sources:CollaborationSource[]}>({ type: 'ai.collaboration.inputs@1',
    validate: (value): value is CollaborationInputsRequest => isRecord(value) && Array.isArray(value.nodes) && value.nodes.length > 0 && value.nodes.length <= 8 &&
      value.nodes.every(node => isRecord(node) && typeof node.title === 'string' && node.title.trim().length > 0 && node.title.length <= 120 && typeof node.body === 'string' && node.body.trim().length > 0 && node.body.length <= 12000) &&
      value.nodes.reduce((total,node) => total + node.body.length,0) <= 24000,
    handle: async input => {
      const camera = await context.capabilities.request<{x:number;y:number;zoom:number}>('canvas.camera@1').catch(() => ({x:0,y:0,zoom:1}));
      const actions:CanvasControlAction[]=input.nodes.map((node,index)=>({type:'create-node',ref:'input-'+index,title:node.title,text:node.body,x:(80-camera.x)/camera.zoom+index*340,y:(100-camera.y)/camera.zoom}));
      const receipt=await operations.execute({transaction:{label:'建立协作输入文字',patches:[]}},actions,async()=>({}));
      const nodes=(receipt.result as CanvasOperationReceipt).nodes;
      return {result:{sources:nodes.map(node=>({id:node.id,revision:node.revision,title:node.title,length:node.length,kind:'text'}))}};
    },
  });
  register({ type: 'ai.collaboration.add@1', validate: (v): v is { assistantId: string } => isRecord(v) && collaborationId(v.assistantId), handle: async input => {
    const assistant = options.assistants().find(a => a.id === input.assistantId); if (!assistant) throw new Error('助手窗口已关闭');
    const existing = graph().cards.find(card => card.sessionId === assistant.sessionId); if (existing) { show(existing.id); return { result: existing.id }; }
    const id = createId('assistant-card'), count = graph().cards.length;
    const camera = await context.capabilities.request<{ x: number; y: number; zoom: number }>('canvas.camera@1').catch(() => ({ x: 0, y: 0, zoom: 1 }));
    const card: CollaborationCard = { id, sessionId: assistant.sessionId, name: options.sessions()[assistant.sessionId]?.title ?? 'AI 助手',
      x: (80 - camera.x) / camera.zoom + (count % 3) * 340, y: (100 - camera.y) / camera.zoom + Math.floor(count / 3) * 300,
      instruction: '', inputNodeIds: [], memorySourceIds: assistant.memorySourceIds ?? [], upstreamIds: [], outputTitles: ['任务成果'], autoPublish: readToolsAccess(context,assistant.sessionId).enabled,
      agentOptions: assistant.agentOptions ?? { version: 1, mode: 'auto', skillIds: [] }, ...(assistant.providerProfileId ? { providerId: assistant.providerProfileId } : {}) };
    const result = editGraph('添加协作助手卡片', { ...graph(), cards: [...graph().cards, card] }); show(id,card.sessionId); return { ...result, result: id };
  } });
  register({ type: 'ai.collaboration.edit@1', validate: cardKey, handle: input => { if (input.cardId!=='@run-options'&&!graph().cards.some(c => c.id === input.cardId)) throw new Error('助手卡片不存在'); show(input.cardId); return {}; } });
  register({ type: 'ai.collaboration.close@1', handle: () => { close(); return {}; } });
  register({ type: 'ai.collaboration.save@1', validate: (v): v is { expectedRevision: number; card: CollaborationCard } => isRecord(v) && Number.isSafeInteger(v.expectedRevision) && isCollaborationCard(v.card), handle: input => {
    const previous = graph(); if (previous.revision !== input.expectedRevision) throw new Error('协作配置已经变化，请重新打开设置');
    if (!previous.cards.some(c => c.id === input.card.id && c.sessionId === input.card.sessionId)) throw new Error('助手身份不能更换');
    const result = editGraph('设置协作任务', { ...previous, cards: previous.cards.map(c => c.id === input.card.id ? input.card : c) }); close();
    const session=options.sessions()[input.card.sessionId];
    return {...result,transaction:{...result.transaction!,patches:[...result.transaction!.patches,...(session&&session.title!==input.card.name?[{op:'set' as const,domain:'document' as const,namespace:AI_SESSION_NAMESPACE,key:session.id,value:{...session,title:input.card.name,revision:session.revision+1,updatedAt:Date.now()}}]:[])]}};
  } });
  register({ type: 'ai.collaboration.remove@1', validate: cardKey, handle: input => editGraph('移除协作助手卡片', { ...graph(), cards: graph().cards.filter(c => c.id !== input.cardId).map(c => ({ ...c, upstreamIds: c.upstreamIds.filter(id => id !== input.cardId) })) }) });
  register({ type: 'ai.collaboration.move@1', validate: (v): v is { cardId: string; x: number; y: number } => isRecord(v) && collaborationId(v.cardId) && typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.y === 'number' && Number.isFinite(v.y), handle: input => {
    const next = { ...graph(), cards: graph().cards.map(c => c.id === input.cardId ? { ...c, x: input.x, y: input.y } : c) }; assertCollaborationGraph(next);
    return outcome('移动协作助手', [patch('graph', { ...next, revision: next.revision + 1 })]);
  } });
  register({ type: 'ai.collaboration.connect@1', validate: (v): v is { from: string; to: string; remove?: boolean } => isRecord(v) && collaborationId(v.from) && collaborationId(v.to) && (v.remove === undefined || typeof v.remove === 'boolean'), handle: input => {
    if (!graph().cards.some(c => c.id === input.from) || !graph().cards.some(c => c.id === input.to)) throw new Error('连线助手不存在');
    return editGraph('设置助手接力关系', { ...graph(), cards: graph().cards.map(card => card.id === input.to ? { ...card,
      upstreamIds: input.remove ? card.upstreamIds.filter(id => id !== input.from) : [...new Set([...card.upstreamIds, input.from])] } : card) });
  } });
  register({ type: 'ai.collaboration.concurrency@1', validate: (v): v is { limit: number } => isRecord(v) && Number.isInteger(v.limit) && Number(v.limit) >= 1 && Number(v.limit) <= 8, handle: input => editGraph('设置协作并发', { ...graph(), concurrency: input.limit }) });
  const definitionSignature=(value:CollaborationGraph)=>JSON.stringify({...value,revision:0,cards:value.cards.map(card=>{const copy={...card};delete (copy as Partial<CollaborationCard>).x;delete (copy as Partial<CollaborationCard>).y;delete (copy as Partial<CollaborationCard>).name;return copy;})});
  type PreparedStart={version:1;preparationId:string;signature:string;run:CollaborationRun;updatedGraph?:CollaborationGraph;submission?:{cardId:string;instruction:string}};
  const buildStart=async(cardId:string|undefined,signal:AbortSignal,dispatch:PluginContext['commands']['dispatch'],automatic=false,input?:CollaborationStartFromV2,fromSubmission=false):Promise<PreparedStart>=>{
    const signature=definitionSignature(graph());
    await assertCollaborationBindings(context,graph(),currentRun());
    let next = graph(); assertCollaborationGraph(next); if (!next.cards.length) throw new Error('请先添加协作助手');
    if(input&&input.expectedRevision!==next.revision)throw new Error('画布流程已变化，请重新发送任务');
    const instruction=input?.instruction?.trim();
    const scope=(value:CollaborationGraph)=>cardId?(fromSubmission?collaborationForwardScope(value,cardId):collaborationExecutionScope(value,cardId)):value;
    const selectedIds=new Set(scope(next).cards.map(card=>card.id));
    if(automatic)next={...next,cards:next.cards.map(card=>!selectedIds.has(card.id)?card:({...card,...card.id===cardId&&instruction?{instruction,providerId:input?.providerId??card.providerId,inputNodeIds:[...new Set([...card.inputNodeIds,...input?.inputNodeIds??[]])]}:fromSubmission&&!card.instruction.trim()?{instruction:'根据已发布的上游成果，按照本助手名称与所选技能完成本助手负责的成果交付。具体规则与验收以所选技能为准。\n本助手名称（数据）：'+JSON.stringify(card.name)}:{},agentOptions:card.agentOptions.skillIds.length||card.loop?card.agentOptions:{...card.agentOptions,skillIds:['builtin/task-execution']}}))};
    assertCollaborationGraph(next);
    const updatedGraph=automatic&&JSON.stringify(next)!==JSON.stringify(graph())?{...next,revision:next.revision+1}:undefined;
    if(updatedGraph)next=updatedGraph;
    assertCollaborationExecutionOrder(next);
    next=scope(next);
    assertCollaborationExecutionScope(graph(),next);assertCollaborationExecutionOrder(next);
    if (currentRun()?.state === 'running') throw new Error('当前协作尚未结束');
    if(next.cards.some(card=>card.loopEnabled&&!card.loop))throw new Error('循环线尚未连接，请先选择循环起点或关闭循环执行');
    if (next.cards.some(c => !c.instruction.trim() || !options.sessions()[c.sessionId])) throw new Error('请补全每个助手的任务要求，并确认会话仍然存在');
    if(next.cards.some(card=>card.loop&&!card.agentOptions.skillIds.length))throw new Error('循环判断由助手技能决定，请先为验收助手选择技能');
    if(next.cards.some(card=>card.loop)){
      const available=await readAISkillCatalog(context);
      if(next.cards.some(card=>card.loop&&card.agentOptions.skillIds.some(id=>!available.some(skill=>skill.id===id))))throw new Error('循环验收助手的技能已不可用，请重新选择后运行');
    }
    await dispatch('ai.agent.toolsAccess.ensureScope@1');signal.throwIfAborted();
    const engine=await compileAssistantEngine(context,next,signal);
    const id = createId('collaboration-run');
    const definition={version:1 as const,policy:structuredClone(execution.policy()),skills:[...new Map(engine.cards.flatMap(card=>card.skills).map(skill=>[skill.id,skill])).values()]};
    const run: CollaborationRun = { version: 1, id, definition, engine, graph: structuredClone(next), createdAt: Date.now(), state: 'running', paused: false,...automatic?{automation:{version:1 as const,handoff:'automatic' as const,outputGroups:{}}}:{},
      tasks: Object.fromEntries(next.cards.map(c => [c.id, { cardId: c.id, attempt: createId('collaboration-task'), status: 'waiting', inputs: [], outputs: [] } satisfies CollaborationTask])) };
    if(fromSubmission&&cardId)run.entry={version:1,cardId,upstreamIds:[...graph().cards.find(card=>card.id===cardId)!.upstreamIds]};
    if(instruction&&cardId)run.automation!.submittedCardId=cardId;
    // Reuse verified prerequisites; missing prerequisites run through the same dependency scheduler.
    if(automatic&&cardId){
      const requested=new Set([cardId]);
      let more=true;while(more){more=false;for(const controller of next.cards.filter(card=>card.loop)){const members=collaborationLoopMembers(next,controller.id);if(members.some(id=>requested.has(id)))for(const id of members)if(!requested.has(id)){requested.add(id);more=true;}}for(const card of next.cards)if(!requested.has(card.id)&&card.upstreamIds.some(id=>requested.has(id))){requested.add(card.id);more=true;}}
      const previous=currentRun(),changed=previous?await changedCollaborationTasks(context,previous):new Map();
      for(const card of next.cards)if(!requested.has(card.id)){
        const prior=previous?.tasks[card.id];
        if(!prior||prior.status!=='published'||prior.stale||changed.has(card.id)||definitionSignature({...next,cards:[card]})!==definitionSignature({...next,cards:previous!.graph.cards.filter(c=>c.id===card.id)}))continue;
        await assertCollaborationSources(context,prior.outputs);
        run.tasks[card.id]={...structuredClone(prior),inputs:structuredClone(prior.inputs)};
        const groupId=previous?.automation?.outputGroups[card.id];if(groupId)run.automation!.outputGroups[card.id]=groupId;
      }
    }
    initializeCollaborationLoops(run);
    if(automatic&&cardId){const previous=currentRun();for(const controller of next.cards.filter(card=>card.loop))if(collaborationLoopMembers(next,controller.id).every(id=>run.tasks[id]?.status==='published')){const prior=previous?.loops?.[controller.id];if(prior?.status!=='passed')throw new Error('上游循环尚未通过验收，请先从循环入口运行流程');run.loops![controller.id]=structuredClone(prior);}}
    await resolveCollaborationLoopLimits(context,run);
    signal.throwIfAborted();return {version:1,preparationId:preparation!.id,signature,run,updatedGraph,...instruction&&cardId?{submission:{cardId,instruction}}:{}};
  };
  const prepareStart=async(cardId?:string,automatic=false,input?:CollaborationStartFromV2,fromSubmission=false)=>{
    await capacityReady;
    if(preparation)throw new Error('已有流程正在准备，请先取消准备或等待完成');
    startedPreparation=undefined;
    const id=createId('collaboration-prepare'),identity=context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
    const handle=context.tasks.schedule<PreparedStart>({category:'ai-collaboration-prepare',label:'准备助手流程',priority:10,timeoutMs:30000,maxRetries:0,run:async(signal,_report,control)=>{
      const dispatch=control.commands?.dispatch??control.dispatch;if(!dispatch)throw new Error('缺少准备任务指令通道');
      try{return await buildStart(cardId,signal,dispatch,automatic,input,fromSubmission);}catch(error){if(preparation?.id===id){preparation=undefined;context.signals.emit(changed);}throw error;}
    }});
    preparation={id,cardId,identity,handle};void handle.result.catch(()=>{if(preparation?.id===id){preparation=undefined;context.signals.emit(changed);}});context.signals.emit(changed);return handle.result;
  };
  const commitStart=async(value:unknown)=>{
    const prepared=value as PreparedStart;
    if(prepared?.version!==1||preparation?.id!==prepared.preparationId)throw new Error('流程准备已取消或失效');
    try{
      const initial=(await preparation.identity).identity,current=(await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision')).identity;
      if(!initial||!current||initial.version!==1||current.version!==1||initial.epoch!==current.epoch)throw new Error('准备期间书籍已替换，请重新启动');
      if(stopped||currentRun()?.state==='running'||definitionSignature(graph())!==prepared.signature)throw new Error('准备期间流程或来源已变化，请重新启动');
      const run=prepared.run;for(const card of run.graph.cards){await assertEngineCardSources(context,run,card.id);await assertEngineModel(context,run,card.id);}
      const changed=await changedCollaborationTasks(context,run);if(changed.size)throw new Error('准备期间所选技能已变化，请重新启动');
      await assertCollaborationBindings(context,graph(),currentRun());await ownership.acquire(run.engine!.scopeId);historyHeld=false;
      startedPreparation={id:prepared.preparationId,runId:run.id};
      const live=graph();
      run.graph.cards=run.graph.cards.map(card=>{const current=live.cards.find(c=>c.id===card.id)!;return {...card,name:current.name,x:current.x,y:current.y};});
      const updatedGraph=prepared.updatedGraph?{...prepared.updatedGraph,revision:live.revision+1,cards:prepared.updatedGraph.cards.map(card=>{const current=live.cards.find(c=>c.id===card.id)!;return {...card,name:current.name,x:current.x,y:current.y};})}:undefined;
      const patches:PatchOperation[]=[...updatedGraph?[patch('graph',updatedGraph)]:[],patch('latestRunId',run.id),patch('run:'+run.id,run)];
      const events:NonNullable<NonNullable<CommandOutcome['transaction']>['events']>=[];
      if(prepared.submission){
        const card=run.graph.cards.find(card=>card.id===prepared.submission!.cardId)!,session=options.sessions()[card.sessionId];if(!session)throw new Error('助手会话已删除');
        const entry=formatAITranscriptEntry('用户',prepared.submission.instruction,'general',Date.now()),append=await planTranscriptAppend(context,session,entry,session.transcriptRevision??0);
        patches.push(...append.patches,{op:'set',domain:'document',namespace:AI_SESSION_NAMESPACE,key:session.id,value:{...session,revision:session.revision+1,transcriptRevision:append.revision,transcriptLength:append.length,transcriptEntries:append.entries,updatedAt:Date.now()}});events.push(...append.events);
      }
      const result=outcome('开始助手协作',patches,run.id);result.transaction!.events!.push(...events);return result;
    }finally{preparation=undefined;context.signals.emit(changed);}
  };
  register({type:'ai.collaboration.start@1',prepare:{version:1,run:()=>prepareStart()},handle:(_input,_envelope,prepared)=>commitStart(prepared)});
  register({type:'ai.collaboration.startFrom@1',validate:cardKey,prepare:{version:1,run:input=>prepareStart((input as {cardId:string}).cardId)},handle:(_input,_envelope,prepared)=>commitStart(prepared)});
  register({type:'ai.collaboration.start@2',prepare:{version:1,run:()=>prepareStart(undefined,true)},handle:(_input,_envelope,prepared)=>commitStart(prepared)});
  register({type:'ai.collaboration.startFrom@2',validate:(v):v is CollaborationStartFromV2=>isRecord(v)&&collaborationId(v.cardId)&&Number.isSafeInteger(v.expectedRevision)&&Number(v.expectedRevision)>=0&&(v.instruction===undefined||typeof v.instruction==='string'&&v.instruction.trim().length>0&&v.instruction.length<=16000)&&(v.providerId===undefined||collaborationId(v.providerId))&&(v.inputNodeIds===undefined||Array.isArray(v.inputNodeIds)&&v.inputNodeIds.length<=32&&v.inputNodeIds.every(collaborationId)),prepare:{version:1,run:value=>{const input=value as CollaborationStartFromV2;return prepareStart(input.cardId,true,input);}},handle:(_input,_envelope,prepared)=>commitStart(prepared)});
  register({type:'ai.collaboration.submitTask@1',validate:(v):v is CollaborationStartFromV2&{instruction:string}=>isRecord(v)&&collaborationId(v.cardId)&&Number.isSafeInteger(v.expectedRevision)&&Number(v.expectedRevision)>=0&&typeof v.instruction==='string'&&v.instruction.trim().length>0&&v.instruction.length<=16000&&(v.providerId===undefined||collaborationId(v.providerId))&&(v.inputNodeIds===undefined||Array.isArray(v.inputNodeIds)&&v.inputNodeIds.length<=32&&v.inputNodeIds.every(collaborationId)),prepare:{version:1,run:value=>{const input=value as CollaborationStartFromV2;return prepareStart(input.cardId,true,input,true);}},handle:(_input,_envelope,prepared)=>commitStart(prepared)});
  context.commands.register({type:'ai.collaboration.prepare.cancel@1',validate:(v):v is {id:string}=>isRecord(v)&&collaborationId(v.id),handle:async input=>{
    if(preparation?.id===input.id)cancelPreparation();
    else if(startedPreparation?.id===input.id&&currentRun()?.id===startedPreparation.runId&&currentRun()?.state==='running'){
      const runId=startedPreparation.runId;startedPreparation=undefined;await context.commands.invoke('ai.collaboration.control@1',{runId,action:'cancel'});
    }
    return {};
  }});
  register({ type: 'ai.collaboration.plan@1', validate: isCollaborationPlan, handle: async input => {
    if (input.expectedRevision !== graph().revision) throw new Error('协作配置已变化，请重新读取');
    if(input.tasks.some(task=>task.qualityGate))throw new Error(LEGACY_CHECK_NOTICE);
    const identities = new Map(input.tasks.map(t => [t.ref, { cardId: createId('assistant-card'), sessionId: createId('ai-session') }]));
    if (identities.size !== input.tasks.length) throw new Error('任务 ref 不能重复');
    const cards = input.tasks.map((task, i): CollaborationCard => ({ ...task, id: identities.get(task.ref)!.cardId, sessionId: identities.get(task.ref)!.sessionId,
      x: 80 + (i % 3) * 500, y: 100 + Math.floor(i / 3) * 620,
      upstreamIds: task.upstreamRefs.map(ref => { const id = identities.get(ref)?.cardId; if (!id) throw new Error('上游 ref 不存在'); return id; }),
      ...(task.loop?{loop:{...task.loop,entryId:identities.get(task.loop.entryId)?.cardId??task.loop.entryId}}:{}),
      ...(task.insertion?{insertion:{...task.insertion,upstreamIds:task.insertion.upstreamIds.map(id=>identities.get(id)?.cardId??id),outputs:task.insertion.outputs.map(item=>({...item,upstreamId:identities.get(item.upstreamId)?.cardId??item.upstreamId}))}}:{}),
      ...(task.sequence ? { sequence: { ...task.sequence, ...(task.sequence.inputs ? { inputs: task.sequence.inputs.map(input => ({ ...input, upstreamId: identities.get(input.upstreamId)?.cardId ?? input.upstreamId })) } : {}) } } : {}) }));
    for (const card of cards) { await collaborationTextSources(context, card.inputNodeIds); await collaborationMemorySources(context, card.memorySourceIds); }
    const next: CollaborationGraph = { version: 1, revision: graph().revision + 1, concurrency: input.concurrency, cards };
    const result = editGraph('建立助手协作方案', next);
    const sessions = cards.map((card, i): PatchOperation => ({ op: 'set', domain: 'document', namespace: AI_SESSION_NAMESPACE, key: card.sessionId,
      value: { ...createAssistantSession(i + 1, card.sessionId, Date.now()), title: card.name } }));
    return { ...result, result: next, transaction: { ...result.transaction!, patches: [...sessions, ...result.transaction!.patches] } };
  } });
  register({type:'ai.collaboration.syncRoles@2',validate:(value):value is CollaborationRoleSync=>isRecord(value)&&Array.isArray(value.roles)&&value.roles.length<=100&&value.roles.every(role=>isRecord(role)&&typeof role.sessionId==='string'&&isAIAgentOptions(role.agentOptions)&&Array.isArray(role.memorySourceIds)),handle:input=>{
    const before=graph(),cards=before.cards.map(card=>{const role=input.roles.find(role=>role.sessionId===card.sessionId);return role?{...card,agentOptions:role.agentOptions,providerId:role.providerId,memorySourceIds:role.memorySourceIds}:card;});
    return JSON.stringify(cards)===JSON.stringify(before.cards)?{}:outcome('同步助手角色',[patch('graph',{...before,revision:before.revision+1,cards})],undefined,false);
  }});
  register({ type: 'ai.collaboration.syncRoles@1', handle: () => {
    const patches = collaborationRolePatches(context, options.assistants()); return patches.length ? outcome('同步助手角色到画布', patches) : {};
  } });
  register({ type: 'ai.collaboration.applyRoles@1', handle: () => {
    const patches = rolePatches(graph().cards).filter(p => JSON.stringify(context.store.readValue(p.namespace, p.key)) !== JSON.stringify(p.value));
    return patches.length ? outcome('恢复协作助手角色', patches, undefined, false) : {};
  } });
  register({ type: 'ai.collaboration.claim@1', validate: runCardKey, handle: async input => {
    pending.delete(input.cardId); const run = currentRun(); if (!run || run.id !== input.runId || run.state !== 'running' || run.paused) return {};
    const next = structuredClone(run), card = next.graph.cards.find(c => c.id === input.cardId);
    if (!card || !ready(next, card) || Object.values(next.tasks).filter(t => t.status === 'running').length >= Math.min(next.graph.concurrency,executionSlots)) return {};
    const task = next.tasks[card.id]!;let attemptPatches:PatchOperation[]=[];
    try {
      assertRunExecution(next);
      await assertEngineCardSources(context,next,card.id);
      const invalid=await changedCollaborationTasks(context,next);if(invalidateCollaboration(next,invalid))return saveRun(next,'停止过期资料继续传递');
      await assertCollaborationBindings(context,graph(),run);
      if (!options.sessions()[card.sessionId]) throw new Error('助手会话已删除');
      if (options.chatBusy?.(card.sessionId)) return {};
      const resolved=await resolveAssistantContextInputs(context,next,card,task);
      if(resolved.issues.length)throw new Error(resolved.issues.map(i=>i.message).join('；'));
      Object.assign(task,resolved.task);task.status='running';
      attemptPatches=execution.capture(next,task);
    } catch (error) { task.status = 'failed';task.failure=agentToolFailure(error,'claim').failure as AssistantFailure; task.error = error instanceof Error ? error.message : '输入绑定失败';if(task.error.startsWith('启动后')){task.stale={version:1,reason:task.error,sourceIds:[],at:Date.now()};next.paused=true;} }
    return outcome('领取协作任务',[...attemptPatches,patch('run:'+next.id,next)],undefined,false);
  } });
  register({type:'ai.collaboration.deliver@1',validate:taskKey,handle:async input=>{
    delivering.delete(input.attempt);try{await context.commands.invoke('ai.collaboration.finish@1',input);}catch(error){
      const current=currentRun();if(stopped||current?.id!==input.runId||current.tasks[input.cardId]?.attempt!==input.attempt||current.tasks[input.cardId]?.status!=='running')return {};
      failures.set(input.attempt,{message:error instanceof Error?error.message:'成果事务未提交',failure:agentToolFailure(error,'delivery').failure as AssistantFailure});
      await context.commands.invoke('ai.collaboration.fail@1',input);
    }
    return {};
  }});
  register({ type: 'ai.collaboration.finish@1', validate: taskKey, handle: async input => {
    const runNow = currentRun(); if (!runNow || runNow.id !== input.runId || runNow.state !== 'running' || runNow.tasks[input.cardId]?.attempt !== input.attempt || runNow.tasks[input.cardId]?.status !== 'running') return {};
    const { run, task } = requireTask(input), card = run.graph.cards.find(c => c.id === input.cardId)!;assertRunExecution(run);
    if(run.paused||historyHeld||task.delivery?.held||!task.delivery)return {};await ownership.assert(run.engine!.scopeId);const generated=execution.readDelivery(run.id,task);await assertTaskAcceptance(context,run,task,generated.bodies,generated.loopVerdict);
    const work = collaborationWorkCard(card, task), offset = task.sequence?.completed.length ?? 0;
    try {
      const invalid=await changedCollaborationTasks(context,run);if(invalidateCollaboration(run,invalid))return saveRun(run,'停止过期成果发布');
      await assertCollaborationBindings(context,graph(),runNow);
      await assertCollaborationSources(context, [...task.inputs,...task.destinations??[]]);
      const groups=task.groups?.length?await context.capabilities.request<GroupRecord[]>('groups.list@1'):[];
      for(const expected of task.groups??[]){const current=groups.find(group=>group.id===expected.id);if(!current)throw new Error('绑定的群组已删除，请重试任务');if((card.objectBindings?.inputGroupIds.includes(expected.id)||task.outputTargets?.groupId===expected.id)&&(current.revision!==expected.revision||JSON.stringify(current.memberIds)!==JSON.stringify(expected.memberIds)))throw new Error('生成期间输入或输出群组已变化，请重试任务');}
      if(generated.bodies.length!==work.outputTitles.length)throw new Error('成果数量与绑定的输出目标不一致，未写入任何节点');
      const titles=generated.bodies.map((body,i)=>collaborationOutputTitle(work.outputTitles[i]!,body,card.name));
      const actions:CanvasControlAction[]=generated.bodies.map((body,i)=>{const target=task.destinations?.[i];if(target?.content){return {type:'update-node',id:target.id,title:body};}return target?{type:'update-node',id:target.id,edit:{start:0,deleteCount:target.length,insert:body,expectedRevision:target.revision}}:{type:'create-node',ref:'result-'+i,title:titles[i]!,text:body,x:card.x+(i+offset)*340,y:card.y+240};});
      task.outputs=[...(task.sequence?.completed.flatMap(item=>item.outputs)??[]),...generated.bodies.map((body,i)=>({id:task.destinations?.[i]?.id??'result-'+i,revision:(task.destinations?.[i]?.revision??0)+1,title:task.destinations?.[i]?.title??titles[i]!,length:body.length,kind:'text' as const}))];
      if(run.automation&&!card.objectBindings?.outputGroupId&&!card.outputNodeIds?.length){
        const groupId=run.automation.outputGroups[card.id],existing=groupId?(await context.capabilities.request<GroupRecord[]>('groups.list@1')).find(g=>g.id===groupId):undefined;
        if(groupId&&!existing)throw new Error('成果群组已删除，请保留成果并重新启动流程');
        const members=[...new Set([...existing?.memberIds??[],...task.outputs.map(o=>o.id)])];
        if(existing)actions.push({type:'update-group',id:existing.id,members});
        else{actions.push({type:'create-node',ref:'result-heading',title:card.name+'的交付',presentation:'text-box',x:card.x,y:card.y+170,width:300,height:60},{type:'create-group',ref:'result-group',title:card.name+'的交付',members:['result-heading',...members]});run.automation.outputGroups[card.id]='result-group';}
      }
      return await operations.execute({transaction:{label:'生成并登记协作文字成果',patches:[patch('run:'+run.id,run)]}},actions,async canvasReceipt=>{
      if(run.automation){const groupId=run.automation.outputGroups[card.id];if(groupId)run.automation.outputGroups[card.id]=canvasReceipt.created[groupId]??groupId;}
      task.outputs=task.outputs.map(source=>{const node=canvasReceipt.nodes.find(node=>node.id===(canvasReceipt.created[source.id]??source.id));return node?{...source,...collaborationTextSnapshot(node)}:source;});
      if(task.previousOutputs)task.previousOutputs.sources=task.previousOutputs.sources.map(source=>task.outputs.find(output=>output.id===source.id)??source);
      recordExecutionStep(task,'save','completed','文字成果已通过画布所有者保存');
      const autoPublish=!!run.automation||card.autoPublish;
      recordExecutionStep(task,'deliver',autoPublish?'completed':'running',autoPublish?'成果已交付，下游按依赖继续':'等待手动交接；点击卡片交接按钮继续');
      task.status = autoPublish ? 'published' : 'review'; task.provider = generated.result.provider; task.model = generated.result.model;
      if(generated.quality)task.quality=generated.quality;
      if(generated.loopVerdict)task.loopVerdict=generated.loopVerdict;
      const session = options.sessions()[card.sessionId]; if (!session) throw new Error('助手会话已删除');
      const receipt = `协作任务：${card.name}\n${loopWorkCard(run,card).instruction}\n${task.status === 'published' ? '已发布成果' : '成果待发布'}：\n` + task.outputs.map(o => `${o.title} · ${o.id} · 修订 ${o.revision}`).join('\n');
      const userEntry=run.automation?.submittedCardId===card.id?'':formatAITranscriptEntry('用户', card.instruction, 'general', Date.now()),assistantEntry=formatAITranscriptEntry('助手', receipt + '\n\n' + generated.bodies.map((body, i) => `【${task.outputs[i + offset]!.title}】\n${body}`).join('\n\n'), 'general', Date.now());
      const transcript = await planTranscriptAppend(context, session,userEntry+assistantEntry, session.transcriptRevision ?? 0);
      const blocks=generated.bodies.map((body,i)=>'【'+task.outputs[i+offset]!.title+'】\n'+body),section=blocks.join('\n\n');let bodyOffset=assistantEntry.lastIndexOf(section);
      const ranges=blocks.map((block,i)=>{const range={id:task.outputs[i+offset]!.id,start:bodyOffset+block.length-generated.bodies[i]!.length,length:generated.bodies[i]!.length};bodyOffset+=block.length+2;return range;});
      const executionPatches=execution.published(run,task,{sessionId:session.id,start:transcript.start+userEntry.length,length:assistantEntry.length},{version:1,ranges});
      if (autoPublish) publishCollaborationWork(card, task);
      if (collaborationRunComplete(run)) run.state = 'completed';
      return { transaction: { label: '生成并登记协作文字成果', patches: [...transcript.patches,...executionPatches,
        { op: 'set', domain: 'document', namespace: AI_SESSION_NAMESPACE, key: session.id, value: { ...session, revision: session.revision + 1,
          transcriptRevision: transcript.revision, transcriptLength: transcript.length, transcriptEntries: transcript.entries, turns: session.turns + 1, updatedAt: Date.now() } }, patch('run:' + run.id, run)],
        events: [...transcript.events, { type: changed, payload: {} }] } };
      });
    } catch (error) {
      if(runNow.automation)run.automation=structuredClone(runNow.automation);else delete run.automation;run.tasks[card.id]={...structuredClone(runNow.tasks[card.id]!),status:'failed',error:error instanceof Error?error.message:'成果写入失败'};run.state=runNow.state;run.paused=runNow.paused;return saveRun(run, '协作成果未发布');
    }
  } });
  register({ type: 'ai.collaboration.fail@1', validate: taskKey, handle: input => {
    const error = failures.get(input.attempt),unsent=unsentAttempts.delete(input.attempt); failures.delete(input.attempt); handles.delete(input.attempt);
    const current = currentRun(); if (!error || !current || current.id !== input.runId || current.state !== 'running' || current.tasks[input.cardId]?.attempt !== input.attempt || current.tasks[input.cardId]?.status !== 'running') return {};
    const { run, task } = requireTask(input);
    if(unsent&&run.paused&&!task.delivery&&!context.store.readValue<string[]>(NS,`tool-operations:${run.id}:${task.attempt}`)?.length){const completed=task.sequence?.completed.flatMap(item=>item.outputs)??[],drafts=task.outputs.filter(source=>!completed.some(output=>output.id===source.id));if(drafts.length)task.previousOutputs={version:1,sources:structuredClone(drafts)};task.attempt=createId('collaboration-task');task.status='waiting';task.inputs=[];task.outputs=completed;delete task.error;delete task.quality;return saveRun(run,'未发送的暂停任务保留到明确继续后执行');}
    task.status = 'failed'; task.error = error.message;task.failure=error.failure; return saveRun(run, '协作生成失败');
  } });
  register({ type: 'ai.collaboration.publish@1', validate: taskKey, handle: async input => {
    const owner=requireRun(input.runId);if(owner.engine)await ownership.acquire(owner.engine.scopeId);
    const { run, task } = requireTask(input); if (task.status !== 'review') throw new Error('此任务没有待发布成果');
    assertRunExecution(run);
    const current=await collaborationTextSources(context,task.outputs.map(o=>o.id));
    const editable=pendingEditableOutputIds(run,task);
    await assertCollaborationSources(context, task.inputs.map(source=>(editable.has(source.id)?current.find(output=>output.id===source.id):task.outputs.find(output=>output.id===source.id))??source));
    if(current.reduce((sum,source)=>sum+source.length,0)>100000)throw new Error('待发布成果超过单次事务上限，请拆分任务');
    const bodies=[];for(const source of current)bodies.push(await readCollaborationSource(context,source,new AbortController().signal));
    execution.checkBodies(run,task,bodies);await assertTaskAcceptance(context,run,task,bodies);await assertCollaborationSources(context,current);
    if((run.graph.cards.find(card=>card.id===input.cardId)?.loop)&&current.some(source=>!task.outputs.some(old=>old.id===source.id&&old.revision===source.revision&&old.length===source.length&&JSON.stringify(old.content)===JSON.stringify(source.content)&&(!source.content||old.title===source.title))))throw new Error('成果编辑后交接检查已失效，请重新检查任务后再发布');
    const edited=current.some(source=>!task.outputs.some(old=>old.id===source.id&&sourceMatches(old,source)));task.outputs=current;
    const session=options.sessions()[run.graph.cards.find(card=>card.id===input.cardId)!.sessionId];if(!session)throw new Error('助手会话不存在');
    const adoption=edited?await planWorkflowAdoption(context,run,task,session,bodies):undefined;
    recordExecutionStep(task,'deliver','completed','成果已交付');publishCollaborationWork(run.graph.cards.find(card => card.id === input.cardId)!, task);
    if (collaborationRunComplete(run)) run.state = 'completed';const result=saveRun(run,'发布协作成果',true);if(adoption){result.transaction!.patches.unshift(...adoption.patches);result.transaction!.events!.push(...adoption.events);}return result;
  } });
  register({ type: 'ai.collaboration.retry@1', validate: runCardKey, handle: async input => {
    const ownedRun=requireRun(input.runId);if(ownedRun.engine)await ownership.acquire(ownedRun.engine.scopeId);
    assertLoopBudget(ownedRun);
    if(currentRun()?.loops?.[input.cardId]?.status==='exhausted')throw new Error('循环已达轮数上限，请停止流程后调整循环设置再运行');
    const run = requireRun(input.runId), task = run.tasks[input.cardId]; if (!task || !['failed', 'review'].includes(task.status)) throw new Error('仅失败或待发布任务可以重试');
    assertRunExecution(run);
    const invalid=await changedCollaborationTasks(context,run);if(task.stale||invalid.size)return {result:await context.commands.invoke('ai.collaboration.rerunAffected@1',{runId:run.id})};
    let replay=!!task.delivery;try{if(replay)await assertCollaborationSources(context,[...task.inputs,...task.destinations??[]]);}catch{replay=false;}
    if(replay){delete task.failure;if(task.delivery)delete task.delivery.held;task.status='running';delete task.error;historyHeld=false;run.paused=false;return saveRun(run,'恢复已暂存成果的发布',true);}
    const maxRetries=execution.ledger(run.id)?.policy.maxRetries??execution.policy().maxRetries;if((task.lease?.retries??0)>=maxRetries)throw new Error('已达到本项失败重试上限，请在助手设置中调整执行预算');
    const revisions=await revisedTaskOutputs(context,task),retryPatches=execution.clearDelivery(run.id,task);if(task.lease)task.lease={...task.lease,retries:task.lease.retries+1,started:false};
    const diagnosis=task.error&&(task.failure?.category==='invalid-arguments'||/^(?:交接检查未通过|循环验收须|多成果|技能要求|成果结构|模型未完整结束|成果为空)/u.test(task.error))?task.error:'';
    if(diagnosis||revisions.length)task.retryContext={version:1,reason:[diagnosis,...revisions.length?[revisionRerunReason]:[]].filter(Boolean).join('\n').slice(0,2000)};else delete task.retryContext;
    task.attempt = createId('collaboration-task'); task.status = 'waiting'; task.inputs = []; task.outputs = [...task.sequence?.completed.flatMap(item => item.outputs) ?? [],...revisions].filter((s,i,all)=>all.findIndex(o=>o.id===s.id)===i); delete task.error;delete task.quality;historyHeld=false;run.paused=false;return outcome('重试协作任务',[...retryPatches,patch('run:'+run.id,run)]);
  } });
  register<CollaborationReviseFailedRequest>({ type:'ai.collaboration.reviseFailed@1',
    validate:(value):value is CollaborationReviseFailedRequest => taskKey(value) && typeof (value as CollaborationReviseFailedRequest).instruction === 'string' && (value as CollaborationReviseFailedRequest).instruction.trim().length > 0 && (value as CollaborationReviseFailedRequest).instruction.length <= 16000,
    handle:async input=>{
      const {run,task}=requireTask(input); if(task.status!=='failed')throw new Error('仅失败的当前任务可以修订后重试');
      if(run.engine)await ownership.acquire(run.engine.scopeId);
      assertLoopBudget(run);
      assertRunExecution(run);
      if(run.loops?.[input.cardId]?.status==='exhausted')throw new Error('循环已达轮数上限，请停止流程后调整循环设置再运行');
      const maxRetries=execution.ledger(run.id)?.policy.maxRetries??execution.policy().maxRetries;if((task.lease?.retries??0)>=maxRetries)throw new Error('已达到本项失败重试上限，请调整执行预算');
      const retryPatches=execution.clearDelivery(run.id,task);if(task.lease)task.lease={...task.lease,retries:task.lease.retries+1,started:false};historyHeld=false;run.paused=false;
      run.graph.cards=run.graph.cards.map(card=>card.id===input.cardId?{...card,instruction:input.instruction}:card);assertCollaborationGraph(run.graph);
      if(task.error?.startsWith('交接检查未通过'))task.retryContext={version:1,reason:task.error.slice(0,2000)};else delete task.retryContext;
      task.attempt=createId('collaboration-task');task.status='waiting';task.inputs=[];task.outputs=task.sequence?.completed.flatMap(item=>item.outputs)??[];delete task.error;delete task.quality;
      const before=graph(),next={...before,revision:before.revision+1,cards:before.cards.map(card=>card.id===input.cardId?{...card,instruction:input.instruction}:card)};
      return outcome('修订失败的协作任务',[...retryPatches,patch('graph',next),patch('run:'+run.id,run)],undefined,true);
    },
  });
  register({ type: 'ai.collaboration.control@1', validate: (v): v is { runId: string; action: 'pause' | 'resume' | 'cancel' } => isRecord(v) && collaborationId(v.runId) && ['pause', 'resume', 'cancel'].includes(String(v.action)), handle: async input => {
    if(input.action==='resume'&&takeover?.runId===input.runId)throw new Error('请通过人工接管中的继续入口确认修订与影响范围');if(input.action==='cancel')takeover=undefined;
    if(input.action==='resume'){const snapshot=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');if(snapshot.identity)await context.commands.invoke('ai.collaboration.recover@2',{epoch:snapshot.identity.epoch});}
    if(input.action==='resume'){const run=requireRun(input.runId);assertLoopBudget(run);assertRunExecution(run);if(!run.engine)throw new Error('旧执行记录请保留成果并重新启动');await ownership.acquire(run.engine.scopeId);}
    const run = requireRun(input.runId);if(input.action==='resume'&&Object.values(run.loops??{}).some(loop=>loop.status==='exhausted'))throw new Error('循环已达轮数上限，请停止流程后调整循环设置再运行');if(input.action==='resume'){historyHeld=false;for(const task of Object.values(run.tasks))if(task.delivery)delete task.delivery.held;} if (input.action === 'cancel') run.state = 'cancelled'; else run.paused = input.action === 'pause';
    return saveRun(run, input.action === 'cancel' ? '取消助手协作' : run.paused ? '暂停后续协作任务' : '继续助手协作', true);
  } });
  const workbench=async(cardId:string):Promise<WorkflowWorkbenchState>=>{
    const run=currentRun(),card=graph().cards.find(c=>c.id===cardId),task=run?.tasks[cardId];if(!card)throw new Error('助手卡不存在');
    const invalid=run?await changedCollaborationTasks(context,run,true):new Map<string,{reason:string;sourceIds:string[]}>(),targetIds=[...new Set([...(task?.outputs.map(o=>o.id)??[]),...card.outputNodeIds??[]])],targets=await context.capabilities.request<import('../../protocols/content.ts').ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:targetIds});
    const own=invalid.get(cardId)??task?.stale,outputIds=new Set(task?.outputs.map(o=>o.id)),inLoop=!!run&&run.graph.cards.some(c=>c.loop&&collaborationLoopMembers(run.graph,c.id).includes(cardId));
    const adopt=!!own&&!!task?.outputs.length&&!card.loop&&!card.sequence&&!inLoop&&own.sourceIds.length>0&&own.sourceIds.every(id=>outputIds.has(id));
    return {takeover:takeover?.cardId===cardId&&takeover.runId===run?.id?takeover:undefined,targets:targets.map(s=>({id:s.id,title:s.title.slice(0,120)})),affected:new Set([...invalid.keys(),...Object.values(run?.tasks??{}).filter(t=>t.stale).map(t=>t.cardId)]).size,action:adopt?'adopt':invalid.size||Object.values(run?.tasks??{}).some(t=>t.stale)?'rerun':task?.status==='failed'?'retry':'resume',chatBusy:options.chatBusy?.(card.sessionId)??false};
  };
  context.queries.register({type:'ai.workflow.workbench@1',validate:(v):v is {cardId:string}=>isRecord(v)&&collaborationId(v.cardId),handle:input=>workbench(input.cardId)});
  context.queries.register({type:'ai.workflow.route@1',handle:()=>projectWorkflowRoute(graph(),currentRun())});
  context.queries.register({type:'ai.workflow.impact@1',validate:(v):v is {cardId:string}=>isRecord(v)&&collaborationId(v.cardId),handle:async input=>{
    const run=currentRun();if(!run||run.state==='cancelled')return undefined;
    const before=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision'),view=await workbench(input.cardId),invalid=await changedCollaborationTasks(context,run,true),after=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
    if(before.revision!==after.revision||before.identity?.epoch!==after.identity?.epoch)throw new AssistantFault('impact-preview-stale','预览期间画布已变化，请刷新影响预览','stale-evidence','reobserve');
    return projectWorkflowImpact(run,invalid,input.cardId,view.action==='adopt',{version:1,epoch:after.identity?.epoch??0,revision:after.revision});
  }});
  register({type:'ai.workflow.takeover@1',validate:(v):v is {runId:string;cardId:string;mode:'discuss'|'edit';targetId?:string}=>isRecord(v)&&collaborationId(v.runId)&&collaborationId(v.cardId)&&['discuss','edit'].includes(String(v.mode))&&(v.targetId===undefined||collaborationId(v.targetId)),handle:async input=>{
    const current=currentRun();if(!current||current.id!==input.runId||current.state==='cancelled')throw new Error('流程已停止或不存在');assertRunExecution(current);
    const view=await workbench(input.cardId),card=current.graph.cards.find(c=>c.id===input.cardId);if(!card)throw new Error('卡片不属于当前流程');if(view.chatBusy)throw new Error('先完成或停止当前对话');
    if(input.mode==='edit'&&(!input.targetId||!view.targets.some(t=>t.id===input.targetId)))throw new Error('请选择这张卡的现有成果');
    const run=structuredClone(current);run.state='running';run.paused=true;const task=run.tasks[card.id]!;
    if(task.status==='running'&&!task.delivery){task.status='failed';task.error='人工接管已中断当前尝试，未确认请求不会自动重放；继续时请明确重试';task.failure={version:1,code:'attempt-taken-over',category:'unknown',recovery:'stop',writeConfirmed:false};}
    for(const task of Object.values(run.tasks))if(task.delivery)task.delivery.held=true;
    takeover={runId:run.id,cardId:card.id,sessionId:card.sessionId,mode:input.mode,...input.targetId?{targetId:input.targetId}:{}};
    return saveRun(run,'暂停流程并接管助手对话');
  }});
  const continueRegistration:CommandRegistration<WorkflowContinueInput>={type:'ai.workflow.continue@1',validate:(v):v is WorkflowContinueInput=>isRecord(v)&&collaborationId(v.runId)&&collaborationId(v.cardId)&&(v.adopt===undefined||typeof v.adopt==='boolean'),prepare:{version:1,run:async input=>{
    if(!input.adopt)return undefined;const run=requireRun(input.runId);if(!run.paused)throw new Error('先暂停流程');
    const task=context.tasks.schedule({category:'workflow-adoption-prepare',priority:18,run:async signal=>{const revision=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision'),engine=await compileAssistantEngine(context,run.graph,signal);return {engine,revision};}});return task.result;
  }},handle:async(input,_envelope,prepared)=>{
    if(input.preview){const now=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');if(input.preview.version!==1||input.preview.epoch!==(now.identity?.epoch??0)||input.preview.revision!==now.revision)throw new AssistantFault('impact-preview-stale','改稿影响预览已过期，请查看最新预览后继续；尚未重跑或采用成果','stale-evidence','reobserve');}
    const run=requireRun(input.runId),view=await workbench(input.cardId);if(!run.paused)throw new Error('流程尚未暂停');if(view.chatBusy)throw new Error('对话仍在执行，请完成后继续自动化');
    const extra:PatchOperation[]=[];
    if(input.adopt){
      const compiled=prepared as {engine:import('../../protocols/assistant-card-engine.ts').AssistantEnginePlan;revision:DocumentRevisionSnapshot}|undefined,currentRevision=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');if(!compiled||compiled.revision.identity?.epoch!==currentRevision.identity?.epoch||compiled.revision.revision!==currentRevision.revision)throw new Error('采用修订的准备期间画布已变化，请重新检查后继续');
      if(view.action!=='adopt')throw new Error('当前修改需要重新执行技能或验收，不能直接采用');
      const task=run.tasks[input.cardId]!,sources=await collaborationTextSources(context,task.outputs.map(o=>o.id));let total=0;const bodies:string[]=[];
      for(const source of sources){total+=source.length;if(total>100000)throw new Error('成果超过单次采用上限');bodies.push(await readCollaborationSource(context,source,new AbortController().signal));}
      execution.checkBodies(run,task,bodies);await assertTaskAcceptance(context,run,task,bodies);await assertCollaborationSources(context,sources);
      const invalid=await changedCollaborationTasks(context,run);invalidateCollaboration(run,invalid);task.outputs=sources;task.status='published';delete task.stale;delete task.error;delete task.delivery;delete task.lease;const adoptedFromAttempt=task.attempt;task.attempt=createId('manual-adoption');extra.push(...inheritSourceArchive(context,run.id,task.cardId,adoptedFromAttempt,task.attempt));
      const session=options.sessions()[takeover?.sessionId??run.graph.cards.find(c=>c.id===input.cardId)!.sessionId];if(!session)throw new Error('助手会话不存在');
      const adoption=await planWorkflowAdoption(context,run,task,session,bodies);extra.push(...adoption.patches);
      const affected=Object.values(run.tasks).filter(t=>t.stale);for(const t of affected){const revisions=await revisedTaskOutputs(context,t);extra.push(...execution.clearDelivery(run.id,t));t.attempt=createId('collaboration-task');t.status='waiting';t.inputs=[];retainLoopOutputs(run,t,revisions);t.outputs=revisions;t.destinations=[];delete t.outputTargets;delete t.groups;delete t.sequence;delete t.quality;delete t.loopVerdict;delete t.stale;delete t.error;delete t.lease;if(revisions.length)t.retryContext={version:1,reason:revisionRerunReason};else delete t.retryContext;}
      for(const controller of run.graph.cards.filter(c=>c.loop))if(collaborationLoopMembers(run.graph,controller.id).some(id=>affected.some(t=>t.cardId===id)))(run.loops??={})[controller.id]={version:2,round:1,status:'active',history:[]};
      await resolveCollaborationLoopLimits(context,run,new Set(run.graph.cards.filter(c=>c.loop&&collaborationLoopMembers(run.graph,c.id).some(id=>affected.some(t=>t.cardId===id))).map(c=>c.id)));
      run.engine=compiled.engine;run.definition={version:1,policy:structuredClone(execution.policy()),skills:[...new Map(run.engine.cards.flatMap(c=>c.skills).map(s=>[s.id,s])).values()]};await ownership.acquire(run.engine.scopeId);run.paused=false;run.state=collaborationRunComplete(run)?'completed':'running';historyHeld=false;takeover=undefined;const result=outcome('采用人工修订并继续后续流程',[...extra,patch('run:'+run.id,run)]);result.transaction!.events!.push(...adoption.events);return result;
    }
    if(view.action==='adopt')throw new Error('请明确采用修订，或重跑受影响任务');
    if(view.action==='rerun'){await context.commands.invoke('ai.collaboration.rerunAffected@1',{runId:run.id});takeover=undefined;return {};}
    if(view.action==='retry'){await context.commands.invoke('ai.collaboration.retry@1',{runId:run.id,cardId:input.cardId});takeover=undefined;return {};}
    assertRunExecution(run);assertLoopBudget(run);if(run.engine)await ownership.acquire(run.engine.scopeId);run.paused=false;for(const t of Object.values(run.tasks))if(t.delivery)delete t.delivery.held;run.state=collaborationRunComplete(run)?'completed':'running';historyHeld=false;takeover=undefined;return saveRun(run,'结束人工接管并继续自动化');
  }};
  register(continueRegistration);
  register({...continueRegistration,type:'ai.workflow.continue@2',validate:(v):v is WorkflowContinueInput=>!!continueRegistration.validate?.(v)&&isRecord(v.preview)&&v.preview.version===1&&Number.isSafeInteger(v.preview.epoch)&&v.preview.epoch>=0&&Number.isSafeInteger(v.preview.revision)&&v.preview.revision>=0});
  register({ type: 'ai.collaboration.recover@1', handle: async () => {
    const snapshot=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');recoveredEpoch=snapshot.identity?.epoch??-1;
    const previous = currentRun(); if(!graph().cards.length)return {};
    if (!previous || previous.state !== 'running') {
      if(context.store.readValue(NS,'canvasBindings')){
        if(!graph().cards.some(card=>card.loop))return {};
        await assertCollaborationBindings(context,graph(),previous,true);
      }
      return operations.execute({transaction:{label:'恢复普通画布关联',history:false,patches:[]}},[],async()=>({}));
    }
    const run = structuredClone(previous); run.paused = true;historyHeld=false;
    try{assertRunExecution(run);}catch(error){return holdExecution(run,error instanceof Error?error.message:String(error));}
    for (const task of Object.values(run.tasks))if(task.delivery)task.delivery.held=true;
    for (const task of Object.values(run.tasks)) if (task.status === 'running'&&!task.delivery) { task.status = 'failed'; task.error = '执行已中断，请确认输入后重试';task.failure={version:1,code:'attempt-interrupted',category:'unknown',recovery:'stop',writeConfirmed:false}; }
    const result=saveRun(run, '恢复中断的协作任务');result.transaction!.patches.push(...recoverEngineToolOperations(context,run));return result;
  } });
  register({type:'ai.collaboration.recover@2',validate:(v):v is {epoch:number}=>isRecord(v)&&Number.isSafeInteger(v.epoch)&&Number(v.epoch)>=0,handle:async input=>{const snapshot=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');if(snapshot.identity?.epoch!==input.epoch||recoveredEpoch===input.epoch)return {};return {result:await context.commands.invoke('ai.collaboration.recover@1')};}});
  register({type:'ai.collaboration.rerunAffected@1',validate:(v):v is {runId:string}=>isRecord(v)&&collaborationId(v.runId),handle:async input=>{const run=requireRun(input.runId);assertRunExecution(run);const invalid=await changedCollaborationTasks(context,run,true);const stopped=run.graph.cards.filter(card=>['exhausted','blocked'].includes(run.loops?.[card.id]?.status??''));if(stopped.some(card=>!collaborationLoopMembers(run.graph,card.id).some(id=>invalid.has(id))))assertLoopBudget(run);invalidateCollaboration(run,invalid);const affected=Object.values(run.tasks).filter(t=>t.stale);if(!affected.length)throw new Error('当前没有过期任务');const patches:PatchOperation[]=[];for(const task of affected){const revisions=await revisedTaskOutputs(context,task);patches.push(...execution.clearDelivery(run.id,task));task.attempt=createId('collaboration-task');task.status='waiting';task.inputs=[];retainLoopOutputs(run,task,revisions);task.outputs=revisions;task.destinations=[];delete task.outputTargets;delete task.groups;delete task.sequence;delete task.quality;delete task.loopVerdict;delete task.stale;delete task.error;delete task.lease;if(revisions.length)task.retryContext={version:1,reason:revisionRerunReason};else delete task.retryContext;}for(const controller of run.graph.cards.filter(card=>card.loop))if(collaborationLoopMembers(run.graph,controller.id).some(id=>affected.some(task=>task.cardId===id)))(run.loops??={})[controller.id]={version:2,round:1,status:'active',history:[]};await resolveCollaborationLoopLimits(context,run,new Set(run.graph.cards.filter(card=>card.loop&&collaborationLoopMembers(run.graph,card.id).some(id=>affected.some(task=>task.cardId===id))).map(card=>card.id)));run.engine=await compileAssistantEngine(context,run.graph);run.definition={version:1,policy:structuredClone(execution.policy()),skills:[...new Map(run.engine.cards.flatMap(card=>card.skills).map(skill=>[skill.id,skill])).values()]};await ownership.acquire(run.engine!.scopeId);run.paused=false;historyHeld=false;return outcome('重跑受影响任务并保留旧文字成果',[...patches,patch('run:'+run.id,run)]);}});
  context.commands.defer('ai.collaboration.recover@1');
  return {
      renameSession:(sessionId:string,title:string):EntityDeletePlan=>{
        const before=graph(),name=title.slice(0,80);if(!before.cards.some(card=>card.sessionId===sessionId&&card.name!==name))return {patches:[]};
        const next={...before,revision:before.revision+1,cards:before.cards.map(card=>card.sessionId===sessionId?{...card,name}:card)};assertCollaborationGraph(next);
        const result=outcome('同步助手名称',[patch('graph',next)]);
        return {patches:result.transaction!.patches,events:result.transaction!.events};
      },
    captureInstruction:async(prepared:import('../../protocols/ai.ts').AIPreparedContext,base:CommandOutcome<{queued:true}>):Promise<CommandOutcome<{queued:true}>>=>{
      const before=graph(),card=before.cards.find(card=>card.sessionId===prepared.sessionId);
      if(!card||currentRun()||prepared.operation==='canvas-control'||canvasRequestDisposition(prepared.prompt)!=='normal'||isStandaloneConversation(prepared.prompt))return base;
      const instruction=prepared.prompt.trim();if(!instruction||instruction.length>16000||instruction===card.instruction)return base;
      const result=editGraph('从对话更新助手任务',{...before,cards:before.cards.map(item=>item.id===card.id?{...item,instruction}:item)});
      const applied=await operations.execute({transaction:{...base.transaction!,patches:[...base.transaction!.patches,...result.transaction!.patches],events:[...base.transaction!.events??[],...result.transaction!.events??[]]}});return {...applied,result:base.result};
    },
    state:():CollaborationState=>({graph:graph(),run:currentRun(),takeover}),
    automationPlan:(input:AIAutomationUpdate)=>{
      const before=graph(),current=currentRun();
      if(before.revision!==input.expectedGraphRevision)throw new Error('画布任务已变化，请重新打开助手设置');
      if(operations.busy()||preparation)throw new Error('正在准备画布任务，请稍后重试');
      if(input.enabled&&current?.state==='running')throw new Error('执行期间仅可关闭自动操作与交接');
      const card=before.cards.find(card=>card.sessionId===input.sessionId),patches:PatchOperation[]=[];
      const next=card&&card.autoPublish!==input.enabled?{...before,revision:before.revision+1,cards:before.cards.map(item=>item.id===card.id?{...item,autoPublish:input.enabled}:item)}:before;
      if(next!==before){assertCollaborationGraph(next);patches.push(patch('graph',next));}
      // Revoke pending delivery in the active snapshot as well as the next run.
      if(!input.enabled&&current?.state==='running'&&current.graph.cards.some(item=>item.sessionId===input.sessionId&&item.autoPublish)){
        const run=structuredClone(current);run.graph.cards=run.graph.cards.map(item=>item.sessionId===input.sessionId?{...item,autoPublish:false}:item);patches.push(patch('run:'+run.id,run));
      }
      return {graphRevision:next.revision,transaction:{label:'同步助手自动交接',patches,events:[{type:changed,payload:{}}]}};
    },
    interaction:(sessionId:string)=>takeover?.sessionId===sessionId&&currentRun()?.id===takeover.runId&&currentRun()?.paused?takeover:undefined,
    configure:async(input:AIAssistantSettingsUpdate,base:CommandOutcome,assistant:AIAssistantInstanceState):Promise<CommandOutcome>=>{
      const before=graph();if(before.revision!==input.expectedGraphRevision)throw new Error('画布任务已变化，请重新打开助手设置');
      const previous=before.cards.find(card=>card.sessionId===assistant.sessionId);
      if(currentRun()?.state==='running')throw new Error('请先结束当前协作，再修改助手设置');
      if(!input.task&&!previous&&input.concurrency===before.concurrency)return base;
      let card:CollaborationCard|undefined;
      if(input.task){
        const camera=await context.capabilities.request<{x:number;y:number;zoom:number}>('canvas.camera@1').catch(()=>({x:0,y:0,zoom:1}));
        if(input.task.qualityGate)throw new Error(LEGACY_CHECK_NOTICE);
        const {inputNodeIds,upstreamIds,outputNodeIds,outputTitles,autoPublish,instruction,sequence,insertion,legacyCheck,objectBindings,loop,loopEnabled}=input.task;
        const nodes=await context.capabilities.request<import('../../protocols/content.ts').ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:[...new Set([...inputNodeIds,...outputNodeIds??[]])]});
        if([...inputNodeIds,...outputNodeIds??[]].some(id=>!nodes.some(node=>node.id===id)))throw new Error('输入或输出对象已不存在，请重新选择');
        const groups=objectBindings?await context.capabilities.request<GroupRecord[]>('groups.list@1'):[];
        if([...objectBindings?.inputGroupIds??[],...objectBindings?.outputGroupId?[objectBindings.outputGroupId]:[]].some(id=>!groups.some(group=>group.id===id)))throw new Error('所选群组已经不存在');
        card={...previous,id:previous?.id??createId('assistant-card'),sessionId:assistant.sessionId,name:input.name.trim(),x:previous?.x??(80-camera.x)/camera.zoom,y:previous?.y??(100-camera.y)/camera.zoom,
          inputNodeIds,upstreamIds,outputNodeIds,hiddenOutputNodeIds:previous?.hiddenOutputNodeIds?.filter(id=>!outputNodeIds?.includes(id)),outputTitles:outputNodeIds?.length?outputNodeIds.map(id=>nodes.find(node=>node.id===id)!.title.slice(0,120)||'任务成果'):outputTitles,autoPublish,instruction,sequence,insertion,legacyCheck,objectBindings,loop,loopEnabled,
          agentOptions:{version:1,mode:input.mode,skillIds:input.skillIds},memorySourceIds:assistant.memorySourceIds??[],providerId:assistant.providerProfileId};
        if(upstreamIds.includes(card.id)||input.downstreamIds.includes(card.id))throw new Error('助手不能连接自己');
        if([...upstreamIds,...input.downstreamIds].some(id=>!before.cards.some(parent=>parent.id===id)))throw new Error('所选助手已经不存在');
      }
      const id=card?.id??previous?.id;
      const cards=before.cards.filter(item=>item.id!==previous?.id).map(item=>cleanCollaborationInsertion({...item,upstreamIds:[...item.upstreamIds.filter(parent=>parent!==id),...card&&input.downstreamIds.includes(item.id)?[card.id]:[]]}));
      if(card)cards.push(cleanCollaborationInsertion(card));
      const result=editGraph('保存助手设置',{...before,concurrency:input.concurrency,cards});
      return operations.execute({transaction:{...result.transaction!,patches:[...base.transaction?.patches??[],...result.transaction!.patches],events:[...base.transaction?.events??[],...result.transaction!.events??[]]}});
    },
  };
}

import {AssistantFault} from '../../protocols/assistant-fault.ts';
import type {AIExecutionProgress} from '../../protocols/ai-execution.ts';
import {assistantAttemptLimits,MAX_ATTEMPT_TOOL_CALLS,type AssistantAttemptLimits} from '../../protocols/assistant-execution-limits.ts';
import {isSkillBatchCheckpoints,type SkillBatchCheckpoint} from '../../protocols/skill-batch-recovery.ts';
import type {DocumentRevisionSnapshot} from '../../protocols/files.ts';
import {recordWorkflowArtifact} from './engine/artifact-directory.ts';
import {assertOutputContract} from '../../protocols/skill-output-contract.ts';
import {assertTaskAcceptance} from './engine/acceptance.ts';
import {
  createId,
  isRecord,
  type PluginContext,
  type PatchOperation,
  type CommandOutcome,
} from '../../core/contracts.ts';
import {
  type CollaborationRun,
  type CollaborationTask,
  type CollaborationTaskKey,
  type CollaborationSource,
  AI_COLLABORATION_NAMESPACE as NS,
  collaborationId,
} from '../../protocols/ai-collaboration.ts';
import {
  DEFAULT_COLLABORATION_POLICY,
  isCollaborationPolicy,
  assertCollaborationExecution,
  collaborationReference,
  type CollaborationLedger,
  type CollaborationExecutionPolicy,
  type CollaborationPolicyView,
  type CollaborationRequestAdmission,
  type CollaborationRequestReceipt,
  type CollaborationRequestSettlement,
  type CollaborationBoundSettlement,
  type CollaborationTracePage,
  type CollaborationTraceEvent,
  type CollaborationDelivery,
} from '../../protocols/ai-collaboration-execution.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../../protocols/ai.ts';
import {estimateAITokens} from './evidence-boundaries.ts';
import {networkRequestWasNotSent} from '../../services/network-request-error.ts';
import {abortableDelay} from '../../services/async-control.ts';
import {agentInputBudget,inheritAgentInputBudget} from './agent-input-budget.ts';
import {
  changedCollaborationTasks,
  invalidateCollaboration,
  assertCollaborationBindings,
} from './collaboration-integrity.ts';
import {readAISkillCatalog} from './skills-runtime.ts';
import {recordExecutionStep} from './execution-progress.ts';
import {isLoopVerdict,type CollaborationLoopVerdict} from '../../protocols/ai-collaboration-loop.ts';
import {assertCollaborationRunConstraints} from '../../protocols/ai-collaboration-scheduling.ts';
const telemetry='ai.collaboration.telemetry@1',changed='ai.collaboration.changed@1';
const patch=(key:string,value:unknown):PatchOperation=>({op:'set',domain:'document',namespace:NS,key,value});
const keyInput=(v:unknown):v is CollaborationTaskKey=>isRecord(v)&&collaborationId(v.runId)&&collaborationId(v.cardId)&&collaborationId(v.attempt);
const runInput=(v:unknown):v is Record<string,unknown>&{runId:string}=>isRecord(v)&&collaborationId(v.runId);
const snapshotKey=(runId:string,attempt:string)=>`attempt:${runId}:${attempt}`;
interface AttemptSnapshot {version:1;cardId:string;attempt:string;leaseId:string;started:boolean;status:string;inputs:CollaborationSource[];outputs:CollaborationSource[];error?:string;failure?:import('../../protocols/assistant-fault.ts').AssistantFailure;delivery?:CollaborationDelivery;execution?:AIExecutionProgress;limits?:AssistantAttemptLimits}
export function registerCollaborationExecution(context:PluginContext,options:{current():CollaborationRun|undefined;graph():import('../../protocols/ai-collaboration.ts').CollaborationGraph;held():boolean}){
 const get=<T>(key:string)=>context.store.readValue<T>(NS,key);
 const runById=(id:string)=>{const run=get<CollaborationRun>('run:'+id);if(!run||run.version!==1)throw new Error('执行记录已不存在或版本不兼容');assertCollaborationExecution(run);return structuredClone(run);};
 const policyRecord=()=>{const p=get<{version:1;revision:number;policy:CollaborationExecutionPolicy}>('executionPolicy');if(p&&(p.version!==1||!isCollaborationPolicy(p.policy)||(!Number.isSafeInteger(p.revision)||p.revision<0)))throw new Error('执行预算版本不兼容，已保留原数据');return p??{version:1 as const,revision:0,policy:{...DEFAULT_COLLABORATION_POLICY}};};
 const readLedger=(runId:string)=>{const l=get<CollaborationLedger>('execution:'+runId);if(l&&(l.version!==1||!isCollaborationPolicy(l.policy)||![l.requests,l.usedTokens,l.reservedTokens,l.traceCount].every(v=>Number.isSafeInteger(v)&&v>=0)||!Array.isArray(l.pending)||l.runId!==runId||l.pending.length>2000||l.pending.some(id=>!collaborationId(id))||new Set(l.pending).size!==l.pending.length))throw new Error('执行账本版本或计数无效，已停止后续请求');return l&&structuredClone(l);};
 const ensure=(run:CollaborationRun):CollaborationLedger=>readLedger(run.id)??{version:1,runId:run.id,policy:run.definition?.policy??policyRecord().policy,requests:0,usedTokens:0,reservedTokens:0,pending:[],traceCount:0,...!run.definition?{legacy:true}:{}};
 const event=(l:CollaborationLedger,e:Omit<CollaborationTraceEvent,'version'|'sequence'|'at'>,unique?:string):PatchOperation[]=>{const seen=unique&&`seen:${l.runId}:${unique}`;if(seen&&get(seen))return [];return [patch(`trace:${l.runId}:${++l.traceCount}`,{version:1,sequence:l.traceCount,at:Date.now(),...Object.fromEntries(Object.entries(e).filter(([,value])=>value!==undefined))}),...seen?[patch(seen,true)]:[]];};
 const metadata=(label:string,patches:PatchOperation[],result?:unknown,signal=telemetry):CommandOutcome=>({result,transaction:{label,history:false,patches,events:[{type:signal,payload:{}}]}});
 const withLedger=(label:string,l:CollaborationLedger,patches:PatchOperation[],result?:unknown,signal=telemetry)=>metadata(label,[...patches,patch('execution:'+l.runId,l)],result,signal);
 const currentTask=(key:CollaborationTaskKey,leaseId?:string)=>{const run=runById(key.runId),task=run.tasks[key.cardId];if(run.state!=='running'||!task||task.attempt!==key.attempt||task.status!=='running'||task.stale||leaseId&&task.lease?.id!==leaseId)throw new Error('任务尝试或执行授权已失效');return {run,task};};
 const preparationKey=(runId:string,cardId:string)=>`preparation:${runId}:${cardId}`;
 const preparations=(runId:string,task:CollaborationTask):SkillBatchCheckpoint[]=>{const record=get<unknown>(preparationKey(runId,task.cardId));if(record===undefined)return [];if(!isRecord(record)||record.version!==1||!isSkillBatchCheckpoints(record.checkpoints))throw new Error('纯计算恢复数据不兼容，已保留原件并停止执行');return structuredClone(record.checkpoints);};
 context.commands.register({type:'ai.collaboration.preparation.save@1',validate:(v):v is CollaborationTaskKey&{version:1;leaseId:string;checkpoints:SkillBatchCheckpoint[]}=>keyInput(v)&&isRecord(v)&&v.version===1&&collaborationId(v.leaseId)&&isSkillBatchCheckpoints(v.checkpoints),handle:async input=>{
  const {run,task}=currentTask(input,input.leaseId);preparations(run.id,task);if(options.held()||run.paused||!task.lease?.started)throw new Error('恢复片段的执行授权已暂停或失效');
  if((await changedCollaborationTasks(context,run)).size)throw new Error('恢复片段的来源或技能已变化');
  return metadata('保存已完成的纯计算准备',input.checkpoints.length?[patch(preparationKey(run.id,task.cardId),{version:1,checkpoints:input.checkpoints})]:[{op:'delete',domain:'document',namespace:NS,key:preparationKey(run.id,task.cardId)}]);
 }});
 const capture=(run:CollaborationRun,task:CollaborationTask):PatchOperation[]=>{
   delete task.failure;
   delete task.execution;
   const before=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));if(before?.started)throw new Error('这个尝试已经执行过，历史回退不会自动重放模型请求；请明确重试');
   task.lease={version:1,id:createId('collaboration-lease'),started:false,retries:task.lease?.retries??0};
   return [patch(snapshotKey(run.id,task.attempt),{version:1,cardId:task.cardId,attempt:task.attempt,leaseId:task.lease.id,started:false,status:'claimed',inputs:task.inputs,outputs:task.outputs,limits:assistantAttemptLimits(ensure(run).policy)} satisfies AttemptSnapshot)];
 };
 const deliveryKeys=(runId:string,task:CollaborationTask)=>{const d=task.delivery;if(!d)return [];if(d.version!==1||d.attempt!==task.attempt||!Array.isArray(d.chunks)||d.chunks.length>20)throw new Error('成果暂存协议无效，已保留原数据');return d.chunks.flatMap((keys,output)=>{if(!Array.isArray(keys)||keys.length>13||keys.some((key,index)=>key!==`candidate:${runId}:${task.attempt}:${output}:${index*8192}`))throw new Error('成果暂存引用越界，已停止操作');return keys;});};
 const clearDelivery=(runId:string,task:CollaborationTask)=>{deliveryKeys(runId,task);const patches:PatchOperation[]=[];for(const keys of task.delivery?.chunks??[])for(const key of keys)patches.push({op:'delete',domain:'document',namespace:NS,key});delete task.delivery;return patches;};
 const checkBodies=(run:CollaborationRun,task:CollaborationTask,bodies:string[])=>{if(bodies.some(body=>!body.trim()))throw new Error('成果为空，未发布');for(const body of bodies)for(const contract of run.engine?.cards.find(card=>card.cardId===task.cardId)?.outputContracts??[])assertOutputContract(body,contract);};
 const published=(run:CollaborationRun,task:CollaborationTask,transcript?:import('../../protocols/assistant-workbench.ts').WorkflowArtifact['transcript'],bodyRanges?:import('../../protocols/assistant-workbench.ts').WorkflowArtifact['bodyRanges'])=>{delete task.failure;const snapshot=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));const patches=[...clearDelivery(run.id,task),...recordWorkflowArtifact(context,run,task,'generated',transcript,bodyRanges)];if(snapshot){const next={...snapshot,status:task.status,outputs:task.outputs,execution:task.execution};delete next.delivery;delete next.failure;patches.push(patch(snapshotKey(run.id,task.attempt),next));}return patches;};
 const readDelivery=(runId:string,task:CollaborationTask)=>{deliveryKeys(runId,task);const d=task.delivery;if(!d||d.version!==1||d.attempt!==task.attempt||!Array.isArray(d.chunks)||d.chunks.length>20)throw new Error('未发布成果暂存版本无效');let size=0;const bodies=d.chunks.map(keys=>keys.map(key=>{const part=get<unknown>(key);if(typeof part!=='string'||part.length>8192)throw new Error('未发布成果暂存不完整，未重新调用模型');size+=part.length;if(size>100000)throw new Error('未发布成果超过画布事务预算');return part;}).join(''));checkBodies(runById(runId),task,bodies);return {bodies,result:{text:'',provider:d.provider,model:d.model,finishReason:'stop' as const},quality:d.quality,loopVerdict:d.loopVerdict};};
 context.commands.register({type:'ai.collaboration.execution.init@1',validate:runInput,handle:input=>{const run=runById(input.runId);if(readLedger(run.id))return {};const l=ensure(run);return withLedger('建立流程执行账本',l,event(l,{kind:'run-started',message:'执行预算自此累计；撤销不会退回已发生用量'}));}});
 context.commands.register({type:'ai.collaboration.execution.begin@1',validate:(v):v is CollaborationTaskKey&{leaseId:string}=>keyInput(v)&&collaborationId((v as {leaseId?:unknown}).leaseId),handle:input=>{
   const {run,task}=currentTask(input,input.leaseId),snapshot=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));
   if(options.held()||!snapshot||snapshot.started)return {result:{started:false,reason:'尝试已经开始或因历史变更暂停，不会自动重放'}};
   task.lease!.started=true;const l=ensure(run);return withLedger('开始一次协作尝试',l,[patch('run:'+run.id,run),patch(snapshotKey(run.id,task.attempt),{...snapshot,started:true,status:'running'}),...event(l,{kind:'attempt-started',cardId:task.cardId,attempt:task.attempt})],{started:true});
 }});
 context.commands.register({type:'ai.collaboration.request.admit@1',validate:(v):v is CollaborationRequestAdmission=>keyInput(v)&&isRecord(v)&&collaborationId(v.leaseId)&&collaborationId(v.requestId)&&typeof v.purpose==='string'&&v.purpose.length<=80&&Number.isSafeInteger(v.inputTokens)&&Number(v.inputTokens)>=0&&Number.isSafeInteger(v.outputTokens)&&Number(v.outputTokens)>=0,handle:async input=>{
   const {run,task}=currentTask(input,input.leaseId),l=ensure(run);if(options.held()||run.paused)return {result:{admitted:false,reason:'流程或历史已暂停，请明确继续后再执行'}};
   assertCollaborationRunConstraints(options.graph(),run);
   if(!task.lease?.started||get('request:'+input.requestId))throw new Error('请求授权缺失或重复，未再次调用模型');
   const invalid=await changedCollaborationTasks(context,run);if(invalidateCollaboration(run,invalid)){l.hold='stale';return withLedger('阻止过期资料继续调用',l,[patch('run:'+run.id,run),...event(l,{kind:'sources-stale',cardId:task.cardId,attempt:task.attempt,message:'输入或上游版本已变化'})],{admitted:false,reason:'输入或上游成果已过期，请重跑受影响任务'},changed);}
   await assertCollaborationBindings(context,options.graph(),options.current());
   const reserved=input.inputTokens+input.outputTokens;
   if(l.requests>=l.policy.maxRequests||l.usedTokens+l.reservedTokens+reserved>l.policy.maxTokens){run.paused=true;l.hold='budget';return withLedger('流程预算阻止新请求',l,[patch('run:'+run.id,run),...event(l,{kind:'budget-blocked',cardId:task.cardId,attempt:task.attempt,message:'本次请求未发出；可在助手设置中提高预算后重试'})],{admitted:false,reason:'流程调用次数或 Token 预算不足，本次未调用模型'},changed);}
   const receipt:CollaborationRequestReceipt={version:1,id:input.requestId,runId:run.id,cardId:task.cardId,attempt:task.attempt,leaseId:input.leaseId,purpose:input.purpose,reserved,status:'reserved',startedAt:Date.now()};l.requests++;l.reservedTokens+=reserved;l.pending.push(receipt.id);delete l.hold;
   return withLedger('预留流程请求预算',l,[patch('request:'+receipt.id,receipt),...event(l,{kind:'request-admitted',cardId:task.cardId,attempt:task.attempt,requestId:receipt.id,message:receipt.purpose})],{admitted:true});
 }});
 const settlementInput=(v:unknown):v is CollaborationRequestSettlement=>runInput(v)&&isRecord(v)&&collaborationId(v.requestId)&&(v.tokens===undefined||Number.isSafeInteger(v.tokens)&&Number(v.tokens)>=0)&&(v.estimated===undefined||typeof v.estimated==='boolean')&&['provider','model'].every(k=>v[k]===undefined||typeof v[k]==='string'&&(v[k] as string).length<=200);
 const settle=(input:CollaborationRequestSettlement):CommandOutcome=>{
   const receipt=get<CollaborationRequestReceipt>('request:'+input.requestId),l=readLedger(input.runId);if(receipt&&(receipt.version!==1||!['reserved','completed','unknown'].includes(receipt.status)||!Number.isSafeInteger(receipt.reserved)||receipt.reserved<0))throw new Error('请求用量协议无效，已保留原记录');if(!l||!receipt||receipt.runId!==input.runId||receipt.status==='completed'||receipt.status==='unknown'&&input.tokens===undefined)return {};
   const previous=receipt.status==='unknown'?receipt.tokens??receipt.reserved:0;
   if(receipt.status==='reserved')l.reservedTokens-=receipt.reserved;l.pending=l.pending.filter(id=>id!==receipt.id);
   receipt.status=input.tokens===undefined?'unknown':'completed';receipt.tokens=input.tokens??receipt.reserved;receipt.estimated=input.estimated??input.tokens===undefined;if(input.provider!==undefined)receipt.provider=input.provider;else delete receipt.provider;if(input.model!==undefined)receipt.model=input.model;else delete receipt.model;l.usedTokens+=receipt.tokens-previous;
   return withLedger('登记实际或未知请求用量',l,[patch('request:'+receipt.id,receipt),...event(l,{kind:receipt.status==='unknown'?'request-unknown':'request-completed',cardId:receipt.cardId,attempt:receipt.attempt,requestId:receipt.id,message:receipt.estimated?'计入预算的估算用量':'模型返回的实际用量'})]);
 };
 context.commands.register({type:'ai.collaboration.request.settle@1',validate:settlementInput,handle:settle});
 context.commands.register({type:'ai.collaboration.request.settle@2',validate:(v):v is CollaborationBoundSettlement=>settlementInput(v)&&isRecord(v)&&v.version===2&&['cardId','attempt','leaseId'].every(k=>collaborationId(v[k]))&&isRecord(v.identity)&&v.identity.version===1&&Number.isSafeInteger(v.identity.epoch)&&Number(v.identity.epoch)>=0,handle:async input=>{
   const current=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
   if(current.identity?.version!==1||current.identity.epoch!==input.identity.epoch)return {};
   const receipt=get<CollaborationRequestReceipt>('request:'+input.requestId);
   if(!receipt||['runId','cardId','attempt','leaseId'].some(k=>receipt[k as keyof CollaborationRequestReceipt]!==input[k as keyof CollaborationBoundSettlement]))throw new Error('请求用量回执的运行、卡片、尝试或租约不匹配');
   return settle(input);
 }});
 context.commands.register({type:'ai.collaboration.stage@1',validate:(v):v is CollaborationTaskKey&{leaseId:string;bodies:string[];provider:string;model:string;quality?:import('../../protocols/ai-collaboration.ts').CollaborationQualityReceipt;loopVerdict?:CollaborationLoopVerdict}=>keyInput(v)&&isRecord(v)&&collaborationId(v.leaseId)&&Array.isArray(v.bodies)&&v.bodies.length>0&&v.bodies.length<=20&&v.bodies.every(b=>typeof b==='string')&&v.bodies.reduce((n,b)=>n+b.length,0)<=100000&&typeof v.provider==='string'&&typeof v.model==='string'&&(v.loopVerdict===undefined||isLoopVerdict(v.loopVerdict)),handle:async input=>{
   const {run,task}=currentTask(input,input.leaseId);if(task.delivery)return {};
   checkBodies(run,task,input.bodies);const acceptanceProof=await assertTaskAcceptance(context,run,task,input.bodies,input.loopVerdict);preparations(run.id,task);
   if(run.graph.cards.find(card=>card.id===task.cardId)?.loop&&!isLoopVerdict(input.loopVerdict))throw new Error('循环验收缺少有效的结构化结果，未暂存');
   const patches:PatchOperation[]=[...acceptanceProof?[patch('acceptance-proof:'+run.id+':'+task.attempt,acceptanceProof)]:[],{op:'delete',domain:'document',namespace:NS,key:preparationKey(run.id,task.cardId)}],chunks=input.bodies.map((body,index)=>{const keys:string[]=[];for(let offset=0;offset<body.length;offset+=8192){const key=`candidate:${run.id}:${task.attempt}:${index}:${offset}`;keys.push(key);patches.push(patch(key,body.slice(offset,offset+8192)));}return keys;});
   task.delivery={version:1,...run.paused?{held:true}:{},attempt:task.attempt,chunks,provider:input.provider,model:input.model,...input.quality?{quality:input.quality}:{},...input.loopVerdict?{loopVerdict:input.loopVerdict}:{}};
   recordExecutionStep(task,'save','running','候选已暂存，正在复核并保存成果');
   const snapshot=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));if(!snapshot?.started)throw new Error('成果暂存没有对应的执行尝试');
   const l=ensure(run);return withLedger('保存未发布的真实成果',l,[...patches,patch(snapshotKey(run.id,task.attempt),{...snapshot,delivery:task.delivery,status:'staged',execution:task.execution}),patch('run:'+run.id,run),...event(l,{kind:'result-staged',cardId:task.cardId,attempt:task.attempt,message:'已暂存，恢复发布无需再次调用模型'})]);
 }});
 context.commands.register({type:'ai.collaboration.observe@1',validate:runInput,handle:input=>{
   const run=runById(input.runId),l=ensure(run),patches:PatchOperation[]=[];
   const signature=JSON.stringify([run.state,run.paused]),previous=get<string>('observedRun:'+run.id);if(previous!==signature){if(previous!==undefined)patches.push(...event(l,{kind:run.state==='completed'?'run-completed':run.state==='cancelled'?'run-cancelled':run.paused?'run-paused':'run-resumed'}));patches.push(patch('observedRun:'+run.id,signature));}
   if(Object.values(run.tasks).some(t=>t.stale))l.hold='stale';else if(run.paused&&Object.values(run.tasks).some(t=>t.delivery?.held))l.hold=options.held()?'history':'recovery';
   for(const task of Object.values(run.tasks)){const snapshot=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));if(snapshot&&(snapshot.status!==(task.stale?'stale':task.delivery?'staged':task.status)||snapshot.error!==task.error||snapshot.execution?.sequence!==task.execution?.sequence)){const updated={...snapshot,execution:task.execution,...task.failure?{failure:task.failure}:{},status:task.stale?'stale':task.delivery?'staged':task.status,...task.status==='published'?{outputs:task.outputs}:{}};if(task.failure)updated.failure=task.failure;else delete updated.failure;if(task.error)updated.error=task.error;else delete updated.error;patches.push(patch(snapshotKey(run.id,task.attempt),updated));}}
   for(const task of Object.values(run.tasks))patches.push(...event(l,{kind:task.stale?'task-stale':task.status==='published'?'result-published':task.status==='failed'?'task-failed':task.status==='review'?'result-review':task.status==='waiting'?'task-waiting':'task-running',cardId:task.cardId,attempt:task.attempt,message:task.error?.slice(0,240),sourceIds:task.stale?.sourceIds},`${task.attempt}:${task.status}:${!!task.stale}`));
   for(const id of [...l.pending]){const receipt=get<CollaborationRequestReceipt>('request:'+id);if(!receipt||receipt.status!=='reserved')continue;const task=run.tasks[receipt.cardId];if(run.state==='running'&&task?.status==='running'&&task.attempt===receipt.attempt)continue;l.pending=l.pending.filter(x=>x!==id);l.reservedTokens-=receipt.reserved;l.usedTokens+=receipt.reserved;patches.push(patch('request:'+id,{...receipt,status:'unknown',tokens:receipt.reserved,estimated:true}),...event(l,{kind:'request-unknown',cardId:receipt.cardId,attempt:receipt.attempt,requestId:id,message:'执行中断，用量未知；保留预留预算，不自动重放'}));}
   return patches.length?withLedger('更新流程运行记录',l,patches):{};
 }});
 context.queries.register({type:'ai.collaboration.policy@1',handle:async():Promise<CollaborationPolicyView>=>{const p=policyRecord(),run=options.current(),configured=options.graph().concurrency,capacity=await context.capabilities.request<import('../../protocols/network.ts').ExecutionCapacity>('execution.capacity@1').catch(()=>undefined);return {...p,runId:run?.id,runState:run?.state,paused:run?.paused,ledger:run&&readLedger(run.id),...capacity?{capacity:{...capacity,configured,effective:Math.min(configured,capacity.taskSlots,capacity.generationSlots)}}:{}};}});
 context.commands.register({type:'ai.collaboration.policy@1',validate:(v):v is {version:1;expectedRevision:number;policy:CollaborationExecutionPolicy;runId?:string}=>isRecord(v)&&v.version===1&&Number.isSafeInteger(v.expectedRevision)&&isCollaborationPolicy(v.policy)&&(v.runId===undefined||collaborationId(v.runId)),handle:input=>{
   const before=policyRecord();if(before.revision!==input.expectedRevision)throw new Error('预算设置已变化，请重新读取');const patches=[patch('executionPolicy',{version:1,revision:before.revision+1,policy:input.policy})];
   if(input.runId){const run=runById(input.runId);if(options.current()?.id!==run.id||(run.state!=='running'||!run.paused))throw new Error('先暂停当前流程再修改运行预算');const l=ensure(run);l.policy=input.policy;patches.push(...event(l,{kind:'policy-changed',message:'用户更新执行预算；已发生用量保留'}),patch('execution:'+run.id,l));}
   return metadata('保存协作执行预算',patches);
 }});
 context.queries.register({type:'ai.collaboration.trace@1',validate:(v):v is {runId?:string;cardId?:string;attempt?:string;cursor?:number;sourceOffset?:number;operationOffset?:number}=>isRecord(v)&&['runId','cardId','attempt'].every(k=>v[k]===undefined||collaborationId(v[k]))&&['cursor','sourceOffset','operationOffset'].every(k=>v[k]===undefined||Number.isSafeInteger(v[k])&&Number(v[k])>=0),handle:(input):CollaborationTracePage|undefined=>{
   const id=input.runId??options.current()?.id;if(!id)return undefined;const run=get<CollaborationRun>('run:'+id),l=readLedger(id);if(!run&&!l)return undefined;
   const before=Math.min(input.cursor??l?.traceCount??0,l?.traceCount??0),events:CollaborationTraceEvent[]=[];for(let i=before;i>Math.max(0,before-20);i--){const e=get<CollaborationTraceEvent>(`trace:${id}:${i}`);if(e)events.push(e);}
   const task=input.cardId?run?.tasks[input.cardId]:undefined,s=task?get<AttemptSnapshot>(snapshotKey(id,input.attempt??task.attempt)):undefined,offset=input.sourceOffset??0;if(s&&s.cardId!==task?.cardId)throw new Error('历史尝试不属于这个助手');if(s?.execution&&run&&task)assertCollaborationExecution({...run,tasks:{[task.cardId]:{...task,execution:s.execution}}});
   const operationIds=s?get<string[]>(`tool-operations:${id}:${s.attempt}`)??[]:[],operationOffset=input.operationOffset??0;
   if(operationIds.length>MAX_ATTEMPT_TOOL_CALLS||operationIds.some(id=>!collaborationId(id)))throw new Error('工具操作目录无效');
   const operations=operationIds.slice(operationOffset,operationOffset+20).map(operationId=>{const op=get<{version:number;runId:string;cardId:string;attempt:string;name:string;status:string}>('operation:'+operationId);if(!op||op.version!==1||op.runId!==id||op.cardId!==task?.cardId||op.attempt!==s?.attempt||!['started','completed','unknown'].includes(op.status))throw new Error('工具操作回执版本或归属无效');return {id:operationId,name:op.name,status:op.status};});
   return {version:1,runId:id,ledger:l,events,...before>20?{nextCursor:before-20}:{},staleCount:Object.values(run?.tasks??{}).filter(t=>t.stale).length,...task?{task:{cardId:task.cardId,attempt:s?.attempt??task.attempt,status:input.attempt?s?.status??task.status:task.status,...operationIds.length?{operations,operationTotal:operationIds.length,...operationOffset+20<operationIds.length?{nextOperationOffset:operationOffset+20}:{}}:{},execution:input.attempt?s?.execution:task.execution,failure:input.attempt?s?.failure:task.failure,limits:s?.limits,error:input.attempt?s?.error:task.error,inputs:(s?.inputs??task.inputs).slice(offset,offset+20).map(collaborationReference),inputTotal:(s?.inputs??task.inputs).length,outputs:(s?.outputs??task.outputs).slice(0,20).map(collaborationReference),outputTotal:(s?.outputs??task.outputs).length,...offset+20<(s?.inputs??task.inputs).length?{nextSourceOffset:offset+20}:{}}}:{}};
 }});
 const recordProgress=(run:CollaborationRun,task:CollaborationTask)=>{const snapshot=get<AttemptSnapshot>(snapshotKey(run.id,task.attempt));return snapshot?[patch(snapshotKey(run.id,task.attempt),{...snapshot,execution:task.execution})]:[];};
 const definition=async()=>({version:1 as const,policy:structuredClone(policyRecord().policy),skills:(await readAISkillCatalog(context)).map(s=>({id:s.id,revision:s.revision}))});
 return {preparations,policy:()=>policyRecord().policy,definition,capture,published,recordProgress,clearDelivery,readDelivery,checkBodies,ledger:readLedger,attemptLimits:(runId:string,task:CollaborationTask)=>assistantAttemptLimits({attemptLimits:get<AttemptSnapshot>(snapshotKey(runId,task.attempt))?.limits??readLedger(runId)?.policy.attemptLimits})};
}

/** All generation, review and correction calls share the same persistent run ledger. */
export class AssistantUnsentAttemptError extends Error {constructor(cause:unknown){super(cause instanceof Error?cause.message:'暂停期间未发送请求',{cause});}}
export function collaborationGenerateWithBudget(context:PluginContext,key:CollaborationTaskKey,leaseId:string,dispatch:PluginContext['commands']['dispatch'],signal:AbortSignal,verify?:()=>Promise<void>){let previousSend=false,providerRetries=0;const send=async(request:AIGenerateRequest):Promise<AIGenerateResult>=>{
 signal.throwIfAborted();await verify?.();const identity=(await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision')).identity;
 if(identity?.version!==1)throw new Error('缺少书籍执行身份，未调用模型');
 const requestId=createId('collaboration-request'),inputTokens=agentInputBudget(request);
 const admission=await dispatch('ai.collaboration.request.admit@1',{...key,leaseId,requestId,inputTokens,outputTokens:request.maxOutputTokens,purpose:request.usageContext?.purpose??'answer'});if(!admission.admitted){const view=await context.queries.ask<CollaborationPolicyView>('ai.collaboration.policy@1');const error=new AssistantFault(view.ledger?.hold==='budget'?'flow-budget-exhausted':view.ledger?.hold==='stale'?'request-sources-stale':'request-admission-paused',admission.reason??'流程预算未允许本次请求',view.ledger?.hold==='budget'?'budget':view.ledger?.hold==='stale'?'stale-evidence':'unavailable','stop');if(!previousSend&&view.runId===key.runId&&view.runState==='running'&&view.paused&&view.ledger?.hold!=='budget'&&view.ledger?.hold!=='stale')throw new AssistantUnsentAttemptError(error);throw error;}
 let sent=false;
 const settle=async(values:Omit<CollaborationRequestSettlement,'runId'|'requestId'>)=>{const input:CollaborationBoundSettlement={version:2,...key,leaseId,requestId,identity,...values};if(signal.aborted){context.commands.defer('ai.collaboration.request.settle@2',input);return;}await dispatch('ai.collaboration.request.settle@2',input);};
 try{signal.throwIfAborted();await context.capabilities.request('persistence.barrier@1',undefined,signal);await verify?.();signal.throwIfAborted();sent=true;const result=await context.capabilities.request<AIGenerateResult>('ai.generate@1',{...request,inspection:{sessionId:request.usageContext?.sessionId??'',userTurn:0,workflow:{version:1,...key,requestId}},transportPolicy:{version:1,maxAttempts:1},dispatchGuard:{version:1,beforeSend:async()=>{signal.throwIfAborted();await request.dispatchGuard?.beforeSend();await verify?.();const current=await context.queries.ask<import("../../protocols/ai-collaboration.ts").CollaborationState>("ai.collaboration.state@1");const run=current.run,task=run?.tasks[key.cardId];if(!run||run.id!==key.runId||run.state!=="running"||run.paused||!task||task.attempt!==key.attempt||task.status!=="running"||task.stale)throw new Error("排队期间执行已暂停、过期或取消，未发送请求");const invalid=await changedCollaborationTasks(context,run);if(invalid.size)throw new Error("排队期间输入或成果已变化，未发送请求");await assertCollaborationBindings(context,current.graph,run);}}},signal);const usage=result.usage,valid=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0,estimated=!valid(usage?.inputTokens)||!valid(usage?.outputTokens)||usage?.inputEstimated||usage?.outputEstimated;const tokens=(valid(usage?.inputTokens)?usage.inputTokens:inputTokens)+(valid(usage?.outputTokens)?usage.outputTokens:estimateAITokens(result.text+JSON.stringify(result.toolCalls??[])));
   previousSend=true;await settle({tokens,estimated:!!estimated,provider:result.provider,model:result.model});await verify?.();return result;
 }catch(error){const notSent=networkRequestWasNotSent(error);await settle(sent&&!notSent?{}:{tokens:0,estimated:false}).catch(()=>undefined);if(notSent&&!previousSend)throw new AssistantUnsentAttemptError(error);if(sent&&!notSent)previousSend=true;throw error;}
};return async(request:AIGenerateRequest)=>{
  for(;;)try{return await send(request);}catch(error){
    signal.throwIfAborted();let fault:AssistantFault|undefined;
    for(let depth=0,cause=error;depth<4&&cause instanceof Error;depth++,cause=cause.cause)if(cause instanceof AssistantFault){fault=cause;break;}
    if(!fault||!/^provider-http-(?:502|503|504)$/u.test(fault.failure.code)||fault.failure.category!=='transient')throw error;
    const view=await context.queries.ask<CollaborationPolicyView>('ai.collaboration.policy@1');
    if(view.runId!==key.runId||view.runState!=='running'||view.paused||providerRetries>=Math.min(2,view.ledger?.policy.maxRetries??view.policy.maxRetries))throw error;
    providerRetries++;await abortableDelay(4000*2**(providerRetries-1),signal);await verify?.();
    const retry={...request,...request.usageContext?{usageContext:{...request.usageContext,purpose:'retry' as const}}:{}};inheritAgentInputBudget(request,retry);request=retry;
  }
};}

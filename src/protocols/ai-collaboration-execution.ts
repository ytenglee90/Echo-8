import { isRecord } from '../core/contracts.ts';
import { assertCollaborationLoopRun,isLoopVerdict,type CollaborationLoopVerdict } from './ai-collaboration-loop.ts';
import type { CollaborationQualityReceipt,CollaborationRun,CollaborationSource,CollaborationTaskKey } from './ai-collaboration.ts';
import { AI_EXECUTION_KINDS,type AIExecutionProgress } from './ai-execution.ts';
import { isAssistantEnginePlan } from './assistant-card-engine.ts';
import { isAssistantAttemptLimits,type AssistantAttemptLimits } from './assistant-execution-limits.ts';
import { isAssistantFailure } from './assistant-fault.ts';
import type { SkillBatchCheckpoint } from './skill-batch-recovery.ts';
import { isWorkflowProgressPolicy,type WorkflowProgressPolicy } from './workflow-progress.ts';
export interface CollaborationExecutionPolicy {version:1;maxRequests:number;maxTokens:number;maxRetries:number;attemptLimits?:AssistantAttemptLimits;progressPolicy?:WorkflowProgressPolicy}
export const DEFAULT_COLLABORATION_POLICY:CollaborationExecutionPolicy={version:1,maxRequests:120,maxTokens:300000,maxRetries:2};
export function isCollaborationPolicy(v:unknown):v is CollaborationExecutionPolicy{return isRecord(v)&&v.version===1&&Number.isInteger(v.maxRequests)&&Number(v.maxRequests)>=1&&Number(v.maxRequests)<=2000&&Number.isInteger(v.maxTokens)&&Number(v.maxTokens)>=1000&&Number(v.maxTokens)<=20000000&&Number.isInteger(v.maxRetries)&&Number(v.maxRetries)>=0&&Number(v.maxRetries)<=10&&(v.attemptLimits===undefined||isAssistantAttemptLimits(v.attemptLimits))&&(v.progressPolicy===undefined||isWorkflowProgressPolicy(v.progressPolicy))&&Object.keys(v).every(k=>['version','maxRequests','maxTokens','maxRetries','attemptLimits','progressPolicy'].includes(k));}
export interface CollaborationDefinition {version:1;policy:CollaborationExecutionPolicy;skills:Array<{id:string;revision:number}>}
export interface CollaborationLease {version:1;id:string;started:boolean;retries:number}
export interface CollaborationStale {version:1;reason:string;sourceIds:string[];at:number}
export interface CollaborationDelivery {version:1;held?:boolean;attempt:string;chunks:string[][];provider:string;model:string;quality?:CollaborationQualityReceipt;loopVerdict?:CollaborationLoopVerdict}
export interface CollaborationLedger {version:1;runId:string;policy:CollaborationExecutionPolicy;requests:number;usedTokens:number;reservedTokens:number;pending:string[];traceCount:number;hold?:'budget'|'history'|'recovery'|'stale'}
export interface CollaborationRequestReceipt extends CollaborationTaskKey {version:1;id:string;leaseId:string;purpose:string;reserved:number;status:'reserved'|'completed'|'unknown';tokens?:number;estimated?:boolean;provider?:string;model?:string;startedAt:number}
export interface CollaborationRequestSettlement {runId:string;requestId:string;tokens?:number;estimated?:boolean;provider?:string;model?:string}
/** Runtime-only document identity fences receipts from a replaced book, even with identical run IDs. */
export interface CollaborationBoundSettlement extends CollaborationRequestSettlement,CollaborationTaskKey {version:2;leaseId:string;identity:{version:1;epoch:number}}
export interface CollaborationTraceEvent {version:1;sequence:number;at:number;kind:string;cardId?:string;attempt?:string;message?:string;requestId?:string;sourceIds?:string[]}
export interface CollaborationSourceReference {id:string;title:string;revision:number;kind:'text'|'memory';field:'body'|'title';relation:'flow'|'insert';start:0;length:number}
export const collaborationReference=(s:CollaborationSource):CollaborationSourceReference=>({id:s.id,title:s.title.slice(0,80),revision:s.revision,kind:s.kind,field:s.content?'title':'body',relation:s.relation??'flow',start:0,length:s.length});
export interface CollaborationTracePage {version:1;runId:string;ledger?:CollaborationLedger;events:CollaborationTraceEvent[];nextCursor?:number;task?:{cardId:string;attempt:string;status:string;execution?:AIExecutionProgress;failure?:import('./assistant-fault.ts').AssistantFailure;limits?:AssistantAttemptLimits;inputs:CollaborationSourceReference[];inputTotal:number;outputs:CollaborationSourceReference[];outputTotal:number;nextSourceOffset?:number;operations?:Array<{id:string;name:string;status:string}>;operationTotal?:number;nextOperationOffset?:number;error?:string};staleCount:number}
export interface CollaborationPolicyView {version:1;revision:number;policy:CollaborationExecutionPolicy;runId?:string;runState?:'running'|'completed'|'cancelled';paused?:boolean;ledger?:CollaborationLedger;capacity?:import('./network.ts').ExecutionCapacity&{configured:number;effective:number}}
export interface CollaborationRequestAdmission extends CollaborationTaskKey {leaseId:string;requestId:string;inputTokens:number;outputTokens:number;purpose:string}
/** Unknown extensions fail closed without rewriting imported data. */
export function assertCollaborationExecution(run:CollaborationRun){
 assertCollaborationLoopRun(run);
 if(run.engine!==undefined&&(!isAssistantEnginePlan(run.engine)||run.engine.cards.length!==run.graph.cards.length||run.engine.cards.some(c=>!run.graph.cards.some(card=>card.id===c.cardId&&JSON.stringify(card.agentOptions.skillIds)===JSON.stringify(c.skills.map(s=>s.id))))))throw new Error('助手卡执行计划版本或绑定无效，已保留原数据');
 const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=200;
 const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
 const d=run.definition;
 if(d&&(!isRecord(d)||d.version!==1||!isCollaborationPolicy(d.policy)||!Array.isArray(d.skills)||d.skills.length>300||d.skills.some(s=>!isRecord(s)||!id(s.id)||!count(s.revision))))throw new Error('流程定义版本或内容无效，已保留原数据');
 for(const t of Object.values(run.tasks)){
  if(t.failure!==undefined&&!isAssistantFailure(t.failure))throw new Error('错误分类版本无效，已保留原数据');
  if(t.loopVerdict!==undefined&&!isLoopVerdict(t.loopVerdict)||t.delivery?.loopVerdict!==undefined&&!isLoopVerdict(t.delivery.loopVerdict))throw new Error('循环验收结果版本或内容无效');
  const l=t.lease,s=t.stale,d=t.delivery,p=t.execution,o=t.outputTargets;
  if(o&&(!isRecord(o)||o.version!==1||!id(o.groupId)||!Array.isArray(o.nodeIds)||!o.nodeIds.length||o.nodeIds.length>20||o.nodeIds.some(v=>!id(v))||new Set(o.nodeIds).size!==o.nodeIds.length||!Array.isArray(o.titles)||o.titles.length!==o.nodeIds.length||o.titles.some(v=>typeof v!=='string'||!v.trim()||v.length>120)||new Set(o.titles).size!==o.titles.length||run.graph.cards.find(c=>c.id===t.cardId)?.objectBindings?.outputGroupId!==o.groupId))throw new Error('群组输出目标协议版本或内容无效，已保留原数据');
  if(o){const group=t.groups?.find(g=>g.id===o.groupId),card=run.graph.cards.find(c=>c.id===t.cardId),expected=[...new Set([...group?.memberIds??[],...card?.outputNodeIds??[]])];if(!group||JSON.stringify(expected)!==JSON.stringify(o.nodeIds))throw new Error('群组输出目标超出已绑定的成员和独立节点，已停止执行');}
  if(p&&(!isRecord(p)||p.version!==1||!count(p.sequence)||!Array.isArray(p.steps)||p.steps.length>128||p.steps.some(step=>!isRecord(step)||!count(step.id)||step.id<1||step.id>p.sequence||!AI_EXECUTION_KINDS.includes(step.kind)||!['running','completed'].includes(step.status)||step.message!==undefined&&(typeof step.message!=='string'||step.message.length>1000)||step.resources!==undefined&&(!Array.isArray(step.resources)||step.resources.length>30||step.resources.some(path=>typeof path!=='string'||path.length>240)))))throw new Error('执行步骤版本或内容无效，已保留原数据');
  if(l&&(!isRecord(l)||l.version!==1||!id(l.id)||typeof l.started!=='boolean'||!count(l.retries)))throw new Error('任务执行授权版本无效，已保留原数据');
  if(s&&(!isRecord(s)||s.version!==1||typeof s.reason!=='string'||s.reason.length>2000||!count(s.at)||!Array.isArray(s.sourceIds)||s.sourceIds.length>2000||s.sourceIds.some(v=>!id(v))))throw new Error('任务修订记录版本无效，已保留原数据');
  if(d&&(!isRecord(d)||d.version!==1||!id(d.attempt)||d.attempt!==t.attempt||d.held!==undefined&&typeof d.held!=='boolean'||typeof d.provider!=='string'||d.provider.length>200||typeof d.model!=='string'||d.model.length>200||!Array.isArray(d.chunks)||!d.chunks.length||d.chunks.length>20||d.chunks.some((keys,output)=>!Array.isArray(keys)||keys.length>13||keys.some((key,index)=>key!==`candidate:${run.id}:${t.attempt}:${output}:${index*8192}`))||d.quality!==undefined&&(!isRecord(d.quality)||d.quality.version!==1||d.quality.passed!==true||!Array.isArray(d.quality.checks))))throw new Error('成果暂存协议版本或引用无效，已保留原数据');
 }
}
export const COLLABORATION_EXECUTION_COMMANDS=['ai.collaboration.preparation.save@1','ai.collaboration.execution.init@1','ai.collaboration.execution.begin@1','ai.collaboration.request.admit@1','ai.collaboration.request.settle@1','ai.collaboration.request.settle@2','ai.collaboration.stage@1','ai.collaboration.observe@1','ai.collaboration.policy@1','ai.collaboration.validate@1','ai.collaboration.rerunAffected@1','ai.collaboration.hold@1'] as const;
declare module './commands.ts'{interface ApplicationCommandMap{
 'ai.collaboration.preparation.save@1':CommandContract<CollaborationTaskKey&{version:1;leaseId:string;checkpoints:SkillBatchCheckpoint[]}>;
 'ai.collaboration.execution.init@1':CommandContract<{runId:string}>;
 'ai.collaboration.execution.begin@1':CommandContract<CollaborationTaskKey&{leaseId:string},{started:boolean;reason?:string}>;
 'ai.collaboration.request.admit@1':CommandContract<CollaborationRequestAdmission,{admitted:boolean;reason?:string}>;
 'ai.collaboration.request.settle@1':CommandContract<CollaborationRequestSettlement>;
 'ai.collaboration.request.settle@2':CommandContract<CollaborationBoundSettlement>;
 'ai.collaboration.stage@1':CommandContract<CollaborationTaskKey&{leaseId:string;bodies:string[];provider:string;model:string;quality?:CollaborationQualityReceipt;loopVerdict?:CollaborationLoopVerdict}>;
 'ai.collaboration.observe@1':CommandContract<{runId:string}>;
 'ai.collaboration.policy@1':CommandContract<{version:1;expectedRevision:number;policy:CollaborationExecutionPolicy;runId?:string}>;
 'ai.collaboration.validate@1':CommandContract<{runId:string}>;
 'ai.collaboration.rerunAffected@1':CommandContract<{runId:string}>;
 'ai.collaboration.hold@1':CommandContract<{runId:string;epoch:number}>;
}}
declare module './messages.ts'{interface ApplicationQueryMap{
 'ai.collaboration.policy@1':MessageContract<undefined,CollaborationPolicyView>;
 'ai.collaboration.trace@1':MessageContract<{runId?:string;cardId?:string;attempt?:string;cursor?:number;sourceOffset?:number;operationOffset?:number},CollaborationTracePage|undefined>;
}}


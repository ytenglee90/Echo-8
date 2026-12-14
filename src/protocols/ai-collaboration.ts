import {ASSISTANT_CONTEXT_COMMANDS} from './assistant-context.ts';
import {WORKBENCH_COMMANDS} from './assistant-workbench.ts';
import {ENGINE_OPERATION_COMMANDS,type AssistantEnginePlan} from './assistant-card-engine.ts';
import {
  type CollaborationDefinition,
  type CollaborationLease,
  type CollaborationStale,
  type CollaborationDelivery,
  COLLABORATION_EXECUTION_COMMANDS,
} from './ai-collaboration-execution.ts';
import type {AIExecutionProgress} from './ai-execution.ts';
import { isRecord } from '../core/contracts.ts';
import { isAIAgentOptions, type AIAgentOptions } from './ai-agent.ts';
import {
  assertCollaborationLoops,
  isCollaborationLoop,
  type CollaborationLoop,
  type CollaborationLoopState,
  type CollaborationLoopVerdict,
} from './ai-collaboration-loop.ts';

export const AI_COLLABORATION_NAMESPACE = 'aiCollaboration';
export interface CollaborationCard {
  id: string; sessionId: string; name: string; x: number; y: number;
  instruction: string; inputNodeIds: string[]; memorySourceIds: string[];
  /** Up to 32 explicit task dependencies; every upstream must publish before admission. */
  upstreamIds: string[]; outputTitles: string[]; autoPublish: boolean;
  agentOptions: AIAgentOptions; providerId?: string;
  color?: string;
  loopEnabled?:boolean;
  loop?:CollaborationLoop;
  objectBindings?: {version:1;inputGroupIds:string[];insertionGroupIds:string[];outputGroupId?:string};
  /** Optional additive v1 extension. Explicit output bindings replace these existing nodes. */
  outputNodeIds?: string[]; hiddenOutputNodeIds?: string[];
  /** Optional, independently versioned acceptance contract; absent in older graphs. */
  qualityGate?: CollaborationQualityGate;
  /** Inert, lossless archive. Convert to a selected skill before using these rules. */
  legacyCheck?: CollaborationQualityGate;
  /** One reusable role, one independent generation per output, in the listed order. */
  sequence?: { version: 1; inputs?: Array<{ upstreamId: string; outputIndexes: number[][] }> };
  /** Legacy v1 metadata retained for old packages. Link rules v2 derive type from the connected objects. */
  insertion?: { version: 1; nodeIds: string[]; upstreamIds: string[]; outputs: Array<{ upstreamId: string; indexes: number[] }> };
}
export interface CollaborationQualityGate { version: 1; criteria: string; maxRepairs: number; minimumHanCharacters?: number }
export interface CollaborationQualityFinding { output: number; reason: string; sourceId?: string; sourceQuote?: string; draftQuote?: string; otherOutput?: number; otherQuote?: string }
export interface CollaborationQualityCheck { version: 1; passed: boolean; round: number; findings: CollaborationQualityFinding[]; reviewer: 'model' | 'length'; focus?: 'facts' | 'requirements'; batches?:number }
export interface CollaborationQualityReceipt { version: 1; passed: true; checks: CollaborationQualityCheck[] }
export interface CollaborationGraph { version: 1; revision: number; concurrency: number; cards: CollaborationCard[] }
export interface CollaborationSource { id: string; revision: number; title: string; length: number; kind: 'text' | 'memory'; relation?: 'flow'|'insert'; content?:{version:1;field:'title';nodeRevision:number} }
export type CollaborationTaskStatus = 'waiting' | 'running' | 'review' | 'published' | 'failed';
export interface CollaborationTask {
  failure?:import('./assistant-fault.ts').AssistantFailure;
  execution?: AIExecutionProgress;
  cardId: string; attempt: string; status: CollaborationTaskStatus; inputs: CollaborationSource[];
  outputs: CollaborationSource[]; error?: string; provider?: string; model?: string;
  /** Last published own outputs retained as untrusted context during a loop's next cycle. */
  previousOutputs?: {version:1;sources:CollaborationSource[]};
  lease?:CollaborationLease; stale?:CollaborationStale; delivery?:CollaborationDelivery;
  destinations?: CollaborationSource[];
  /** Frozen, ordered union of output-group members and separately connected destinations. */
  outputTargets?: {version:1;groupId:string;nodeIds:string[];titles:string[]};
  groups?: Array<{id:string;revision:number;memberIds:string[]}>;
  quality?: CollaborationQualityReceipt;
  loopVerdict?:CollaborationLoopVerdict;
  retryContext?: { version: 1; reason: string };
  sequence?: { version: 1; completed: CollaborationSequenceItem[] };
}
export interface CollaborationSequenceItem {
  index: number; attempt: string; inputs: CollaborationSource[]; outputs: CollaborationSource[]; quality?: CollaborationQualityReceipt;
  /** Independent v1 verdict for this published item; only loop controllers require it. */
  loopVerdict?: CollaborationLoopVerdict;
}
export interface CollaborationRun {
  version: 1; id: string; graph: CollaborationGraph; createdAt: number;
  entry?:import('./ai-collaboration-entry.ts').CollaborationTaskEntry;
  /** V2 starts continuously hand off validated results; groups are display-only, never write targets. */
  automation?: {version:1;handoff:'automatic';outputGroups:Record<string,string>;submittedCardId?:string};
  state: 'running' | 'completed' | 'cancelled'; paused: boolean;
  definition?:CollaborationDefinition;
  engine?:AssistantEnginePlan;
  tasks: Record<string, CollaborationTask>;
  loops?:Record<string,CollaborationLoopState>;
}
export interface CollaborationLinkLabels { version: 1; revision: number; values: Record<string, string>; sizes?: Record<string, { width: number; height: number }> }
export interface CollaborationState { graph: CollaborationGraph; run?: CollaborationRun; takeover?:import('./assistant-workbench.ts').WorkflowTakeover;preparation?:{version:1;id:string;cardId?:string};editingId?: string; error?: string; linkLabels?: CollaborationLinkLabels }
export interface CollaborationTaskKey { runId: string; cardId: string; attempt: string }
export interface CollaborationStartFromV2 {cardId:string;expectedRevision:number;instruction?:string;providerId?:string;inputNodeIds?:string[]}
export interface CollaborationInputsRequest { nodes: Array<{ title: string; body: string }> }
export interface CollaborationReviseFailedRequest extends CollaborationTaskKey { instruction: string }
export interface CollaborationRoleSync {roles:Array<{sessionId:string;agentOptions:AIAgentOptions;providerId?:string;memorySourceIds:string[]}>}
export interface CollaborationPlan {
  version: 1; expectedRevision: number; concurrency: number;
  tasks: Array<Omit<CollaborationCard, 'id' | 'sessionId' | 'x' | 'y' | 'upstreamIds'> & { ref: string; upstreamRefs: string[] }>;
}
export function isCollaborationPlan(value: unknown): value is CollaborationPlan {
  if (!isRecord(value) || value.version !== 1 || !Number.isSafeInteger(value.expectedRevision) || Number(value.expectedRevision) < 0 ||
    !Number.isInteger(value.concurrency) || Number(value.concurrency) < 1 || Number(value.concurrency) > 8 || !Array.isArray(value.tasks) || !value.tasks.length || value.tasks.length > 100) return false;
  return value.tasks.every(t => isRecord(t) && collaborationId(t.ref) && ids(t.upstreamRefs) &&
    isCollaborationCard({ ...t, id: t.ref, sessionId: t.ref, x: 0, y: 0, upstreamIds: t.upstreamRefs }));
}
export const COLLABORATION_COMMANDS = [
  ...WORKBENCH_COMMANDS,
  'ai.collaboration.recover@2',
  ...ASSISTANT_CONTEXT_COMMANDS,'ai.collaboration.prepare.cancel@1',
  ...COLLABORATION_EXECUTION_COMMANDS,...ENGINE_OPERATION_COMMANDS,
  'ai.collaboration.openSettings@1',
  'ai.collaboration.syncRoles@2',
  'ai.collaboration.add@1', 'ai.collaboration.edit@1', 'ai.collaboration.close@1',
  'ai.collaboration.save@1', 'ai.collaboration.remove@1', 'ai.collaboration.move@1',
  'ai.collaboration.connect@1', 'ai.collaboration.concurrency@1', 'ai.collaboration.start@1',
  'ai.collaboration.control@1', 'ai.collaboration.publish@1', 'ai.collaboration.retry@1',
  'ai.collaboration.claim@1', 'ai.collaboration.finish@1', 'ai.collaboration.fail@1', 'ai.collaboration.recover@1',
  'ai.collaboration.plan@1',
  'ai.collaboration.syncRoles@1', 'ai.collaboration.applyRoles@1',
  'ai.collaboration.startFrom@1',
  'ai.collaboration.start@2','ai.collaboration.startFrom@2',
  'ai.collaboration.submitTask@1',
  'ai.collaboration.deliver@1',
  'ai.collaboration.loop.advance@1',
  'ai.collaboration.inputs@1', 'ai.collaboration.reviseFailed@1',
] as const;
export const emptyCollaborationGraph = (): CollaborationGraph => ({ version: 1, revision: 0, concurrency: 2, cards: [] });
export const collaborationId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200;
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 32 && new Set(v).size === v.length && v.every(collaborationId);
export function isCollaborationCard(v: unknown): v is CollaborationCard {
  return isRecord(v) && collaborationId(v.id) && collaborationId(v.sessionId) && typeof v.name === 'string' && v.name.trim().length > 0 && v.name.length <= 80 &&
    (v.color===undefined||typeof v.color==='string'&&/^#[0-9a-f]{6}$/iu.test(v.color)) &&
    (v.objectBindings===undefined||isRecord(v.objectBindings)&&v.objectBindings.version===1&&ids(v.objectBindings.inputGroupIds)&&ids(v.objectBindings.insertionGroupIds)&&v.objectBindings.insertionGroupIds.every(id=>(v.objectBindings as {inputGroupIds:string[]}).inputGroupIds.includes(id))&&(v.objectBindings.outputGroupId===undefined||collaborationId(v.objectBindings.outputGroupId))) &&
    typeof v.x === 'number' && Number.isFinite(v.x) && Math.abs(v.x) <= 1e7 && typeof v.y === 'number' && Number.isFinite(v.y) && Math.abs(v.y) <= 1e7 &&
    typeof v.instruction === 'string' && v.instruction.length <= 16000 && ids(v.inputNodeIds) && ids(v.memorySourceIds) && ids(v.upstreamIds) &&
    Array.isArray(v.outputTitles) && v.outputTitles.length > 0 && v.outputTitles.length <= 20 && v.outputTitles.every(t => typeof t === 'string' && t.trim().length > 0 && t.length <= 120) &&
    new Set(v.outputTitles).size === v.outputTitles.length && typeof v.autoPublish === 'boolean' && isAIAgentOptions(v.agentOptions) &&
    (v.outputNodeIds === undefined || ids(v.outputNodeIds) && v.outputNodeIds.length <= 20) && (v.hiddenOutputNodeIds === undefined || ids(v.hiddenOutputNodeIds)) &&
    (v.providerId === undefined || collaborationId(v.providerId)) &&
    (v.insertion === undefined || isRecord(v.insertion) && v.insertion.version === 1 && ids(v.insertion.nodeIds) && ids(v.insertion.upstreamIds) &&
      v.insertion.nodeIds.every(id=>(v.inputNodeIds as string[]).includes(id)) && v.insertion.upstreamIds.every(id=>(v.upstreamIds as string[]).includes(id)) &&
      Array.isArray(v.insertion.outputs) && v.insertion.outputs.length<=32 && new Set(v.insertion.outputs.map(item=>item?.upstreamId)).size===v.insertion.outputs.length &&
      v.insertion.outputs.every(item=>isRecord(item)&&(v.upstreamIds as string[]).includes(String(item.upstreamId))&&Array.isArray(item.indexes)&&item.indexes.length<=20&&new Set(item.indexes).size===item.indexes.length&&item.indexes.every(index=>Number.isInteger(index)&&index>=0&&index<20))) &&
    (v.qualityGate === undefined || isCollaborationQualityGate(v.qualityGate)) &&
    (v.legacyCheck === undefined || isCollaborationQualityGate(v.legacyCheck)) &&
    (v.loopEnabled===undefined||typeof v.loopEnabled==='boolean') &&
    !(v.loopEnabled===false&&v.loop!==undefined) &&
    (v.loop === undefined || isCollaborationLoop(v.loop)) &&
    (v.sequence === undefined || isRecord(v.sequence) && v.sequence.version === 1 && (v.sequence.inputs === undefined ||
      Array.isArray(v.sequence.inputs) && v.sequence.inputs.length <= 32 && new Set(v.sequence.inputs.map(item => item?.upstreamId)).size === v.sequence.inputs.length &&
      v.sequence.inputs.every(item => isRecord(item) && (v.upstreamIds as string[]).includes(String(item.upstreamId)) && Array.isArray(item.outputIndexes) && item.outputIndexes.length === (v.outputTitles as string[]).length &&
        item.outputIndexes.every(indexes => Array.isArray(indexes) && indexes.length <= 20 && new Set(indexes).size === indexes.length && indexes.every(index => Number.isInteger(index) && index >= 0 && index < 20)))));
}
export function isCollaborationQualityGate(value: unknown): value is CollaborationQualityGate {
  return isRecord(value)&&value.version===1&&typeof value.criteria==='string'&&value.criteria.trim().length>0&&value.criteria.length<=6000&&
    Number.isInteger(value.maxRepairs)&&Number(value.maxRepairs)>=0&&Number(value.maxRepairs)<=2&&
    (value.minimumHanCharacters===undefined||Number.isInteger(value.minimumHanCharacters)&&Number(value.minimumHanCharacters)>=1&&Number(value.minimumHanCharacters)<=30000);
}
/** Only explicit assistant task links create execution dependencies. Material and display links do not. */
export function collaborationDependencies(graph: CollaborationGraph, card: CollaborationCard): string[] {
  return [...new Set(card.upstreamIds)].filter(id=>graph.cards.some(parent=>parent.id===id));
}
export function assertCollaborationGraph(graph: CollaborationGraph): void {
  if (!isRecord(graph) || graph.version !== 1 || !Array.isArray(graph.cards) || !Number.isSafeInteger(graph.revision) || graph.revision < 0 || graph.cards.length > 100 ||
    !Number.isInteger(graph.concurrency) || graph.concurrency < 1 || graph.concurrency > 8 || !graph.cards.every(isCollaborationCard)) throw new Error('协作配置无效或超过上限');
  const byId = new Map(graph.cards.map(card => [card.id, card]));
  if (byId.size !== graph.cards.length || new Set(graph.cards.map(card => card.sessionId)).size !== graph.cards.length) throw new Error('每个会话只能对应一张助手卡片；并行角色请使用独立助手');
  const visited = new Set<string>(), visiting = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) throw new Error('协作连线不能形成循环');
    if (visited.has(id)) return;
    const card = byId.get(id); if (!card) throw new Error('上游助手不存在');
    for(const input of card.insertion?.outputs??[])if(input.indexes.some(index=>index>=(byId.get(input.upstreamId)?.outputTitles.length??0)))throw new Error('插入资料引用了不存在的上游成果');
    for (const input of card.sequence?.inputs ?? []) {
      const parent = byId.get(input.upstreamId);
      if (!parent || input.outputIndexes.some(indexes => indexes.some(index => index >= parent.outputTitles.length))) throw new Error('逐份输入引用了不存在的上游成果');
    }
    visiting.add(id); collaborationDependencies(graph, card).forEach(visit); visiting.delete(id); visited.add(id);
  };
  graph.cards.forEach(card => visit(card.id));
  assertCollaborationLoops(graph);
}
declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.collaboration.loop.advance@1': CommandContract<CollaborationTaskKey>;
    'ai.collaboration.openSettings@1': CommandContract<{cardId:string}>;
    'ai.collaboration.syncRoles@2':CommandContract<CollaborationRoleSync>;
    'ai.collaboration.add@1': CommandContract<{ assistantId: string }, string>;
    'ai.collaboration.edit@1': CommandContract<{ cardId: string }>;
    'ai.collaboration.close@1': CommandContract;
    'ai.collaboration.save@1': CommandContract<{ expectedRevision: number; card: CollaborationCard }>;
    'ai.collaboration.remove@1': CommandContract<{ cardId: string }>;
    'ai.collaboration.move@1': CommandContract<{ cardId: string; x: number; y: number }>;
    'ai.collaboration.connect@1': CommandContract<{ from: string; to: string; remove?: boolean }>;
    'ai.collaboration.concurrency@1': CommandContract<{ limit: number }>;
    'ai.collaboration.start@1': CommandContract<undefined, string>;
    'ai.collaboration.startFrom@1': CommandContract<{ cardId: string }, string>;
    'ai.collaboration.start@2': CommandContract<undefined, string>;
    'ai.collaboration.startFrom@2': CommandContract<CollaborationStartFromV2, string>;
    'ai.collaboration.submitTask@1': CommandContract<CollaborationStartFromV2 & {instruction:string}, string>;
    'ai.collaboration.prepare.cancel@1':CommandContract<{id:string}>;
    'ai.collaboration.control@1': CommandContract<{ runId: string; action: 'pause' | 'resume' | 'cancel' }>;
    'ai.collaboration.publish@1': CommandContract<CollaborationTaskKey>;
    'ai.collaboration.retry@1': CommandContract<{ runId: string; cardId: string }>;
    'ai.collaboration.claim@1': CommandContract<{ runId: string; cardId: string }>;
    'ai.collaboration.finish@1': CommandContract<CollaborationTaskKey>;
    'ai.collaboration.deliver@1': CommandContract<CollaborationTaskKey>;
    'ai.collaboration.fail@1': CommandContract<CollaborationTaskKey>;
    'ai.collaboration.recover@1': CommandContract;
    'ai.collaboration.recover@2': CommandContract<{epoch:number}>;
    'ai.collaboration.plan@1': CommandContract<CollaborationPlan, CollaborationGraph>;
    'ai.collaboration.inputs@1': CommandContract<CollaborationInputsRequest, { sources: CollaborationSource[] }>;
    'ai.collaboration.reviseFailed@1': CommandContract<CollaborationReviseFailedRequest>;
    'ai.collaboration.syncRoles@1': CommandContract;
    'ai.collaboration.applyRoles@1': CommandContract;
  }
}
declare module './messages.ts' {
  interface ApplicationQueryMap { 'ai.collaboration.state@1': MessageContract<undefined, CollaborationState> }
}

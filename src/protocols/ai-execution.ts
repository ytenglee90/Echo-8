import type { CollaborationSource, CollaborationTaskKey } from './ai-collaboration.ts';
export const AI_EXECUTION_KINDS = ['sources', 'skills', 'generate', 'review', 'save', 'deliver', 'tool'] as const;
export type AIExecutionKind = typeof AI_EXECUTION_KINDS[number];
export interface AIExecutionStep { id: number; kind: AIExecutionKind; status: 'running' | 'completed'; message?: string; resources?: string[] }
export interface AIExecutionProgress { version: 1; sequence: number; steps: AIExecutionStep[] }
export interface AIExecutionView {
  version: 1; sessionId: string; cardId?: string; runId?: string; attempt?: string; sequence: number;
  status: 'idle' | 'waiting' | 'running' | 'pausing' | 'paused' | 'review' | 'completed' | 'cancelled' | 'failed';
  current: AIExecutionKind | 'upstream' | 'queue' | 'task'; label: string; detail?: string;
  steps: AIExecutionStep[]; inputs: CollaborationSource[]; outputs: CollaborationSource[]; legacy?: boolean;totalSteps?:number;nextOffset?:number;
}
export interface AIExecutionStepRequest extends CollaborationTaskKey { version: 1; leaseId: string; sequence: number; kind: AIExecutionKind; status: 'running' | 'completed'; message?: string; resources?: string[] }
declare module './commands.ts' { interface ApplicationCommandMap {
  'ai.execution.open@1':CommandContract<{sessionId:string}>;
  'ai.collaboration.step@1': CommandContract<AIExecutionStepRequest>;
} }
declare module './messages.ts' { interface ApplicationQueryMap {
  'ai.execution.state@1': MessageContract<{ sessionId: string; offset?: number }, AIExecutionView>;
} }

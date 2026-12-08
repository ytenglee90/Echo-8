import type { AIChatMessage, AIOperation, AIInlineReference, AIContextMode } from './ai.ts';

/** Additive session extension. Transcript originals and memory indexes are never replaced. */
export interface AIConversationCheckpoint {
  version: 1;
  sourceId: string;
  revision: number;
  through: number;
  summary: string;
  incomplete: boolean;
  createdAt: number;
}

export interface AIToolReceipt {
  id: string;
  name: string;
  status: 'queried' | 'pending' | 'applied' | 'failed' | 'cancelled';
  at: number;
  /** Safe status text only; never a copy of tool arguments or source bodies. */
  message: string;
  reviewId?: string;
}

export interface AIConversationTask {
  /** Safe independently versioned acceptance progress; no bodies or replayable commands. */
  goalAudit?: { version: 1; round: number; status: 'running' | 'waiting-review' | 'complete' | 'unknown' };
  /** Optional, independently versioned recovery aid. Never contains tool bodies or provider continuation. */
  agentCheckpoint?: AIConversationAgentCheckpoint;
  /** Preserve the original user goal when a resumed canvas turn adds reconciliation instructions. */
  resumeOriginalPrompt?: string;
  agentOptions?: import('./ai-agent.ts').AIAgentOptions;
  version: 1;
  sessionId: string;
  id: string;
  prompt: string;
  operation: AIOperation;
  status: 'running' | 'waiting-review' | 'completed' | 'interrupted' | 'failed';
  providerProfileId?: string;
  usageTaskId?: string;
  reviewId?: string;
  updatedAt: number;
  contextMode?: AIContextMode;
  memorySourceIds?: string[];
  references?: AIInlineReference[];
  selectionAtSend?: string[];
  modelAssisted?: boolean;
  admissionId?: string;
}

export interface AIConversationAgentCheckpoint {
  version: 1;
  runId: string;
  sequence: number;
  updatedAt: number;
  modelReportedPlan: Array<{ description: string; status: 'pending' | 'in_progress' | 'completed' }>;
  tools: Array<{ sequence: number; name: string; status: 'running' | 'accepted' | 'failed' | 'cancelled' }>;
  skills: Array<{ id: string; provider: string; revision: number }>;
  sources: Array<{ sourceId: string; revision: number; start: number; length: number }>;
  contextCompactions: number;
}

export interface AIConversationState {
  version: 1;
  transcriptRevision: number;
  checkpoint?: AIConversationCheckpoint;
  receipts: AIToolReceipt[];
  task?: AIConversationTask;
}

/** Request-local replay, never exported as a memory or project credential. */
export interface AIProviderContinuation {
  version: 1;
  reasoningContent: string;
}

export interface AIConversationRequestWindow {
  version: 1;
  sourceId: string;
  revision: number;
  start: number;
  text: string;
  firstMessage: number;
  messageCount: number;
  tokenBudget: number;
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.conversation.commit@1': CommandContract<{ id: string }, { committed: boolean }>;
    'ai.conversation.resume@1': CommandContract<{ sessionId: string }, { resumed: boolean }>;
  }
}

export type AIConversationReplay = AIChatMessage[];

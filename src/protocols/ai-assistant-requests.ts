/** Public owner request/state types; runtime validation stays with the owner. */
export interface AssistantIdPayload {
  assistantId?: string;
}

export type ContinueMemoryPayload = MemoryIdPayload & {
  assistantId: string;
};

export interface SessionIdPayload {
  sessionId: string;
}

export interface AssistantTogglePayload {
  assistantId: string;
  enabled: boolean;
}

export interface AssistantContextModePayload {
  assistantId: string;
  mode: import('./ai.ts').AIContextMode;
}

export interface AssistantMemoriesPayload {
  assistantId: string;
  sourceIds: string[];
}

export interface AssistantResourcePayload {
  assistantId: string;
  resourceId?: string;
}

export interface PreparationIdPayload {
  preparationId: string;
}

export interface PreparePayload {
  agentOptions?: import("./ai-agent.ts").AIAgentOptions;
  assistantId?: string;
  sessionId: string;
  prompt: string;
  operation: import('./ai.ts').AIOperation;
  providerProfileId?: string;
  webSearchEnabled?: boolean;
  promptTemplateId?: string;
  memorySourceIds?: string[];
  contextMode?: import('./ai.ts').AIContextMode;
  references?: import('./ai.ts').AIInlineReference[];
  autoStart?: boolean;
}

export interface GenerationCancelPayload {
  sessionId?: string;
}

export interface MemoryCandidateIdPayload {
  candidateId: string;
}

export interface MemoryCandidateExtractPayload {
  usageTaskId?: string;
  assistantId: string;
  sourceStart?: number;
  sourceLength?: number;
}

export interface MemoryIdPayload {
  sourceId: string;
}

export interface ImportMemoryFilesPayload {
  sources: import('./files.ts').FileReadWriteTarget[];
}

export interface CommitMemoryFileImportPayload {
  preparationId: string;
}

export interface LinkMemoryDirectoryPayload {
  directory: import('./files.ts').FileDirectoryTarget;
}

export type CommitMemoryRebuildPayload = MemoryIdPayload & {
  expectedSourceRevision: number;
  index: import('./ai.ts').AIMemoryIndexDraft;
};

export type RenameMemoryPayload = MemoryIdPayload & {
  title: string;
};

export type SetMemoryEnabledPayload = MemoryIdPayload & {
  enabled: boolean;
};

export interface PromptTemplateExportPayload {
  templateId: string;
  destination: import('./files.ts').FileSaveTarget;
}

export interface PromptTemplateIdPayload {
  templateId?: string;
}

export type AcceptProposalPayload = ProposalIdPayload & {
  target?: import('./ai.ts').AIProposalTarget;
};

export interface ProposalIdPayload {
  proposalId: string;
}

export interface SaveSessionPayload {
  sessionId?: string;
  automatic?: boolean;
}

export interface ComposerHeightPayload {
  assistantId?: string;
  height: number;
}

export type AssistantRectPayload = AssistantIdPayload & {
  rect: import('./floating.ts').FloatingPanelRect;
};

export type AssistantViewPayload = AssistantIdPayload & {
  view: import('./assistant-operations.ts').AIAssistantView;
};

export interface AICatalogSnapshot {
  sources: import('./ai.ts').AIContextSource[];
}

export interface AIAssistantState {
  open: boolean;
  rect: import('./floating.ts').FloatingPanelRect;
  composerHeight: number;
  view: import('./assistant-operations.ts').AIAssistantView;
  activeSessionId?: string;
  assistants: import('./assistant-operations.ts').AIAssistantInstanceState[];
  sessions: import('./ai.ts').AISessionRecord[];
  /** Suggestions remain inert until the user explicitly accepts one. */
  memoryCandidates: import('./ai.ts').AIMemoryCandidateRecord[];
  proposals: import('./ai.ts').AIProposalRecord[];
  responseDetails: AIResponseDetail[];
  lastMemoryUseBySession: Record<string, {
    sourceIds: string[];
    candidatesMatched: number;
    evidenceMemories: number;
    at: number;
  }>;
  /** Personal file-system link; the directory handle never enters the canvas document. */
  memoryFiles: {
    linked: boolean;
    directoryName?: string;
    writingSourceIds: string[];
    lastError?: string;
  };
  generationRuntimeBySession: Record<string, {
    state: 'preparing' | 'generating' | 'error';
    message: string;
    preparationId?: string;
    sequence: number;
    text: string;
    reasoning: string;
    batchProgress?: { completed: number; total: number; batches: number };
  }>;
  /** Runtime-only action for the most recent send; it never enters document or workspace persistence. */
  generationActionBySession: Record<string, AIGenerationAction>;
}

export interface AITranscriptSnapshot {
  sessionId: string;
  nodeId: string;
  revision: number;
  text: string;
  totalLength: number;
}

export interface AIResponseDetail {
  memoryRecall?: import('./ai.ts').AIPreparedContext['memoryTopicRecall'];
  retrieval?: Omit<import("./retrieval.ts").SemanticRetrievalResult, 'contributions'>;
  id: string;
  sessionId: string;
  turn: number;
  /** Optional provider reasoning shown separately from the answer. */
  reasoning?: string;
  /** Stable provenance for every numbered canvas citation used by this answer. */
  citations?: AIResponseCitation[];
  usage?: import("./ai.ts").AITokenUsage;
  createdAt: number;
}

export interface AIGenerationAction {
  kind: 'retry' | 'repeat';
  preparationId?: string;
  expiresAt: number;
}

export interface AIResponseCitation {
  ordinal: number;
  sourceId: string;
  title: string;
  kind: string;
  revision: number;
}

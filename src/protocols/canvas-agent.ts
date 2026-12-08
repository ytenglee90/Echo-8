import type { CanvasControlAdmission, CanvasControlPlan, CanvasControlTaskState } from './canvas-control.ts';

export interface CanvasAgentQuery {
  mode: 'state' | 'selection' | 'recent' | 'search' | 'all' | 'relations';
  query?: string;
  ids?: string[];
  cursor?: number;
}
export interface CanvasAgentNode {
  id: string;
  title: string;
  revision: number;
  nodeRevision: number;
  length: number;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  presentation: 'card' | 'text-box';
}
export interface CanvasAgentQueryResult {
  nodes: CanvasAgentNode[];
  groups: Array<{ id: string; title: string; members: string[]; revision: number }>;
  connections: Array<{ id: string; from: string; to: string; line: 'solid' | 'dashed'; label: string; revision: number }>;
  total: number;
  nextCursor?: number;
  selectedIds?: string[];
  recentIds?: string[];
  createdIds?: string[];
  pendingTask?: { goal: string; question: string };
  tasks?: CanvasControlTaskState;
  available: { nodes: boolean; groups: boolean; connections: boolean };
}
export interface CanvasAgentReadResult {
  id: string;
  revision: number;
  start: number;
  text: string;
  totalLength: number;
  nextStart?: number;
}
/** V2 locators contain no body; callers still range-read the current revision for evidence. */
export interface CanvasAgentQueryResultV2 extends CanvasAgentQueryResult {
  matches?: Array<{ id: string; revision: number; start: number; length: number }>;
}
export interface CanvasAgentSubmission {
  plan: CanvasControlPlan;
  focusIds?: string[];
  setting?: { kind: 'theme'; theme: 'light' | 'dark' } | { kind: 'background'; color: string };
  clarification?: boolean;
}
export interface CanvasRelativePlacement {
  nodeId: string;
  anchorId: string;
  side: 'above' | 'below' | 'left' | 'right';
  gap: number;
}
export interface CanvasAgentSubmissionV2 extends CanvasAgentSubmission {
  placements?: CanvasRelativePlacement[];
}
export interface CanvasControlVerification {
  status: 'verified' | 'mismatch' | 'unavailable';
  checked: number;
  mismatches: Array<{ index: number; field: 'exists' | 'metadata' | 'body' | 'members' | 'endpoints' }>;
}

/** Transient owner-bound verification; no text or memory migration. */
export interface CanvasGoalAudit {
  version: 1;
  admission: CanvasControlAdmission;
  bodyTargets: Array<{ id: string; revision: number; length: number; ranges?: Array<{start:number;length:number}> }>;
  /** Pre-commit metadata for preservation checks; contains no original bodies. */
  baseline?: Array<{id:string;title:string;revision:number;nodeRevision:number;x:number;y:number;length:number}>;
  /** Bounded pre-write fragments, labelled historical; never current-body evidence. */
  previousBodies?: Array<CanvasAgentReadResult & {reviewId:string}>;
}

declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'canvasControl.goalAudit@1': MessageContract<{ sessionId: string } & ({ close: true } | { close?: false; reviewId: string; preparationId: string }), CanvasGoalAudit | undefined>;
    'canvasControl.agentQuery@1': MessageContract<CanvasControlAdmission & { query: CanvasAgentQuery }, CanvasAgentQueryResult>;
    'canvasControl.agentQuery@2': MessageContract<CanvasControlAdmission & { query: CanvasAgentQuery }, CanvasAgentQueryResultV2>;
    'canvasControl.agentRead@1': MessageContract<CanvasControlAdmission & { id: string; start?: number; length?: number }, CanvasAgentReadResult>;
    'canvasControl.agentRead@2': MessageContract<CanvasControlAdmission & { id: string; start?: number; length?: number; maxTotalCharacters: 16000 | 32000 | 64000 }, CanvasAgentReadResult>;
    'canvasControl.agentPlan@1': MessageContract<CanvasControlAdmission & CanvasAgentSubmission, { text: string }>;
    'canvasControl.agentPlan@2': MessageContract<CanvasControlAdmission & CanvasAgentSubmissionV2, { text: string }>;
  }
}

import type { EventDeclaration,PatchOperation } from './state.ts';
export const MAX_CONTENT_UTF16_UNITS = 32 * 1024 * 1024;

export type ContentNodePresentation = 'card' | 'text-box';
export interface AssistantContentOrigin { version: 1; sessionId: string }
export function isAssistantContentOrigin(value: unknown): value is AssistantContentOrigin {
  if (!value || typeof value !== 'object') return false;
  const origin = value as Record<string, unknown>;
  return origin.version === 1 && typeof origin.sessionId === 'string' && origin.sessionId.length > 0 && origin.sessionId.length <= 200;
}

export interface ContentNodeResizeLimits {
  minWidth: number;
  /** Omission means no maximum width; providers may declare a finite limit. */
  maxWidth?: number;
  minHeight: number;
  maxHeight: number;
}

export interface ContentSummary {
  assistantOrigin?: AssistantContentOrigin;
  id: string;
  title: string;
  preview: string;
  x: number;
  y: number;
  width: number;
  height: number;
  titleColor: string;
  textColor: string;
  /** Absence means the ordinary card presentation. */
  presentation?: ContentNodePresentation;
  /** Active-presentation resize limits supplied by the content owner. */
  resizeLimits?: ContentNodeResizeLimits;
  revision: number;
  nodeRevision?: number;
  length: number;
}

/** Canvas documents are ordinary user nodes; system documents stay editable without entering the canvas catalog. */
export type ContentPlacement = 'canvas' | 'system';

export interface ContentCatalogRequest {
  sinceVersion?: number;
}

export interface ContentCatalogDelta {
  version: number;
  reset: boolean;
  summaries: ContentSummary[];
  removedIds: string[];
}

export interface ContentCatalogInvalidation {
  version: number;
  geometry?: boolean;
}

/** content.read@1 offsets and lengths count UTF-16 code units in the raw text. */
export interface ContentReadRequest {
  nodeId: string;
  start?: number;
  /** Defaults to 64 Ki units. A single read returns at most 256 Ki units. */
  length?: number;
}

export interface ContentReadResult {
  nodeId: string;
  /** The requested offset (default 0). Only the slice is clamped to the document. */
  start: number;
  text: string;
  totalLength: number;
  revision: number;
}

export interface ContentMetricsRequest {
  nodeIds: string[];
}

export interface ContentSummariesRequest {
  nodeIds: string[];
}

export interface ContentMetricsSnapshot {
  nodeCount: number;
  utf16Units: number;
}

export interface ContentNodeMetrics {
  nodeId: string;
  revision: number;
  utf16Units: number;
  graphemes: number;
  nonWhitespaceGraphemes: number;
}

/** Exact, Unicode-aware metrics for a bounded set of known text-node IDs. */
export interface ContentMetricsSnapshotV2 extends ContentMetricsSnapshot {
  graphemes: number;
  nonWhitespaceGraphemes: number;
  byNode: Record<string, ContentNodeMetrics>;
}

export interface ContentNodeMetricsV3 extends ContentNodeMetrics {
  /** Chinese writing characters plus contiguous non-East-Asian word/number runs. */
  writingUnits: number;
}

/** Exact editor writing metrics without changing the established character-count contract. */
export interface ContentMetricsSnapshotV3 extends ContentMetricsSnapshotV2 {
  writingUnits: number;
  byNode: Record<string, ContentNodeMetricsV3>;
}

/** Readable Markdown text counts; utf16Units continues to describe raw storage. */
export interface ContentMetricsSnapshotV4 extends ContentMetricsSnapshotV3 {
  projection: 'markdown-text@1';
}
declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'content.metrics@4': import('./messages.ts').MessageContract<ContentMetricsRequest, ContentMetricsSnapshotV4>;
  }
}

export interface NodePosition {
  id: string;
  x: number;
  y: number;
  /** Optional geometry/entity revision captured by a shared selection move. */
  expectedRevision?: number;
}

export interface ContentMovePlanRequest {
  positions: NodePosition[];
}

export interface ContentMovePlan {
  positions: NodePosition[];
  patches: PatchOperation[];
  events?: EventDeclaration[];
}

/** Owner-planned attachments composed into the same node movement transaction. */
export interface ContentMoveAttachmentsRequest extends ContentMovePlanRequest {
  nodes: Array<Pick<ContentSummary, 'id' | 'x' | 'y' | 'width' | 'height' | 'presentation'>>;
}
export interface ContentMoveAttachmentsPlan { patches: PatchOperation[]; events?: EventDeclaration[] }
declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'content.moveAttachmentsPlan@1': import('./messages.ts').MessageContract<ContentMoveAttachmentsRequest, ContentMoveAttachmentsPlan>;
  }
}

export interface ContentRenamePlanRequest {
  nodeId: string;
  title: string;
  expectedNodeRevision?: number;
  /** Titles already reserved by the caller's not-yet-committed compound plan. */
  reservedTitles?: string[];
}

export interface ContentRenamePlan {
  nodeId: string;
  nodeRevision: number;
  resolvedTitle: string;
  patches: PatchOperation[];
  events?: EventDeclaration[];
}

export interface ContentCreatePlanRequest {
  assistantOrigin?: AssistantContentOrigin;
  title: string;
  body?: string;
  /** Bounded source windows; mutually exclusive with body. They are stored without joining. */
  bodyChunks?: readonly string[];
  x?: number;
  y?: number;
  /** Keeps infrastructure nodes out of automatic AI retrieval while preserving explicit access. */
  automaticContext?: boolean;
  /** Defaults to canvas. System documents remain addressable by id but are omitted from canvas-facing catalogs. */
  placement?: ContentPlacement;
  /** Titles already planned in the caller's not-yet-committed batch. */
  reservedTitles?: string[];
}

export interface CreateTextNodeRequest extends Omit<ContentCreatePlanRequest, 'title'> {
  title?: string;
  width?: number;
  height?: number;
  history?: boolean;
}

export function isCreateTextNodeRequest(value: unknown): value is CreateTextNodeRequest | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  return (input.title === undefined || typeof input.title === 'string') &&
    (input.body === undefined || typeof input.body === 'string') &&
    (input.bodyChunks === undefined || input.body === undefined && Array.isArray(input.bodyChunks) &&
      input.bodyChunks.every(chunk => typeof chunk === 'string' && chunk.length <= 256 * 1024)) &&
    ['x', 'y', 'width', 'height'].every(key => input[key] === undefined || typeof input[key] === 'number' && Number.isFinite(input[key])) &&
    ['automaticContext', 'history'].every(key => input[key] === undefined || typeof input[key] === 'boolean') &&
    (input.placement === undefined || input.placement === 'canvas' || input.placement === 'system') &&
    (input.assistantOrigin === undefined || isAssistantContentOrigin(input.assistantOrigin));
}

export interface ContentPlacementPlanRequest {
  nodeId: string;
  placement: ContentPlacement;
}

export interface ContentClonePlanRequest {
  sourceId: string;
  expectedRevision: number;
  title: string;
  x?: number;
  y?: number;
}

/** Creates an ordinary canvas copy from any readable text document, including system-owned documents. */
export interface ContentMaterializeCopyRequest {
  sourceId: string;
  title?: string;
  x: number;
  y: number;
}

export interface ContentAppendPlanRequest {
  assistantOrigin?: AssistantContentOrigin;
  nodeId: string;
  text: string;
  expectedRevision: number;
}

export interface ContentDeltaPlanRequest {
  assistantOrigin?: AssistantContentOrigin;
  nodeId: string;
  start: number;
  deleteCount: number;
  insert: string;
  expectedRevision: number;
}

export interface ContentMutationPlan {
  nodeId: string;
  revision: number;
  length: number;
  resolvedTitle?: string;
  geometry?: { x: number; y: number; width: number; height: number };
  patches: PatchOperation[];
  events?: EventDeclaration[];
}

/** Creation always returns the authoritative unique title. */
export interface ContentCreationPlan extends ContentMutationPlan { resolvedTitle: string }

export interface ContentStorageInfoRequest {
  nodeId: string;
}

export interface ContentStorageInfo {
  nodeId: string;
  revision: number;
  length: number;
  storageVersion: 2;
  chunkSize: number;
  chunkCount: number;
  largestChunk: number;
}

export interface ContentReferenceDropZone {
  owner: string;
  active: boolean;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface ContentReferenceDragPreview {
  sourceId?: string;
  /** Ordered reference batch; absent for compatible single-source publishers. */
  sourceIds?: string[];
  targetOwner?: string;
  overTarget?: boolean;
  clear?: boolean;
}

export interface ContentReferenceDrop {
  sourceId: string;
  /** Primary source first, followed by the other dragged selected sources. */
  sourceIds?: string[];
  targetOwner: string;
}

export interface SetNodePresentationRequest {
  id: string;
  presentation: ContentNodePresentation;
  expectedRevision?: number;
}

export interface SetNodePresentationResult {
  presentation: ContentNodePresentation;
  width: number;
  height: number;
  revision: number;
}

export interface ToggleSelectedNodePresentationResult {
  changed: number;
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'node.create': CommandContract<CreateTextNodeRequest | undefined, { id: string }>;
    'node.seed': CommandContract<CreateTextNodeRequest | undefined, { id: string }>;
    'node.presentation.set': CommandContract<SetNodePresentationRequest, SetNodePresentationResult>;
    'node.toggleSelectedPresentation': CommandContract<undefined, ToggleSelectedNodePresentationResult>;
  }
}

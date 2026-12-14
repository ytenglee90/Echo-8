import type { EventDeclaration, PatchOperation } from './state.ts';

export type SearchScope = 'current' | 'canvas';
export type SearchField = 'title' | 'body';

export interface ContentSearchRequest {
  query: string;
  nodeIds?: string[];
  matchCase: boolean;
  wholeWord: boolean;
  maxResults: number;
}

export interface SearchHit {
  nodeId: string;
  title: string;
  /** Version-one hits omit this field and always refer to body text. */
  field?: SearchField;
  start: number;
  length: number;
  matchedText: string;
  preview: string;
  revision: number;
}

export interface SearchHitV2 extends SearchHit {
  field: SearchField;
}

export interface ContentSearchResult {
  hits: SearchHit[];
  scannedNodes: number;
  truncated: boolean;
}

/**
 * Title-and-body search result. Title offsets are bound to the exact `title`
 * snapshot carried by each hit; the entity revision is informative because
 * unrelated body, geometry, and appearance edits may advance it too.
 */
export interface ContentSearchResultV2 extends Omit<ContentSearchResult, 'hits'> {
  hits: SearchHitV2[];
}

export interface SearchRequest {
  query: string;
  scope: SearchScope;
  matchCase: boolean;
  wholeWord: boolean;
}

export interface SearchQueryPreview extends Omit<SearchRequest, 'scope'> {
  composing: boolean;
}

export interface SearchResult extends ContentSearchResultV2 {
  requestId: string;
  query: string;
  scope: SearchScope;
}

export interface SearchStatus {
  requestId?: string;
  state: 'idle' | 'running' | 'ready' | 'error' | 'replaced';
  message?: string;
}

export interface SearchOperationReference {
  requestId: string;
  taskId: string;
}

/** Caller-scoped metadata for one search; never includes source text or matching passages. */
export interface SearchOperationReceipt extends SearchOperationReference {
  version: 1;
  state: 'running' | 'ready' | 'failed' | 'cancelled' | 'invalidated';
  count?: number;
  truncated?: boolean;
}

declare module './messages.ts' {
  interface ApplicationQueryMap {
    'search.operationResult@1': MessageContract<SearchOperationReference, SearchOperationReceipt | undefined>;
  }
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'search.cancelOperation@1': CommandContract<SearchOperationReference, { requested: boolean }>;
  }
}

export interface SearchNavigationSignal {
  nodeId: string;
  index: number;
  total: number;
  scope: 'selection' | 'canvas';
  scopeNodeCount: number;
}

/** Ephemeral exact match presented by the canvas owner during previous/next navigation. */
export interface SearchMatchPreview {
  nodeId?: string;
  field?: SearchField;
  start?: number;
  length?: number;
  clear?: boolean;
}

export interface ContentReplaceRequest {
  hits: SearchHit[];
  replacement: string;
}

export interface SearchReplaceTargetsRequest {
  /** Identifies the authoritative result set currently owned by the search plugin. */
  requestId: string;
  replacement: string;
  /** Exact highlighted hit. It takes precedence over selected nodes and the canvas fallback. */
  currentHit?: SearchHit;
}

export interface ContentReplacePlan {
  patches: PatchOperation[];
  events?: EventDeclaration[];
  replaced: number;
  affectedNodes: number;
}

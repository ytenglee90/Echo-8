import type { AnnotationClipboardItem } from './annotations.ts';
import type { CommandContract } from './commands.ts';
import type { TextDocumentFormat } from './formatting.ts';
import type { OperationReference } from './operations.ts';

export const EDITOR_OPEN_REQUESTED_EVENT = 'editor.open.requested';

export type EditorOpenMode = 'replace' | 'add';

export const EDITOR_MARKDOWN_ACTIONS = [
  'heading-1', 'heading-2', 'heading-3', 'heading-4', 'heading-5', 'heading-6',
  'bold', 'italic', 'strike', 'quote', 'unordered-list', 'ordered-list', 'task-list',
  'link', 'code', 'code-block', 'divider', 'preview',
] as const;
export type EditorMarkdownAction = typeof EDITOR_MARKDOWN_ACTIONS[number];
export type EditorMarkdownFormatAction = Exclude<EditorMarkdownAction, 'preview'>;
export type EditorMarkdownShortcutCommand = `editor.markdown.${EditorMarkdownFormatAction}@1`;
type EditorMarkdownShortcutCommands = { [K in EditorMarkdownShortcutCommand]: CommandContract<undefined, boolean> };
export interface EditorMarkdownRequest {
  id?: string;
  action: EditorMarkdownAction;
}
export interface EditorMarkdownIntent extends EditorMarkdownRequest {
  id: string;
  /** Exactly one mounted view owns an intent, including during immersive writing. */
  immersive: boolean;
}


export interface EditorOpenRequest {
  id: string;
  /** Ordinary entry points replace the dock; explicit additive entry points preserve it. */
  mode?: EditorOpenMode;
  /** Optional body range revealed by the same workspace operation that opens the pane. */
  reveal?: {
    start: number;
    end: number;
    revision?: number;
  };
}

export interface EditorOpenResult {
  status: 'opened' | 'activated' | 'replaced' | 'limit';
  openPanes: string[];
}

export interface EditorOpenOperation extends OperationReference {
  version: 1;
  targetId: string;
  state: 'waiting' | 'opened' | 'cancelled' | 'superseded' | 'expired';
}

declare module './commands.ts' {
  interface ApplicationCommandMap extends EditorMarkdownShortcutCommands {
    'editor.markdown@1': CommandContract<EditorMarkdownRequest, boolean>;
    'editor.openTracked@1': CommandContract<EditorOpenRequest, EditorOpenOperation>;
    'editor.cancelOpen@1': CommandContract<OperationReference, { requested: boolean }>;
  }
}
declare module './messages.ts' {
  interface ApplicationQueryMap {
    'editor.openResult@1': import('./messages.ts').MessageContract<OperationReference, EditorOpenOperation | undefined>;
  }
}

export interface EditorOpenRequested {
  id: string;
  reason?: string;
  mode?: EditorOpenMode;
}

export type WritingActivityKind = 'insert' | 'composition' | 'delete' | 'paste' | 'replace' | 'move';

export interface EditorRevealRequest {
  id: string;
  start: number;
  end: number;
  revision?: number;
  requestId: string;
}

export interface EditorContextSnapshot {
  openPanes: string[];
  activePane?: string;
  immersivePane?: string;
}

export interface EditorSelectionSnapshot {
  id: string;
  start: number;
  end: number;
  focused?: boolean;
  /** Viewport coordinate captured by the editor that owns the caret/selection. */
  screenAnchor?: { x: number; y: number };
}

export interface EditorDocumentInvalidation {
  all?: boolean;
  /** New document incarnation, distinct from undo/redo invalidation. Runtime only. */
  replaced?: boolean;
  content?: Array<{ id: string; revision?: number }>;
  formatting?: Array<{ id: string; revision?: number }>;
  metadataIds?: string[];
}

export interface EditorPaneState {
  openPanes: string[];
  activePane?: string;
  pendingPane?: string;
  revealRequest?: EditorRevealRequest;
  dockWidth: number;
  immersivePane?: string;
  paneRecency: Record<string, number>;
  paneWindows: Record<string, number>;
  paneRatios: Record<string, number>;
}

export interface WritingActivityRequest {
  nodeId: string;
  kind: WritingActivityKind;
  insertedText: string;
  deletedText: string;
}

export interface WritingMetricsSnapshot {
  nodeId: string;
  startedAt: number;
  lastActivityAt: number;
  activeMs: number;
  typedGraphemes: number;
  deletedGraphemes: number;
  pastedUtf16Units: number;
  idleTimeoutMs: number;
}

export interface EditorMetricsSnapshot {
  runtimeSessionId: string;
  byNode: Record<string, WritingMetricsSnapshot>;
}

export interface EditorMetricsRequest {
  nodeIds: string[];
}

export type EditorSteppedFormatKey =
  | 'fontSize'
  | 'fontWeight'
  | 'lineHeight'
  | 'letterSpacing'
  | 'firstLineIndent'
  | 'paragraphSpacing';

export interface EditorFormatStepRequest {
  id: string;
  property: EditorSteppedFormatKey;
  direction: -1 | 1;
}

export interface ApplyContentDeltaRequest {
  nodeId: string;
  start: number;
  deleteCount: number;
  insert: string;
  expectedRevision?: number;
  typingSessionId?: string;
  inheritFormat?: TextDocumentFormat;
  /** Portable point annotations cloned into the inserted text range. */
  annotationCopies?: AnnotationClipboardItem[];
}

export interface ApplyContentDeltaResult {
  revision: number;
  length: number;
  formatRevision?: number;
}

export interface MoveContentRangeRequest {
  nodeId: string;
  start: number;
  end: number;
  /** Destination offset in the pre-move document. */
  target: number;
  expectedRevision?: number;
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'editor.clearFormat': CommandContract<{ id?: string } | undefined, boolean>;
    'editor.open': CommandContract<EditorOpenRequest, EditorOpenResult>;
    'editor.closeAll': CommandContract<undefined, boolean>;
    'editor.closeActive': CommandContract<undefined, boolean>;
    'editor.toggleImmersive': CommandContract<undefined, boolean>;
    'content.applyDelta': CommandContract<ApplyContentDeltaRequest, ApplyContentDeltaResult>;
    'content.moveRange': CommandContract<MoveContentRangeRequest, ApplyContentDeltaResult>;
  }
}

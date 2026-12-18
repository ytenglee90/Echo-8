import type { OperationReference } from './operations.ts';
import type { DomainSnapshot,PatchOperation } from './state.ts';

export const PROJECT_KIND = 'echo-8-project' as const;
export const PROJECT_FORMAT_VERSION = 2 as const;
export const PROJECT_FILE_EXTENSION = '.e8' as const;
/** Compact project exports are gzip-compressed NDJSON snapshots. */
export const PROJECT_MEDIA_TYPE = 'application/x-echo-8-canvas+gzip' as const;
/** Opens a user-confirmed writable directory, preferring the current book's location. */
export const PROJECT_RELATED_DIRECTORY_CAPABILITY = 'file.chooseDirectoryNearProject@1' as const;
export const PROJECT_OPEN_ACCEPT = PROJECT_FILE_EXTENSION;

export function isEcho8ProjectFile(file: { name?: string }): boolean {
  return file.name?.toLowerCase().endsWith(PROJECT_FILE_EXTENSION) === true;
}

/** Produces a bounded cross-platform filename stem without changing document data. */
export function safeLocalFilename(value: string, fallback = '未命名节点'): string {
  const sanitized = (value.trim() || fallback)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_')
    .replace(/[. ]+$/gu, '')
    .slice(0, 120) || fallback;
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(sanitized)
    ? `_${sanitized}`
    : sanitized;
}

export interface ProjectPluginDescriptor {
  id: string;
  version: string;
  dataVersion: number;
  namespaces: string[];
  available: boolean;
}

export interface ProjectHistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  forward: PatchOperation[];
  inverse: PatchOperation[];
  mergeKey?: string;
  mergeWindowMs?: number;
}

export interface ProjectHistorySnapshot {
  undo: ProjectHistoryEntry[];
  redo: ProjectHistoryEntry[];
}

export interface ProjectSource {
  document: DomainSnapshot;
  plugins: ProjectPluginDescriptor[];
  /** Current runtime identity, excluded from the serialized book. */
  identity?: { version: 1; epoch: number };
}

export interface DocumentRevisionSnapshot {
  revision: number;
  /** Runtime-only identity; content revisions may repeat when an older document is opened. */
  identity?: {version:1;epoch:number};
}

/** Sent only after a native book writer has closed successfully. No file handles or text. */
export const FILE_DOCUMENT_WRITTEN = 'file.document.written@1';
export type FileDocumentWritten = DocumentRevisionSnapshot & { identity: { version: 1; epoch: number } };

/** Ephemeral owner veto before any document replacement; contains no draft body. */
export interface DocumentReplaceGuardV1 { version: 1; blocked: boolean; message?: string }
declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'document.replaceGuard@1': import('./messages.ts').MessageContract<undefined, DocumentReplaceGuardV1>;
  }
}

export interface FileRuntimeState {
  open: boolean;
  savedDocumentRevision?: number;
  hasProjectDestination: boolean;
  /** A hosted cloud book is the active primary save target. */
  cloudProjectActive: boolean;
  saveLocationRequired: boolean;
  pendingOpenName?: string;
  pendingOpen?: {
    kind: 'picker' | 'file';
    phase: 'needs-decision' | 'ready-to-choose';
    fileName?: string;
  };
}

export interface ProjectOpenRequestResult {
  openPicker: boolean;
}

export interface FileOpenOperation extends OperationReference {
  version: 1;
  state: 'waiting' | 'opening' | 'opened' | 'failed' | 'cancelled' | 'superseded' | 'expired';
  taskId?: string;
  message?: string;
}

declare module './messages.ts' {
  interface ApplicationQueryMap {
    'file.openResult@1': import('./messages.ts').MessageContract<OperationReference, FileOpenOperation | undefined>;
  }
}

export interface PendingProjectOpenProceedResult {
  openPicker: boolean;
  authorizationId?: string;
  openedDroppedFile?: boolean;
}

/** A file explicitly selected from the book-library switching surface. */
export interface LibraryProjectOpenPayload {
  file: Blob & { name?: string };
  destination?: FileSaveTarget;
}

export interface ProjectManifest {
  type: 'manifest';
  kind: typeof PROJECT_KIND;
  formatVersion: typeof PROJECT_FORMAT_VERSION;
  coreVersion: '0.1.0';
  savedAt: number;
  documentRevision: number;
  /** Undo history stays in this browser's recovery store, never in shared books. */
  historyMode: 'none';
  plugins: ProjectPluginDescriptor[];
}


export interface ProjectFooterV1 {
  type: 'footer';
  algorithm: 'crc32';
  checksum: string;
  entryCount: number;
}

export interface ProjectOpenPayload {
  manifest: ProjectManifest;
  document: DomainSnapshot;
  history: ProjectHistorySnapshot;
  /** Identifies the coordinator that requested this exclusive replacement. */
  origin?: 'file' | 'cloud' | 'new' | 'recovery' | 'external';
}

/** Rechecks the admitted source at the serialized replacement boundary. */
export interface CheckedProjectOpenPayload extends ProjectOpenPayload {
  expectedCurrent: DocumentRevisionSnapshot & { identity: { version: 1; epoch: number } };
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'system.document.replaceChecked@1': CommandContract<CheckedProjectOpenPayload, { id: string }>;
  }
}

export interface RecoveryPointSummary {
  id: string;
  label: string;
  createdAt: number;
  documentRevision: number;
  recordCount: number;
}

export interface RecoveryPreview {
  id: string;
  label: string;
  createdAt: number;
  currentDocumentRevision: number;
  targetDocumentRevision: number;
  currentRecordCount: number;
  targetRecordCount: number;
  currentNamespaceCount: number;
  targetNamespaceCount: number;
  targetUndoEntries: number;
  targetRedoEntries: number;
  targetPluginCount: number;
}

export interface PersistenceSnapshot {
  state: 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'memory-only';
  lastSavedAt?: number;
  checkpointAt?: number;
  error?: string;
  journalEntries: number;
  recoveryPoints: number;
  autosaveIntervalMs: number;
  checkpointPerformance?: CheckpointPerformanceSnapshot;
}

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'file.saveLocalCopy@1': CommandContract<undefined, { taskId: string }>;
    'file.cancelOperation@1': CommandContract<{ taskId: string }, { requested: boolean }>;
    'system.document.new': CommandContract<undefined, { id: string }>;
    'file.saveLocal@1': CommandContract<undefined, { taskId: string }>;
    'file.saveProjectAs': CommandContract<undefined, import('./commands.ts').CommandResult<'file.saveProject'>>;
    'file.chooseOpenProject': CommandContract<undefined, ProjectOpenRequestResult>;
    'file.beginOpen@1': CommandContract<undefined, FileOpenOperation>;
    'file.cancelOpen@1': CommandContract<OperationReference, { requested: boolean }>;
    'file.openProjectFromLibrary': CommandContract<LibraryProjectOpenPayload, { taskId: string }>;
    'file.requestOpenProject': CommandContract<undefined, ProjectOpenRequestResult>;
    'file.proceedPendingOpen': CommandContract<
      { authorizationId?: string } | undefined,
      PendingProjectOpenProceedResult
    >;
    'system.persistence.checkpoint': CommandContract<{ label?: string } | undefined, RecoveryPointSummary>;
    'system.persistence.setAutosaveInterval': CommandContract<{ intervalMs: number }, PersistenceSnapshot>;
  }
}

export interface LocalFileTaskResult {
  taskId: string;
  state: 'running' | 'ready' | 'error' | 'cancelled';
  message?: string;
}

declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'execution.lease@1': MessageContract<{action:'acquire'|'check'|'release';key:string;id?:string},boolean|{version:1;id:string;scope:'origin'|'process';release:()=>Promise<void>}>;
    'persistence.barrier@1': MessageContract<undefined,{version:1;mode:'journal'|'session';revision:number;restoresSession:boolean}>;
    'file.operationResult@1': MessageContract<{ taskId: string }, LocalFileTaskResult | undefined>;
  }
}

export interface CheckpointPerformanceSnapshot {
  measuredAt: number;
  durationMs: number;
  prepareMs: number;
  longestMainThreadBlockMs: number;
  usedWorker: boolean;
}

export const AUTOSAVE_DISABLED_INTERVAL_MS = 0;
export const AUTOSAVE_REALTIME_INTERVAL_MS = 1_000;
export const DEFAULT_AUTOSAVE_INTERVAL_MS = 60_000;

export const AUTOSAVE_INTERVAL_OPTIONS = [
  AUTOSAVE_REALTIME_INTERVAL_MS,
  30_000,
  DEFAULT_AUTOSAVE_INTERVAL_MS,
  120_000,
  300_000,
  600_000,
  1_800_000,
  AUTOSAVE_DISABLED_INTERVAL_MS,
] as const;

export interface FileArtifact {
  filename: string;
  mimeType: string;
  blob: Blob;
}

export interface FileWritableTarget {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface FileSaveTarget {
  name: string;
  createWritable(): Promise<FileWritableTarget>;
  /** Proves file identity across separately obtained native handles. Never compare names. */
  isSameEntry?(other: FileSaveTarget): Promise<boolean>;
  /** Native file handles support reading; write-only test/download adapters may omit it. */
  getFile?(): Promise<File>;
  /** Supported by newer native file-system handles; absent in fallback/download adapters. */
  move?(name: string): Promise<void>;
  /** Persisted handles must be checked without prompting before background reuse. */
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export interface FileReadWriteTarget extends FileSaveTarget {
  getFile(): Promise<File>;
}

export interface FileDirectoryTarget {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSaveTarget>;
  /** Required only by protocols that own a nested directory tree. */
  getDirectoryHandle?(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileDirectoryTarget>;
  /** Optional in non-browser adapters; native FileSystemDirectoryHandle supports it. */
  removeEntry?(name: string): Promise<void>;
  /** Native handles can prove that a newly selected directory is the previously bound one. */
  isSameEntry?(other: FileDirectoryTarget): Promise<boolean>;
  /** Checking must not request permission during application startup. */
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export interface FileOperationStatus {
  operation: 'project-save' | 'project-open' | 'text-export' | 'word-export' | 'document-import' | 'recovery';
  state: 'running' | 'ready' | 'error';
  message: string;
  progress?: number;
}

export type TextExportScope = 'current' | 'canvas';

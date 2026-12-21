/** Public owner request/state types; runtime validation stays with the owner. */
export interface CommitImportedDocumentsPayload {
  documents: ImportedDocumentInput[];
}

export type ExportTextPayload = ExportCurrentTextPayload | ExportCanvasTextPayload;

export interface ExportWordPayload {
  scope: 'current';
  nodeId?: string;
  destination?: import('./files.ts').FileSaveTarget;
}

export interface ImportDocumentsPayload {
  files: Array<Blob & { name?: string }>;
  x: number;
  y: number;
}

export interface OpenProjectPayload {
  file: Blob & { name?: string };
  /** Native handles are retained so automatic saves can overwrite an opened book. */
  destination?: import('./files.ts').FileSaveTarget;
  authorizationId?: string;
}

export interface SaveAndOpenPendingPayload {
  destination?: import('./files.ts').FileSaveTarget;
}

export interface SaveProjectPayload {
  destination?: import('./files.ts').FileSaveTarget;
  /** A copy is exported locally without replacing the current cloud/local save target. */
  mode?: 'current' | 'copy';
}

export interface ImportedDocumentInput {
  title: string;
  body: string;
  x: number;
  y: number;
}

export interface ExportCurrentTextPayload {
  scope: 'current';
  nodeId?: string;
  destination?: import('./files.ts').FileSaveTarget;
}

export interface ExportCanvasTextPayload {
  scope: 'canvas';
  directory?: import('./files.ts').FileDirectoryTarget;
}

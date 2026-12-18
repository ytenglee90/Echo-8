/** Public owner request/state types; runtime validation stays with the owner. */
export interface MoveManyPayload {
  positions: import('./content.ts').NodePosition[];
}

export interface RenameNodePayload {
  id: string;
  title: string;
}

export interface ResetNodeSizePayload {
  id: string;
}

export interface ResizeNodePayload {
  id: string;
  width: number;
  height: number;
  expectedRevision?: number;
}

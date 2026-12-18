export type LocalBufferValue = null | boolean | number | string | LocalBufferValue[] | { [key: string]: LocalBufferValue };
export interface LocalBufferWrite {
  key: string;
  format: string;
  value: LocalBufferValue;
}
export interface LocalBufferRecord extends LocalBufferWrite {
  version: 1;
  token: string;
  updatedAt: number;
}
export interface LocalBufferReceipt { token: string; durable: boolean; superseded?: boolean }

/** Owner-scoped local input buffers. They are excluded from document/history/cloud exports. */
export interface LocalBufferPortV1 {
  readonly version: 1;
  list(): Promise<LocalBufferRecord[]>;
  read(key: string): Promise<LocalBufferRecord | undefined>;
  write(value: LocalBufferWrite): Promise<LocalBufferReceipt>;
  replace(value: LocalBufferWrite, expectedToken: string): Promise<LocalBufferReceipt>;
  /** Atomic compare-and-delete; a newer writer's token must survive. */
  remove(key: string, expectedToken: string): Promise<boolean>;
}

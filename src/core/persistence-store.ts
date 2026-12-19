/** Version 1 storage boundary. Keys and cloned values never expose native transactions.
 * Host objects are adapter-specific: unsupported values must reject, never silently lose data. */
export type PersistenceStoreName = 'snapshots' | 'journal' | 'recovery' | 'meta' | 'contentChunks' | 'personalAssets' | 'buffers';
export type PersistenceKey = string | number;
export type PersistenceWrite =
  | { store: PersistenceStoreName; type: 'put'; key: PersistenceKey; value: unknown }
  | { store: PersistenceStoreName; type: 'delete'; key: PersistenceKey }
  | { store: PersistenceStoreName; type: 'clear' };
export interface PersistenceStoreV1 {
  readonly version: 1;
  /** All writes resolve after atomic durable commit; failed writes leave every store unchanged. */
  write(operations: readonly PersistenceWrite[], signal?: AbortSignal): Promise<void>;
  read<T>(store: PersistenceStoreName, key: PersistenceKey): Promise<T | undefined>;
  all<T>(store: PersistenceStoreName): Promise<T[]>;
  keys(store: PersistenceStoreName): Promise<PersistenceKey[]>;
  count(store: PersistenceStoreName): Promise<number>;
  /** Bounded iteration, one isolated value at a time; returning false stops the cursor. */
  scan<T>(store: PersistenceStoreName, visit: (value: T, key: PersistenceKey) => boolean | void,
    options?: { before?: string; reverse?: boolean }): Promise<void>;
  removeWhere<T>(store: PersistenceStoreName, predicate: (value: T, key: PersistenceKey) => boolean): Promise<number>;
  /** Atomic single-record compare-and-replace; the predicate runs inside the write transaction. */
  replace<T>(store: PersistenceStoreName, key: PersistenceKey, value: T, accept: (current: T | undefined) => boolean): Promise<boolean>;
  /** Stop accepting work, finish admitted work, then release the connection. */
  close(): void | Promise<void>;
}
export type PersistenceStoreFactory = () => Promise<PersistenceStoreV1 | undefined>;

export function assertPersistenceStore(value: PersistenceStoreV1): void {
  if (value.version !== 1 || ['write', 'read', 'all', 'keys', 'count', 'scan', 'removeWhere', 'replace', 'close']
    .some(key => typeof Reflect.get(value, key) !== 'function')) throw new Error('Unsupported persistence store contract');
}

import { DatabaseSync } from 'node:sqlite';
import { deserialize,serialize } from 'node:v8';
import type { PersistenceKey,PersistenceStoreName,PersistenceStoreV1,PersistenceWrite } from '../core/persistence-store.ts';

const stores = new Set<PersistenceStoreName>(['snapshots', 'journal', 'recovery', 'meta', 'contentChunks', 'personalAssets', 'buffers']);

function encodeValue(value: unknown): Uint8Array {
  const cloned: unknown = structuredClone(value);
  const visited = new Set<object>();
  const visit = (item: unknown): void => {
    if (!item || typeof item !== 'object' || visited.has(item)) return;
    visited.add(item);
    if (item instanceof Map) { for (const [key, value] of item) { visit(key); visit(value); } return; }
    if (item instanceof Set) { for (const value of item) visit(value); return; }
    const tag = Object.prototype.toString.call(item);
    if (['[object Date]', '[object RegExp]', '[object ArrayBuffer]'].includes(tag) || ArrayBuffer.isView(item)) return;
    if (tag === '[object Error]') { visit((item as Error).cause); return; }
    if (Array.isArray(item) || Object.getPrototypeOf(item) === Object.prototype || Object.getPrototypeOf(item) === null) {
      for (const value of Object.values(item)) visit(value);
      return;
    }
    // V8 silently turns Blob and some host objects into {}. Reject before SQL admission.
    throw new DOMException('Unsupported persistent host value: ' + tag, 'DataCloneError');
  };
  visit(cloned);
  return serialize(cloned);
}

/** Node hosts can replace IndexedDB without changing checkpoint/journal algorithms. */
export function openSQLitePersistenceStore(filename: string): PersistenceStoreV1 {
  const database = new DatabaseSync(filename);
  database.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS echo8_storage_meta (version INTEGER NOT NULL);
    INSERT INTO echo8_storage_meta SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM echo8_storage_meta);
    CREATE TABLE IF NOT EXISTS echo8_storage (
      store TEXT NOT NULL, key_id TEXT NOT NULL, key_kind INTEGER NOT NULL,
      key_number REAL, key_sort BLOB, key_value BLOB NOT NULL, value BLOB NOT NULL,
      PRIMARY KEY(store, key_id));`);
  const version = database.prepare('SELECT version FROM echo8_storage_meta').get() as { version: number };
  if (version.version !== 1) { database.close(); throw new Error('Unsupported SQLite persistence version'); }
  let closing = false;
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(run: () => T | Promise<T>): Promise<T> => {
    if (closing) return Promise.reject(new Error('Persistence store is closed'));
    const next = tail.then(run);
    tail = next.catch(() => undefined);
    return next;
  };
  const checkedStore = (store: PersistenceStoreName) => { if (!stores.has(store)) throw new Error('Unknown persistence store'); return store; };
  const keyParts = (key: PersistenceKey) => {
    if (typeof key !== 'string' && (typeof key !== 'number' || !Number.isFinite(key))) throw new Error('Invalid persistence key');
    return {
      id: JSON.stringify([typeof key, key]), kind: typeof key === 'number' ? 0 : 1,
      number: typeof key === 'number' ? key : null,
      sort: typeof key === 'string' ? Buffer.from(key, 'utf16le').swap16() : null, value: serialize(key)
    };
  };
  const abort = (signal?: AbortSignal) => { if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError'); };
  const rows = function* (store: PersistenceStoreName, options?: { before?: string; reverse?: boolean }) {
    const direction = options?.reverse ? 'DESC' : 'ASC';
    const before = options?.before === undefined ? undefined : keyParts(options.before).sort;
    const statement = database.prepare(`SELECT key_value, value FROM echo8_storage WHERE store=? ${before ? 'AND (key_kind=0 OR key_sort < ?)' : ''}
      ORDER BY key_kind ${direction}, key_number ${direction}, key_sort ${direction}`);
    try {
      yield* before ? statement.iterate(checkedStore(store), before) : statement.iterate(checkedStore(store));
    } finally {
      // The cursor owns its statement until iteration ends, including early return.
      // Keep a live reference even on hosts whose native iterator does not retain it.
      void statement.sourceSQL;
    }
  };
  const decode = (row: Record<string, unknown>) => ({ key: deserialize(row.key_value as Uint8Array) as PersistenceKey, value: deserialize(row.value as Uint8Array) as unknown });
  return {
    version: 1,
    write: (operations: readonly PersistenceWrite[], signal?: AbortSignal) => {
      // Capture caller-owned values now; queued writes cannot observe later mutations.
      let prepared: Array<{ operation: PersistenceWrite; key?: ReturnType<typeof keyParts>; bytes?: Uint8Array }>;
      try {
        abort(signal);
        prepared = operations.map(operation => {
          checkedStore(operation.store);
          if (!['put', 'delete', 'clear'].includes(operation.type)) throw new Error('Invalid persistence write');
          if (operation.type === 'put' && operation.store === 'journal' &&
            (!operation.value || typeof operation.value !== 'object' || Reflect.get(operation.value, 'id') !== operation.key)) throw new Error('Journal identity mismatch');
          return {
            operation: { ...operation }, key: operation.type === 'clear' ? undefined : keyParts(operation.key),
            bytes: operation.type === 'put' ? encodeValue(operation.value) : undefined
          };
        });
      } catch (error) { return Promise.reject(error); }
      return enqueue(async () => {
        abort(signal);
        database.exec('BEGIN IMMEDIATE');
        try {
          for (let index = 0;index < prepared.length;index++) {
            const { operation, key, bytes } = prepared[index];
            abort(signal);
            if (operation.type === 'clear') database.prepare('DELETE FROM echo8_storage WHERE store=?').run(operation.store);
            else if (operation.type === 'delete') database.prepare('DELETE FROM echo8_storage WHERE store=? AND key_id=?').run(operation.store, key!.id);
            else database.prepare(`INSERT INTO echo8_storage(store,key_id,key_kind,key_number,key_sort,key_value,value) VALUES (?,?,?,?,?,?,?)
              ON CONFLICT(store,key_id) DO UPDATE SET value=excluded.value`).run(operation.store, key!.id, key!.kind, key!.number, key!.sort, key!.value, bytes!);
            if (index % 64 === 63) await new Promise<void>(resolve => setTimeout(resolve, 0));
          }
          abort(signal);
          database.exec('COMMIT');
        } catch (error) { database.exec('ROLLBACK'); throw error; }
      });
    },
    read: <T>(store: PersistenceStoreName, key: PersistenceKey) => enqueue(() => {
      const row = database.prepare('SELECT value FROM echo8_storage WHERE store=? AND key_id=?').get(checkedStore(store), keyParts(key).id);
      return row ? deserialize(row.value as Uint8Array) as T : undefined;
    }),
    all: <T>(store: PersistenceStoreName) => enqueue(() => [...rows(store)].map(row => decode(row).value as T)),
    keys: store => enqueue(() => [...rows(store)].map(row => decode(row).key)),
    count: store => enqueue(() => (database.prepare('SELECT COUNT(*) AS total FROM echo8_storage WHERE store=?').get(checkedStore(store)) as { total: number }).total),
    scan: <T>(store: PersistenceStoreName, visit: (value: T, key: PersistenceKey) => boolean | void, options?: { before?: string; reverse?: boolean }) => enqueue(() => {
      for (const row of rows(store, options)) { const entry = decode(row); if (visit(entry.value as T, entry.key) === false) break; }
    }),
    removeWhere: <T>(store: PersistenceStoreName, predicate: (value: T, key: PersistenceKey) => boolean) => enqueue(() => {
      database.exec('BEGIN IMMEDIATE');
      let removed = 0;
      try {
        for (const row of rows(store)) {
          const entry = decode(row);
          if (predicate(entry.value as T, entry.key)) {
            database.prepare('DELETE FROM echo8_storage WHERE store=? AND key_id=?').run(store, keyParts(entry.key).id); removed++;
          }
        }
        database.exec('COMMIT'); return removed;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    }),
    replace: <T>(store: PersistenceStoreName, key: PersistenceKey, value: T, accept: (current: T | undefined) => boolean) => {
      checkedStore(store);const parts=keyParts(key),bytes=encodeValue(value);
      if(store==='journal'&&(!value||typeof value!=='object'||Reflect.get(value,'id')!==key))return Promise.reject(new Error('Journal identity mismatch'));
      return enqueue(()=>{
        database.exec('BEGIN IMMEDIATE');
        try {
          const row=database.prepare('SELECT value FROM echo8_storage WHERE store=? AND key_id=?').get(store,parts.id);
          const current=row?deserialize(row.value as Uint8Array) as T:undefined;
          const replaced=accept(current);
          if(replaced)database.prepare('INSERT INTO echo8_storage(store,key_id,key_kind,key_number,key_sort,key_value,value) VALUES (?,?,?,?,?,?,?) ON CONFLICT(store,key_id) DO UPDATE SET value=excluded.value').run(store,parts.id,parts.kind,parts.number,parts.sort,parts.value,bytes);
          database.exec('COMMIT');return replaced;
        }catch(error){database.exec('ROLLBACK');throw error;}
      });
    },
    close: async () => { if (closing) { await tail; return; } closing = true; await tail; database.close(); },
  };
}

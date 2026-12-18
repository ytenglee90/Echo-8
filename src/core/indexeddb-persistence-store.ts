import type { PersistenceKey,PersistenceStoreName,PersistenceStoreV1,PersistenceWrite } from './persistence-store.ts';

export async function openIndexedDBPersistenceStore(name = 'infinite-canvas-framework'): Promise<PersistenceStoreV1 | undefined> {
  if (typeof indexedDB === 'undefined') return;
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(name, 6);
    request.onupgradeneeded = () => {
      for (const store of ['snapshots', 'journal', 'recovery', 'meta', 'contentChunks', 'personalAssets', 'buffers']) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store, store === 'journal' ? { keyPath: 'id' } : undefined);
      }
    };
    request.onsuccess = () => { if (blocked) { request.result.close(); return; } request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error('Local recovery storage upgrade is blocked by another window')); };
  });
  return indexedDBPersistenceStore(database);
}

/** Also used by adapter fault fixtures; application code sees only PersistenceStoreV1. */
export function indexedDBPersistenceStore(database: IDBDatabase): PersistenceStoreV1 {
  let closing = false;
  const active = new Set<Promise<unknown>>();
  const track = <T>(operation: () => Promise<T>): Promise<T> => {
    if (closing) return Promise.reject(new Error('Persistence store is closed'));
    const pending = operation();
    active.add(pending);
    void pending.then(() => active.delete(pending), () => active.delete(pending));
    return pending;
  };
  const request = <T>(store: PersistenceStoreName, read: (store: IDBObjectStore) => IDBRequest): Promise<T> => new Promise((resolve, reject) => {
    const tx = database.transaction(store, 'readonly');
    const pending = read(tx.objectStore(store));
    tx.oncomplete = () => resolve(pending.result as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Persistence read aborted'));
  });
  const cursor = <T>(store: PersistenceStoreName, visit: (value: T, key: PersistenceKey) => boolean | void,
    options?: { before?: string; reverse?: boolean }, remove = false): Promise<number> => new Promise((resolve, reject) => {
    let removed = 0;
    const tx = database.transaction(store, remove ? 'readwrite' : 'readonly');
    const pending = tx.objectStore(store).openCursor(options?.before !== undefined ? IDBKeyRange.upperBound(options.before, true) : null, options?.reverse ? 'prev' : 'next');
    pending.onsuccess = () => {
      const entry = pending.result;
      if (!entry) return;
      try {
        const result = visit(entry.value as T, entry.key as PersistenceKey);
        if (remove && result) { entry.delete(); removed++; }
        if (remove || result !== false) entry.continue();
      } catch (error) { tx.abort(); reject(error); }
    };
    tx.oncomplete = () => resolve(removed);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Persistence cursor aborted'));
  });
  return {
    version: 1,
    read: (store, key) => track(() => request(store, objectStore => objectStore.get(key))),
    all: store => track(() => request(store, objectStore => objectStore.getAll())),
    keys: store => track(() => request(store, objectStore => objectStore.getAllKeys())),
    count: store => track(() => request(store, objectStore => objectStore.count())),
    scan: async (store, visit, options) => { await track(() => cursor(store, visit, options)); },
    removeWhere: (store, predicate) => track(() => cursor(store, predicate, undefined, true)),
    replace: <T>(store: PersistenceStoreName, key: PersistenceKey, value: T, accept: (current: T | undefined) => boolean) => {
      const captured=structuredClone(value);
      return track(()=>new Promise<boolean>((resolve,reject)=>{
        let replaced=false;
        const tx=database.transaction(store,'readwrite'),objectStore=tx.objectStore(store),pending=objectStore.get(key);
        pending.onsuccess=()=>{try{if(accept(pending.result as T|undefined)){if(store==='journal'){if(!captured||typeof captured!=='object'||Reflect.get(captured,'id')!==key)throw new Error('Journal identity mismatch');objectStore.put(captured);}else objectStore.put(captured,key);replaced=true;}}catch(error){tx.abort();reject(error);}};
        tx.oncomplete=()=>resolve(replaced);
        tx.onerror=()=>reject(tx.error);
        tx.onabort=()=>reject(tx.error??new Error('Persistence replacement aborted'));
      }));
    },
    write: (operations: readonly PersistenceWrite[], signal?: AbortSignal) => track(() => new Promise<void>((resolve, reject) => {
      if (signal?.aborted) { reject(signal.reason ?? new DOMException('Aborted', 'AbortError')); return; }
      if (!operations.length) { resolve(); return; }
      const tx = database.transaction([...new Set(operations.map(operation => operation.store))], 'readwrite');
      const abort = () => { try { tx.abort(); } catch { /* The durable commit already finished. */ } };
      signal?.addEventListener('abort', abort, { once: true });
      const cleanup = () => signal?.removeEventListener('abort', abort);
      tx.oncomplete = () => { cleanup(); resolve(); };
      tx.onerror = () => { cleanup(); reject(tx.error); };
      tx.onabort = () => { cleanup(); reject(signal?.aborted ? signal.reason ?? new DOMException('Aborted', 'AbortError') : tx.error ?? new Error('Persistence write aborted')); };
      try {
        for (const operation of operations) {
          const store = tx.objectStore(operation.store);
          if (operation.type === 'clear') store.clear();
          else if (operation.type === 'delete') store.delete(operation.key);
          else if (operation.store === 'journal') {
            if (!operation.value || typeof operation.value !== 'object' || Reflect.get(operation.value, 'id') !== operation.key) throw new Error('Journal identity mismatch');
            store.put(operation.value);
          } else store.put(operation.value, operation.key);
        }
      } catch (error) { cleanup(); tx.abort(); reject(error); }
    })),
    close: async () => { closing = true; await Promise.allSettled([...active]); database.close(); },
  };
}

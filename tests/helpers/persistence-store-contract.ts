import type { PersistenceStoreFactory,PersistenceWrite } from '../../src/core/persistence-store.ts';

function expect(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function rejected(operation: Promise<unknown>, message: string) {
  let failed = false;
  try { await operation; } catch { failed = true; }
  expect(failed, message);
}

/** Identical behavioral suite for native IndexedDB and disk SQLite; no browser/Node mocks. */
export async function persistenceStoreContract(open: PersistenceStoreFactory): Promise<string[]> {
  let store = (await open())!;
  const passed: string[] = [];
  try {
    expect(store?.version === 1, 'versioned store required');
    const original = { nested: { text: '原始' }, bytes: new Uint8Array([1, 2]), map: new Map([['value', '保留']]) };
    const write = store.write([{ store: 'meta', type: 'put', key: 'object', value: original }]);
    original.nested.text = '外部修改';
    await write;
    const read = (await store.read<typeof original>('meta', 'object'))!;
    expect(read.nested.text === '原始' && read.bytes[1] === 2 && read.map.get('value') === '保留', 'capture isolated clone before awaiting');
    read.nested.text = '读取修改';
    expect((await store.read<typeof original>('meta', 'object'))?.nested.text === '原始', 'reads cannot mutate storage');
    passed.push('isolated structured values');

    await store.write([{ store: 'snapshots', type: 'put', key: 'latest', value: { revision: 1 } },
      { store: 'journal', type: 'put', key: 'record', value: { id: 'record', revision: 2 } }]);
    await rejected(store.write([{ store: 'snapshots', type: 'put', key: 'latest', value: { revision: 99 } },
      { store: 'journal', type: 'clear' }, { store: 'meta', type: 'put', key: 'bad', value: () => undefined }]), 'non-cloneable batch must reject');
    expect((await store.read<{ revision: number }>('snapshots', 'latest'))?.revision === 1 && await store.count('journal') === 1, 'multi-store failure must roll back every write');
    await rejected(store.write([{ store: 'journal', type: 'put', key: 'wrong', value: { id: 'other' } }]), 'journal identity must match');
    passed.push('atomic batch and identity validation');

    const cancelled = new AbortController();
    cancelled.abort(new DOMException('Cancelled', 'AbortError'));
    await rejected(store.write([{ store: 'meta', type: 'put', key: 'cancelled', value: true }], cancelled.signal), 'pre-cancelled write must reject');
    expect(await store.read('meta', 'cancelled') === undefined, 'cancelled write must leave no record');
    const active = new AbortController();
    const operations: PersistenceWrite[] = Array.from({ length: 512 }, (_, index) => ({ store: 'personalAssets', type: 'put', key: 'cancel-' + index, value: index }));
    const pending = store.write(operations, active.signal);
    active.abort(new DOMException('Cancelled', 'AbortError'));
    await rejected(pending, 'write cancelled before commit must reject');
    expect(await store.count('personalAssets') === 0, 'cancellation must not leave partial writes');
    passed.push('abort without partial commit');

    await store.write([1, 2, 10, 'a', 'b', '\uE000', '😀'].map(key => ({ store: 'recovery', type: 'put', key, value: { key } })));
    expect(JSON.stringify(await store.keys('recovery')) === JSON.stringify([1, 2, 10, 'a', 'b', '😀', '\uE000']), 'ordering must preserve numeric and UTF-16 string keys');
    const page: unknown[] = [];
    await store.scan('recovery', (_value, key) => { page.push(key); return page.length < 2; }, { before: 'b', reverse: true });
    expect(JSON.stringify(page) === JSON.stringify(['a', 10]), 'bounded reverse cursor must respect exclusive upper bound');
    const beforeEmpty:unknown[]=[];
    await store.scan('recovery',(_value,key)=>{beforeEmpty.push(key);},{before:''});
    expect(JSON.stringify(beforeEmpty)===JSON.stringify([1,2,10]),'empty string is a real exclusive bound, not an absent cursor');
    await rejected(store.removeWhere('recovery', (_value, key) => { if (key === 2) throw new Error('predicate fault'); return true; }), 'failing cursor must reject');
    expect(await store.count('recovery') === 7, 'cursor failure must roll back earlier removals');
    expect(await store.removeWhere('recovery', (_value, key) => typeof key === 'number') === 3, 'atomic delete count must reflect actual rows');
    passed.push('bounded cursors and rollback');

    const admitted = store.write([{ store: 'meta', type: 'put', key: 'closing', value: '已完成' }]);
    await store.close();
    await admitted;
    await rejected(store.read('meta', 'closing'), 'closed store must reject new reads');
    store = (await open())!;
    expect(await store.read('meta', 'closing') === '已完成', 'close/reopen must retain admitted durable writes');
    expect((await store.read<typeof original>('meta', 'object'))?.map.get('value') === '保留', 'reopen must retain structured values');
    passed.push('durable close and reopen');
    return passed;
  } finally { await store.close(); }
}

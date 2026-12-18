import assert from 'node:assert/strict';
import { mkdirSync,mkdtempSync } from 'node:fs';
import { join,resolve } from 'node:path';
import test from 'node:test';
import { openSQLitePersistenceStore } from '../src/adapters/sqlite-persistence-store.ts';
import { kernelPersistenceScenario } from './helpers/kernel-persistence-scenario.ts';
import { persistenceStoreContract } from './helpers/persistence-store-contract.ts';

function path() { const root = resolve('test-results/goal-completion-sqlite'); mkdirSync(root, {recursive:true}); return join(mkdtempSync(join(root, 'case-')), 'recovery.sqlite'); }

test('disk SQLite satisfies the shared durable persistence contract', async () => {
  const filename = path();
  assert.equal((await persistenceStoreContract(async () => openSQLitePersistenceStore(filename))).length, 5);
});

test('SQLite rejects nested unsupported host objects before admitting any part of a batch',async()=>{
  const store=openSQLitePersistenceStore(path());
  try {
    await assert.rejects(store.write([{store:'meta',type:'put',key:'good',value:'must roll back'},
      {store:'meta',type:'put',key:'blob',value:{nested:new Map([['host',new Blob(['synthetic'])]])}}]),{name:'DataCloneError'});
    assert.equal(await store.count('meta'),0);
  }finally{await store.close();}
});

test('a real alternate store restores the same kernel document, history, unknown data and personal preferences', async () => {
 const filename=path();
 assert.match(await kernelPersistenceScenario(async()=>openSQLitePersistenceStore(filename)),/recovered/u);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { ExecutionLeases } from '../src/core/execution-leases.ts';
import { indexedDBPersistenceStore } from '../src/core/indexeddb-persistence-store.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import type { PersistenceStoreV1 } from '../src/core/persistence-store.ts';
import type { TransactionCommitRecord } from '../src/protocols/state.ts';

test('execution leases exclude a second owner and reject a released fencing identity',async()=>{
  const first=new ExecutionLeases(),second=new ExecutionLeases();const a=await first.acquire('same-book');
  try{assert.equal(first.check(a.id,'same-book'),true);await assert.rejects(second.acquire('same-book'),/另一(?:实例|窗口)/u);assert.equal(second.check(a.id,'same-book'),false);}
  finally{await first.release(a.id);}
  assert.equal(first.check(a.id,'same-book'),false);const b=await second.acquire('same-book');await second.release(b.id);
});

test('cancelling a lease acquisition releases a late native grant',async()=>{
  const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),held=new Set<string>();
  const locks={async request(name:string,_options:LockOptions,callback:(lock:Lock|null)=>Promise<void>){
    // Node 22 has no native Web Locks. Always exercise a grant arriving after cancellation.
    await new Promise<void>(resolve=>setImmediate(resolve));
    if(held.has(name))return callback(null);
    held.add(name);
    try{await callback({name,mode:'exclusive'});}finally{held.delete(name);}
  }};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks}});
  try{
    const owner=new ExecutionLeases(),other=new ExecutionLeases(),controller=new AbortController();
    const pending=owner.acquire('cancelled-grant',controller.signal);controller.abort();await assert.rejects(pending,/abort/iu);
    assert.equal(held.size,0);
    const next=await other.acquire('cancelled-grant');assert.equal(held.size,1);await other.release(next.id);assert.equal(held.size,0);
  }finally{
    if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);
    else Reflect.deleteProperty(globalThis,'navigator');
  }
});

function fixture(){
  const kernel=new ApplicationKernel([]),writes:TransactionCommitRecord[][]=[],transactions:Array<{oncomplete?:()=>void;onerror?:()=>void;error?:Error}>=[];
  const persistence=kernel.persistence as unknown as {database:PersistenceStoreV1};
  persistence.database=indexedDBPersistenceStore({transaction:()=>{const batch:TransactionCommitRecord[]=[];writes.push(batch);const tx={oncomplete:undefined as (()=>void)|undefined,onerror:undefined as (()=>void)|undefined,error:undefined as Error|undefined,objectStore:()=>({put:(record:TransactionCommitRecord)=>batch.push(record)})};transactions.push(tx);return tx;}} as unknown as IDBDatabase);
  const record=(id:string):TransactionCommitRecord=>({id,label:id,timestamp:Date.now(),sourceMessageId:id,historyAction:'none',forward:[{op:'set',domain:'document',namespace:'test',key:id,value:id}],inverse:[{op:'delete',domain:'document',namespace:'test',key:id}]});
  const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
  return {kernel,writes,transactions,record,tick};
}

test('journal barriers wait for both an active flush and later admissions without losing records',async()=>{
  const f=fixture();f.kernel.persistence.enqueue(f.record('first'));let firstDone=false,secondDone=false;
  const first=f.kernel.persistence.barrier().then(()=>{firstDone=true;});await f.tick();
  f.kernel.persistence.enqueue(f.record('second'));const second=f.kernel.persistence.barrier().then(()=>{secondDone=true;});await f.tick();
  assert.equal(firstDone,false);assert.equal(secondDone,false);assert.equal(f.transactions.length,1);
  f.transactions[0]!.oncomplete!();await f.tick();assert.equal(f.transactions.length,2);assert.equal(secondDone,false);
  f.transactions[1]!.oncomplete!();await Promise.all([first,second]);assert.equal(secondDone,true);assert.deepEqual(f.writes.flat().map(r=>r.id),['first','second']);
});

test('a failed journal write cannot acknowledge admitted work and retry preserves the failed batch',async()=>{
  const f=fixture();f.kernel.persistence.enqueue(f.record('original'));const failed=f.kernel.persistence.barrier();await f.tick();
  f.transactions[0]!.error=new Error('disk failure');f.transactions[0]!.onerror!();await assert.rejects(failed,/disk failure/u);
  f.kernel.persistence.enqueue(f.record('later'));const retry=f.kernel.persistence.barrier();await f.tick();
  assert.deepEqual(f.writes[1]!.map(r=>r.id),['original','later']);f.transactions[1]!.oncomplete!();assert.equal((await retry).mode,'journal');
});

test('headless memory storage is explicitly session-only and rejects barrier payloads',async()=>{
  const kernel=new ApplicationKernel([]);assert.equal((await kernel.persistence.barrier()).mode,'session');
  await assert.rejects(kernel.capabilities.request('persistence.barrier@1',{unexpected:true}),/payload-free/u);
});

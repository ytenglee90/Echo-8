import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DiagnosticsService } from '../src/core/diagnostics.ts';
import { HistoryService } from '../src/core/history.ts';
import { indexedDBPersistenceStore } from "../src/core/indexeddb-persistence-store.ts";
import type { PersistenceStoreV1 } from "../src/core/persistence-store.ts";
import { PersistenceService } from '../src/core/persistence.ts';
import { StateStore } from '../src/core/store.ts';
import { TaskScheduler } from '../src/core/task-scheduler.ts';
import type { TransactionCommitRecord } from '../src/protocols/state.ts';

const record=(n:number):TransactionCommitRecord=>({id:'journal-'+n,label:'write '+n,sourceMessageId:'message-'+n,timestamp:n,historyAction:'none',forward:[{op:'set',domain:'workspace',namespace:'preferences',key:'value',value:n}],inverse:[]});

test('durable journal barriers pass a queued automatic checkpoint while all task slots remain occupied',{timeout:5000},async()=>{
  const scheduler=new TaskScheduler(1),diagnostics=new DiagnosticsService(),service=new PersistenceService(new StateStore(Symbol('writes')),new HistoryService(),diagnostics,scheduler);
  const persisted:string[]=[];
  // A minimal asynchronous IndexedDB journal host; checkpoint execution is deliberately queued.
  const database={transaction:(name:string[])=>{assert.deepEqual(name,['journal']);const transaction={oncomplete:undefined as (()=>void)|undefined,objectStore:()=>({put:(value:TransactionCommitRecord)=>persisted.push(value.id)})};setTimeout(()=>transaction.oncomplete?.(),0);return transaction;}} as unknown as IDBDatabase;
  const host=service as unknown as {database:PersistenceStoreV1;status:{checkpointAt:number};journalTimer?:ReturnType<typeof setTimeout>;checkpointTimer?:ReturnType<typeof setTimeout>;autosaveTimer?:ReturnType<typeof setTimeout>};
  host.database=indexedDBPersistenceStore(database);host.status.checkpointAt=1;
  let releaseStart!:()=>void,releaseEnd!:()=>void,returned=false;
  const start=new Promise<void>(r=>{releaseStart=r;}),end=new Promise<void>(r=>{releaseEnd=r;});
  const parent=scheduler.schedule('consumer',{category:'consumer',priority:1,run:async()=>{await start;const receipt=await service.barrier();assert.equal(receipt.revision,2);returned=true;await end;}});
  const flush=service.flush(); // Empty flush is safe too; the following one must not wait for a slot.
  await flush;
  service.enqueue(record(1));const automatic=service.flush();
  try{
    const deadline=Date.now()+1000;while(persisted.length<1&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));assert.deepEqual(persisted,['journal-1']);
    service.enqueue(record(2));releaseStart();
    const barrierDeadline=Date.now()+1500;while(!returned&&Date.now()<barrierDeadline)await new Promise(r=>setTimeout(r,5));
    assert(returned,'Journal barrier deadlocked behind a checkpoint waiting for the occupied task slot');
    assert.deepEqual(persisted,['journal-1','journal-2']);assert(scheduler.snapshot().tasks.some(t=>t.category==='persistence-checkpoint'&&t.state==='queued'));await automatic;
  }finally{
    scheduler.cancelOwner('core.persistence');releaseStart();releaseEnd();scheduler.cancelOwner('consumer');
    await Promise.allSettled([parent.result,automatic]);
    for(const timer of [host.journalTimer,host.checkpointTimer,host.autosaveTimer])if(timer)clearTimeout(timer);
  }
});

test('session-only persistence admits sustained large metadata writes in a bounded heap without claiming durability',{timeout:15000},()=>{
  const result=spawnSync(process.execPath,['--max-old-space-size=64','--experimental-strip-types','--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {PersistenceService} from './src/core/persistence.ts';
    import {StateStore} from './src/core/store.ts';
    import {HistoryService} from './src/core/history.ts';
    import {DiagnosticsService} from './src/core/diagnostics.ts';
    import {TaskScheduler} from './src/core/task-scheduler.ts';
    const service=new PersistenceService(new StateStore(Symbol()),new HistoryService(),new DiagnosticsService(),new TaskScheduler());
    await service.open('memory-only');
    for(let n=0;n<1000;n++)service.enqueue({id:'record-'+n,label:'metadata',sourceMessageId:'message-'+n,timestamp:n,historyAction:'none',forward:[{op:'set',domain:'workspace',namespace:'fixture',key:'value',value:n+':'+('x'.repeat(128000))}],inverse:[]});
    assert.deepEqual(await service.barrier(),{version:1,mode:'session',revision:1000,restoresSession:false});
    assert.equal(service.snapshot().state,'memory-only');assert.equal(service.snapshot().journalEntries,0);
    console.log('1000 writes admitted; no durable-storage claim');
  `],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:10000,windowsHide:true});
  assert.equal(result.status,0,result.stderr.slice(-2000));assert.match(result.stdout,/1000 writes admitted/u);
});

test('an available storage host retains a failed journal batch until a successful explicit retry',{timeout:5000},async()=>{
  const scheduler=new TaskScheduler(1),service=new PersistenceService(new StateStore(Symbol()),new HistoryService(),new DiagnosticsService(),scheduler);let fail=true;
  const committed:string[]=[];
  const database={transaction:()=>{const staged:string[]=[];const tx={error:new Error('journal unavailable'),oncomplete:undefined as (()=>void)|undefined,onerror:undefined as (()=>void)|undefined,objectStore:()=>({put:(value:TransactionCommitRecord)=>staged.push(value.id)})};setTimeout(()=>{if(fail)tx.onerror?.();else{committed.push(...staged);tx.oncomplete?.();}},0);return tx;}} as unknown as IDBDatabase;
  (service as unknown as {database:PersistenceStoreV1}).database=indexedDBPersistenceStore(database);service.enqueue(record(1));
  await assert.rejects(service.barrier(),/journal unavailable/u);assert.deepEqual(committed,[]);fail=false;
  assert.deepEqual(await service.barrier(),{version:1,mode:'journal',revision:1,restoresSession:false});assert.deepEqual(committed,['journal-1']);
});

test('an executing checkpoint fences newer journal writes until snapshot capture settles',{timeout:5000},async()=>{
  const scheduler=new TaskScheduler(1),store=new StateStore(Symbol('writes')),service=new PersistenceService(store,new HistoryService(),new DiagnosticsService(),scheduler);
  const persisted:string[]=[];
  const database={transaction:(name:string[])=>{assert.deepEqual(name,['journal'],'Cancelled snapshot must not clear the journal');const tx={oncomplete:undefined as (()=>void)|undefined,objectStore:()=>({put:(value:TransactionCommitRecord)=>persisted.push(value.id)})};setTimeout(()=>tx.oncomplete?.(),0);return tx;}} as unknown as IDBDatabase;
  const host=service as unknown as {database:PersistenceStoreV1;status:{checkpointAt:number};journalTimer?:ReturnType<typeof setTimeout>;checkpointTimer?:ReturnType<typeof setTimeout>;autosaveTimer?:ReturnType<typeof setTimeout>};host.database=indexedDBPersistenceStore(database);host.status.checkpointAt=1;
  let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});const original=store.snapshotAsync.bind(store);
  store.snapshotAsync=async(signal,options)=>{entered=true;await gate;signal?.throwIfAborted();return original(signal,options);};
  try{
    service.enqueue(record(1));await service.flush();
    const deadline=Date.now()+1000;while(!entered&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));assert(entered);
    service.enqueue(record(2));let returned=false;const barrier=service.barrier().then(()=>{returned=true;});
    await new Promise(r=>setTimeout(r,40));assert.deepEqual(persisted,['journal-1']);assert.equal(returned,false,'New journal writes overtook a snapshot that would clear them');
    scheduler.cancelOwner('core.persistence');release();await barrier;assert.deepEqual(persisted,['journal-1','journal-2']);
  }finally{release();scheduler.cancelOwner('core.persistence');for(const timer of [host.journalTimer,host.checkpointTimer,host.autosaveTimer])if(timer)clearTimeout(timer);}
});

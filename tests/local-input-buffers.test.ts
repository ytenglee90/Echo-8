import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve,sep } from 'node:path';
import test from 'node:test';
import { openSQLitePersistenceStore } from '../src/adapters/sqlite-persistence-store.ts';
import { LocalBufferService } from '../src/core/local-buffers.ts';
import type { PersistenceStoreV1 } from '../src/core/persistence-store.ts';
import { EditorInputJournal } from '../src/plugins/editor/input-journal.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { EditorInputValue } from '../src/plugins/editor/input-journal.ts';

async function fixture(t: {after(fn: () => Promise<void>): void}) {
  const directory=await mkdtemp(join(tmpdir(),'echo8-input-buffers-'));
  const file=join(directory,'buffers.sqlite');
  let database=openSQLitePersistenceStore(file);
  t.after(async()=>{await database.close();if(!resolve(directory).startsWith(resolve(tmpdir())+ sep) || !directory.includes('echo8-input-buffers-')) throw new Error('Unexpected fixture cleanup path');await rm(directory,{recursive:true,force:true});});
  return {file,get database(){return database;},reopen:async()=>{await database.close();database=openSQLitePersistenceStore(file);return database;}};
}

test('local input buffers survive a real disk reopen, isolate owners and capture values before waiting',async t=>{
  const f=await fixture(t);const service=new LocalBufferService(()=>f.database);
  const a=service.forOwner('editor'),b=service.forOwner('other');
  const value={body:'待恢复😀输入',version:1};
  const pending=a.write({key:'same',format:'fixture@1',value});value.body='外部覆盖';
  const receipt=await pending;assert.equal(receipt.durable,true);
  await b.write({key:'same',format:'fixture@1',value:{body:'其他所有者'}});
  await f.reopen();const restored=new LocalBufferService(()=>f.database);
  assert.equal((await restored.forOwner('editor').read('same'))?.value && (await restored.forOwner('editor').read('same'))?.token,receipt.token);
  assert.deepEqual((await restored.forOwner('editor').read('same'))?.value,{body:'待恢复😀输入',version:1});
  assert.equal((await a.list()).length,1);assert.equal((await b.list()).length,1);
});

test('compare-and-delete never clears a newer input and coalescing does not invent durability',async t=>{
  const f=await fixture(t);let writes=0;
  const backend:PersistenceStoreV1={...f.database,write:async(...args)=>{writes++;await f.database.write(...args);}};
  const tasks:Array<()=>Promise<unknown>>=[];
  const service=new LocalBufferService(()=>backend,work=>new Promise((resolve,reject)=>tasks.push(async()=>{try{resolve(await work());}catch(error){reject(error);}})));
  const port=service.forOwner('editor');
  const pending=Array.from({length:40},(_,n)=>port.write({key:'typing',format:'fixture@1',value:{body:'字'.repeat(n)}}));
  await tasks.shift()!();
  const receipts=await Promise.all(pending);
  assert.equal(writes,1);assert.equal(receipts.filter(r=>r.durable).length,1);assert.equal(receipts.at(-1)?.durable,true);
  assert.ok(receipts.slice(0,-1).every(r=>r.superseded===true&&!r.durable));
  const old=receipts.at(-1)!;
  const later=port.write({key:'typing',format:'fixture@1',value:{body:'更新的输入'}});await tasks.shift()!();const current=await later;
  const remove=port.remove('typing',old.token);await tasks.shift()!();assert.equal(await remove,false);
  assert.equal((await port.read('typing'))?.token,current.token);
  const staleReplace=port.replace({key:'typing',format:'fixture@1',value:{body:'陈旧恢复'}},old.token);await tasks.shift()!();await assert.rejects(staleReplace,/已经|更新/u);
  assert.equal((await port.read('typing'))?.token,current.token);
  const accepted=port.replace({key:'typing',format:'fixture@1',value:{body:'经校验的恢复'}},current.token);await tasks.shift()!();assert.equal((await accepted).durable,true);
});

test('buffer rejection and a volatile host never claim crash protection',async()=>{
  const service=new LocalBufferService(()=>undefined),port=service.forOwner('editor');
  assert.equal((await port.write({key:'memory',format:'fixture@1',value:{text:'仅内存'}})).durable,false);
  assert.throws(()=>port.write({key:'oversize',format:'fixture@1',value:'字'.repeat(1024*1024+1)}),/exceeds/u);
  assert.throws(()=>port.write({key:'invalid',format:'fixture@1',value:NaN}),/finite/u);
});

test('acknowledged editor input is retained until its document is durably confirmed',async t=>{
  const f=await fixture(t);const port=new LocalBufferService(()=>f.database).forOwner('editor');
  let durable=false;
  const journal=new EditorInputJournal(port,async()=>durable);
  journal.record('node:source',{title:'原节点',revision:3,totalLength:2},{base:'原文',body:'原文，未提交😀',windowStart:0});
  await new Promise<void>(resolve=>{const stop=journal.subscribe(()=>{if(journal.status==='durable'){stop();resolve();}});});
  journal.acknowledge('node:source');await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal((await port.list()).length,1);
  durable=true;journal.acknowledge('node:source');await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal((await port.list()).length,0);
});

test('conflicting input stays intact, copy restoration is one ordinary transaction and retry does not create another node',async t=>{
  const f=await fixture(t);
  const kernel=new ApplicationKernel([createTextNodePlugin(),createEditorPlugin()],{persistenceLaunchPolicy:'fresh-session',persistenceStoreFactory:async()=>f.database});
  await kernel.start();
  try {
    const {id}=await kernel.router.dispatch<{id:string}>('node.create',{title:'当前原件',body:'原文'},'core.test');
    const port=kernel.persistence.localBuffers.forOwner('editor');
    const input:EditorInputValue={version:1,sourceId:id,title:'当前原件',sourceRevision:1,totalLength:2,windowStart:0,base:'原文',body:'待恢复😀输入'};
    const receipt=await port.write({key:'fixture-input',format:'editor.input@1',value:input});
    await kernel.router.dispatch('content.applyDelta',{nodeId:id,start:0,deleteCount:2,insert:'其他修改',expectedRevision:1},'core.test');
    const before=kernel.history.getState().undoCount;
    await assert.rejects(kernel.router.dispatch('editor.inputs.restore@1',{key:'fixture-input',token:receipt.token,mode:'source'},'core.test'),/原文已经变化/u);
    assert.equal(kernel.history.getState().undoCount,before);assert.deepEqual((await port.read('fixture-input'))?.value,input);
    const result=await kernel.router.dispatch<{nodeId:string}>('editor.inputs.restore@1',{key:'fixture-input',token:receipt.token,mode:'copy'},'core.test');
    assert.equal(kernel.history.getState().undoCount,before+1);
    const retained=(await port.read('fixture-input'))!;
    assert.equal((retained.value as EditorInputValue).restoredNodeId,result.nodeId);
    const again=await kernel.router.dispatch<{nodeId:string}>('editor.inputs.restore@1',{key:retained.key,token:retained.token,mode:'copy'},'core.test');
    assert.equal(again.nodeId,result.nodeId);assert.equal(kernel.history.getState().undoCount,before+1);
    await kernel.transactions.undo();assert.equal((await kernel.capabilities.request<Array<{id:string}>>('content.summariesById@1',{nodeIds:[result.nodeId]})).length,0);
    await kernel.transactions.redo();assert.equal((await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:result.nodeId,start:0,length:100})).text,input.body);
    await kernel.plugins.stop('editor');await kernel.plugins.start('editor');
    assert.equal((await port.read('fixture-input'))?.token,retained.token);
  }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);await kernel.persistence.close();}
});

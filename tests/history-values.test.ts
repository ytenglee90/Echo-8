import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cloneHistoryValue } from '../src/core/history-values.ts';
import { HistoryService,type HistoryEntry } from '../src/core/history.ts';

const entry=(n:number,value:unknown):HistoryEntry=>({id:'step'+n,label:'step'+n,timestamp:n,forward:[{op:'set',domain:'document',namespace:'fixture',key:'state',value}],inverse:[]});
test('private history shares unchanged subtrees while source mutations and public exports remain isolated',async()=>{
 const h=new HistoryService(),a={round:1,stable:{list:[{id:'x',value:7}]}};h.record(entry(1,a));const first=h.peekUndo()!.forward[0]!.value as typeof a;a.stable.list[0]!.value=99;assert.equal(first.stable.list[0]!.value,7);
 h.record(entry(2,{round:2,stable:{list:[{id:'x',value:7}]}}));const second=h.peekUndo()!.forward[0]!.value as typeof a;assert.notEqual(first,second);assert.equal(first.stable,second.stable);
 const exported=await h.exportAsync();(exported.undo[1]!.forward[0]!.value as typeof a).stable.list[0]!.value=42;assert.equal(first.stable.list[0]!.value,7);assert.equal((exported.undo[0]!.forward[0]!.value as typeof a).stable.list[0]!.value,7);
 const checkpoint=await h.exportAsync(undefined,{shareValues:true});assert.equal((checkpoint.undo[0]!.forward[0]!.value as typeof a).stable,(checkpoint.undo[1]!.forward[0]!.value as typeof a).stable);(checkpoint.undo[0]!.forward[0]!.value as typeof a).stable.list[0]!.value=21;assert.equal(first.stable.list[0]!.value,7);
 h.markUndone();assert.equal(h.peekUndo()!.id,'step1');h.markRedone();assert.equal(h.peekUndo()!.id,'step2');
 assert.throws(()=>h.atomic(()=>{h.record(entry(3,{round:3}));throw Error('rollback');}),/rollback/);assert.equal(h.peekUndo()!.id,'step2');
 h.import(h.export());assert.equal(h.getState().undoCount,2);
});
test('history value cloning preserves sparse arrays, cycles and opaque structured-clone values',()=>{
 const array=new Array(3);array[2]={n:NaN};const value:{array:unknown[];date:Date;map:Map<string,number>;self?:unknown}={array,date:new Date(123),map:new Map([['k',9]])};value.self=value;const cloned=cloneHistoryValue(value,undefined) as typeof value;assert.notEqual(cloned,value);assert.equal(cloned.self,cloned);assert.equal(0 in cloned.array,false);assert.deepEqual(cloned.date,value.date);assert.deepEqual(cloned.map,value.map);assert.throws(()=>cloneHistoryValue({bad:()=>0},undefined),/clone|cloned/u);
});

test('opaque cross-patch structured-clone graphs keep their internal identity and never alias the caller',()=>{
 const value:{map:Map<string,unknown>;self?:unknown}={map:new Map()};value.self=value;value.map.set('root',value);const h=new HistoryService(),step=entry(1,value);step.inverse=[{...step.forward[0]!,value}];h.record(step);
 const copied=h.peekUndo()!.forward[0]!.value as typeof value;assert.notEqual(copied,value);assert.equal(copied.map.get('root'),copied);assert.equal(h.peekUndo()!.inverse[0]!.value,copied);
 const direct=cloneHistoryValue(value,undefined) as typeof value;assert.equal(direct.map.get('root'),direct);assert.equal(direct.self,direct);
});

test('equal-value sharing preserves the current object key order and safe prototype-named fields',()=>{
 const prior={b:2,a:1},current={a:1,b:2};const copied=cloneHistoryValue(current,prior) as typeof current;assert.deepEqual(Object.keys(copied),['a','b']);assert.notEqual(copied,prior);
 const injected=JSON.parse('{"__proto__":{"polluted":true},"constructor":"data"}');const preserved=cloneHistoryValue(injected,undefined) as Record<string,unknown>;assert.equal(Object.getPrototypeOf(preserved),Object.prototype);assert.equal(Object.hasOwn(preserved,'__proto__'),true);assert.equal(({} as {polluted?:boolean}).polluted,undefined);assert.deepEqual(preserved,injected);
});
test('many revisions retain ordinary metadata history in a bounded heap without dropping steps',{timeout:15000},()=>{
 const result=spawnSync(process.execPath,['--max-old-space-size=64','--experimental-strip-types','--input-type=module','-e',`
  import assert from 'node:assert/strict';import {HistoryService} from './src/core/history.ts';
  const history=new HistoryService();
  for(let n=0;n<300;n++){const value={round:n,stable:Array.from({length:8000},(_,i)=>({id:i,label:'metadata value '.repeat(5)}))};history.record({id:'step'+n,label:'step'+n,timestamp:n,forward:[{op:'set',domain:'document',namespace:'fixture',key:'state',value}],inverse:[]});}
  assert.equal(history.getState().undoCount,300);for(let n=299;n>=0;n--){assert.equal(history.peekUndo().forward[0].value.round,n);history.markUndone();}assert.equal(history.getState().redoCount,300);console.log('300 complete revisions retained');
 `],{cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',windowsHide:true,timeout:10000});assert.equal(result.status,0,result.stderr.slice(-2000));assert.match(result.stdout,/300 complete revisions retained/);
});

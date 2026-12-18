import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageEnvelope,PluginContext,TaskHandle } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { defineManifest } from '../src/plugins/manifest.ts';

declare module '../src/protocols/commands.ts' {
  interface ApplicationCommandMap {
    'test.begin': CommandContract<undefined,undefined>;
    'test.block': CommandContract<undefined,undefined>;
    'test.write': CommandContract<undefined,string>;
    'test.nested': CommandContract<undefined,undefined>;
    'test.start': CommandContract<undefined,undefined>;
    'test.chain': CommandContract<{index:number},undefined>;
  }
}

test('owned task commands queue behind an unrelated active command, retain lineage and cannot exceed permissions',async t=>{
  let context!:PluginContext,enter!:()=>void,release!:()=>void,handle!:TaskHandle<unknown>,dispatchReady!:()=>void;
  const entered=new Promise<void>(resolve=>{enter=resolve;}),blocked=new Promise<void>(resolve=>{release=resolve;}),ready=new Promise<void>(resolve=>{dispatchReady=resolve;});
  let taskDispatch:PluginContext['commands']['dispatch']|undefined;const calls:MessageEnvelope[]=[];
  const kernel=new ApplicationKernel([{manifest:defineManifest('background-fixture','后台入口',{commands:['test.begin','test.block','test.write','test.nested'],dispatches:['test.write'],permissions:['tasks.schedule']}),start(c){
    context=c;
    c.commands.register({type:'test.write',handle:(_input,envelope)=>{calls.push(envelope);return {result:'written'};}});
    c.commands.register({type:'test.block',handle:async()=>{enter();await blocked;return {};}});
    c.commands.register({type:'test.nested',handle:async()=>{await c.commands.dispatch('test.write');return {};}});
    c.commands.register({type:'test.begin',handle:()=>{
      handle=c.tasks.schedule({category:'owned-test',priority:1,run:async(_signal,_report,control)=>{assert(control.dispatch);taskDispatch=control.dispatch;dispatchReady();await entered;return control.dispatch('test.write');}});return {};
    }});
  }}]);await kernel.start();t.after(async()=>{release();await kernel.plugins.stop('background-fixture');});
  await kernel.router.dispatch('test.begin',undefined,'core.test');await ready;
  const block=kernel.router.dispatch('test.block',undefined,'core.test');await entered;
  await new Promise(resolve=>setTimeout(resolve,5));assert.equal(calls.length,0);release();await block;
  assert.equal(await handle.result,'written');assert.equal(calls.length,1);assert.equal(calls[0]!.sourcePlugin,'background-fixture');assert.equal(calls[0]!.causationId,handle.id);
  await assert.rejects(context.commands.dispatch('test.nested'),/Nested command dispatch/u);
  assert.throws(()=>taskDispatch!('history.undo'),/did not declare/u);
});

test('versioned task work units preserve correlation and permissions without accumulating recursive command depth',async t=>{
 const envelopes:MessageEnvelope[]=[],handles:TaskHandle<unknown>[]=[];let finish!:(error?:unknown)=>void,dispatcher:PluginContext['commands']['dispatch']|undefined;
 const done=new Promise<unknown>(resolve=>{finish=resolve;});
 const kernel=new ApplicationKernel([{manifest:defineManifest('work-unit-fixture','异步工作单元',{commands:['test.chain'],dispatches:['test.chain'],permissions:['tasks.schedule']}),start(context){
   context.commands.register({type:'test.chain',validate:(v):v is {index:number}=>!!v&&typeof v==='object'&&'index' in v&&Number.isInteger(v.index),handle:(input,envelope)=>{
     envelopes.push(envelope);if(input.index===96){finish();return {};}
     const task=context.tasks.schedule({category:'unit-chain',priority:1,run:async(_signal,_report,control)=>{assert.equal(control.commands?.version,2);dispatcher=control.commands!.dispatch;await dispatcher('test.chain',{index:input.index+1});}});handles.push(task);void task.result.catch(finish);return {};
   }});
 }}]);await kernel.start();t.after(()=>kernel.plugins.stop('work-unit-fixture'));
 await kernel.router.dispatch('test.chain',{index:0},'core.test');assert.equal(await done,undefined);await Promise.all(handles.map(h=>h.result));
 assert.equal(envelopes.length,97);assert(envelopes.every(e=>e.correlationId===envelopes[0]!.correlationId));assert(envelopes.slice(1).every(e=>e.depth===1));
 assert(envelopes.slice(1).every((e,i)=>e.causationId===handles[i]!.id));assert.throws(()=>dispatcher!('history.undo'),/did not declare/);
});

test('legacy task ingress retains the recursive depth guard',async t=>{
 let finish!:(error?:unknown)=>void;const done=new Promise<unknown>(resolve=>{finish=resolve;});let count=0;
 const kernel=new ApplicationKernel([{manifest:defineManifest('legacy-chain-fixture','旧版因果深度',{commands:['test.chain'],dispatches:['test.chain'],permissions:['tasks.schedule']}),start(context){
   context.commands.register({type:'test.chain',validate:(v):v is {index:number}=>!!v&&typeof v==='object'&&'index' in v&&Number.isInteger(v.index),handle:input=>{count++;if(count>100){finish();return {};}
     const handle=context.tasks.schedule({category:'legacy-chain',priority:1,run:async(_signal,_report,control)=>{await control.dispatch!('test.chain',{index:input.index+1});}});void handle.result.catch(finish);return {};
   }});
 }}]);await kernel.start();t.after(()=>kernel.plugins.stop('legacy-chain-fixture'));await kernel.router.dispatch('test.chain',{index:0},'core.test');
 assert.match(String(await done),/depth|loop|深度/iu);assert(count<100);
});

test('cancelled task ingress rejects late writes',async t=>{
  let dispatcher:PluginContext['commands']['dispatch']|undefined,workDispatcher:PluginContext['commands']['dispatch']|undefined,entered!:()=>void;
  const ready=new Promise<void>(resolve=>{entered=resolve;});let task!:TaskHandle<unknown>,writes=0;
  const kernel=new ApplicationKernel([{manifest:defineManifest('cancel-fixture','取消入口',{commands:['test.start','test.write'],dispatches:['test.write'],permissions:['tasks.schedule']}),start(context){
    context.commands.register({type:'test.write',handle:()=>{writes++;return {};}});
    context.commands.register({type:'test.start',handle:()=>{task=context.tasks.schedule({category:'cancel-test',priority:1,run:async(signal,_report,control)=>{dispatcher=control.dispatch;workDispatcher=control.commands!.dispatch;entered();await new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}));return undefined;}});return {};}});
  }}]);await kernel.start();t.after(()=>kernel.plugins.stop('cancel-fixture'));
  await kernel.router.dispatch('test.start',undefined,'core.test');await ready;task.cancel();await assert.rejects(task.result);
  assert.throws(()=>dispatcher!('test.write'),/cancel|abort/iu);assert.throws(()=>workDispatcher!('test.write'),/cancel|abort/iu);assert.equal(writes,0);
});

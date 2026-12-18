import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { engineToolGuard } from '../src/plugins/ai-assistant/engine/tool-operations.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { ProjectSource } from '../src/protocols/files.ts';

const delay=()=>new Promise<void>(resolve=>setTimeout(resolve,10));
async function fixture(t:{after(fn:()=>Promise<void>):void}){
 let owner!:PluginContext,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const assistant=createAIAssistantPlugin(),start=assistant.start;assistant.start=async context=>{owner=context;await start?.(context);};
 const provider={manifest:defineManifest('tool-boundary-model','fixture',{providesCapabilities:['ai.generate@1']}),start(context:PluginContext){context.capabilities.provide({key:'ai.generate@1',invoke:async()=>{await gate;return {text:'fixture output',provider:'fixture',model:'fixture',finishReason:'stop'};}});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,assistant],{persistenceLaunchPolicy:'memory-only'});await kernel.start();
 t.after(async()=>{release();for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);});
 const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test'),state=()=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');
 const wait=async(predicate:()=>Promise<boolean>)=>{for(let i=0;i<200;i++){if(await predicate())return;await delay();}assert.fail('tool boundary wait timed out');};
 await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'task',name:'Generic task',instruction:'Use the selected skill.',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['Result'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}]});await dispatch('ai.collaboration.start@1');await wait(async()=>!!Object.values((await state()).run!.tasks)[0]?.lease?.started);
 const current=(await state()).run!,task=Object.values(current.tasks)[0]!,key={runId:current.id,cardId:task.cardId,attempt:task.attempt},controller=new AbortController();
 const guard=engineToolGuard(owner,key,task.lease!.id,((type:string,payload?:unknown)=>{controller.signal.throwIfAborted();return (owner.commands.dispatch as (type:string,payload?:unknown)=>Promise<unknown>)(type,payload);}) as PluginContext['commands']['dispatch'],controller.signal);
 const records=async()=>(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')).document.namespaces.aiCollaboration!;
 return {kernel,dispatch,state,wait,guard,controller,key,records};
}
const call={id:'fixture-tool',name:'read_skill_resource',arguments:'{}'};
test('a real executor receipt after cancellation reconciles metadata without publishing a late result',async t=>{
 const h=await fixture(t),id=await h.guard.before(call);await h.dispatch('ai.collaboration.control@1',{runId:h.key.runId,action:'cancel'});h.controller.abort();await h.guard.after(id,true,[{role:'tool',toolCallId:call.id,content:'PRIVATE_TOOL_RESULT_986'}]);
 await h.wait(async()=>((await h.records())['operation:'+id] as {status:string}).status==='completed');assert(!JSON.stringify(await h.records()).includes('PRIVATE_TOOL_RESULT_986'));assert.equal((await h.state()).run!.state,'cancelled');assert.equal((await h.state()).run!.tasks[h.key.cardId]!.outputs.length,0);
});
test('a late tool result cannot settle a reopened identical book with repeated operation and run IDs',async t=>{
 const h=await fixture(t),id=await h.guard.before(call),source=await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));await h.wait(async()=>((await h.records())['operation:'+id] as {status:string}).status==='unknown');
 await h.guard.after(id,true,[{role:'tool',toolCallId:call.id,content:'OLD_BOOK_RESULT'}]);await delay();assert.equal(((await h.records())['operation:'+id] as {status:string}).status,'unknown');assert.equal((await h.records())['tool-receipt:'+id],undefined);
});
test('a tool waiting for durable admission rechecks pause before allowing execution',async t=>{
 const h=await fixture(t);let entered=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const unregister=h.kernel.capabilities.register('slow-tool-journal',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
 try{const pending=h.guard.before(call);await h.wait(async()=>entered);await h.dispatch('ai.collaboration.control@1',{runId:h.key.runId,action:'pause'});release();await assert.rejects(pending,/暂停|失效/u);}finally{release();unregister();}
});

test('tool completion is idempotent, rejects conflicting or raw receipts and cannot be downgraded by a late failure',async t=>{
 const h=await fixture(t),id=await h.guard.before(call),messages=[{role:'tool' as const,toolCallId:call.id,content:'result'}];await h.guard.after(id,true,messages);await h.guard.after(id,true,messages);await h.guard.after(id,false);assert.equal(((await h.records())['operation:'+id] as {status:string}).status,'completed');await assert.rejects(h.guard.after(id,true,[{...messages[0]!,content:'conflict'}]),/冲突/u);
 const receipt=(await h.records())['tool-receipt:'+id] as Record<string,unknown>;
 await assert.rejects(h.dispatch('ai.collaboration.tool.settle@2',{...receipt,receipt:{...(receipt.receipt as object),rawResult:'PRIVATE'}}),/Invalid|payload|字段|参数/u);
 await h.dispatch('ai.collaboration.tool.settle@2',{...receipt,body:'PRIVATE',identity:{version:1,epoch:99}});
 assert.equal('identity' in receipt,false);assert.equal(JSON.stringify(await h.records()).includes('PRIVATE'),false);
});

test('a paused tool admission is marked unknown and does not become a completed operation',async t=>{
 const h=await fixture(t);let entered=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const unregister=h.kernel.capabilities.register('slow-confirmation',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
 try{const pending=h.guard.before(call);await h.wait(async()=>entered);await h.dispatch('ai.collaboration.control@1',{runId:h.key.runId,action:'pause'});release();await assert.rejects(pending);const operations=Object.entries(await h.records()).filter(([key])=>key.startsWith('operation:'));assert.equal(operations.length,1);assert.equal((operations[0]![1] as {status:string}).status,'unknown');}finally{release();unregister();}
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationPolicyView,CollaborationTracePage } from '../src/protocols/ai-collaboration-execution.ts';
import type { CollaborationPlan,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AIGenerateRequest,AIGenerateResult } from '../src/protocols/ai.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { NetworkRequestNotSentError } from '../src/services/network-request-error.ts';

const output=(text:string):AIGenerateResult=>({text,provider:'fixture',model:'fixture',finishReason:'stop',usage:{inputTokens:100,outputTokens:50}});
const role=(ref:string,upstreamRefs:string[]=[],inputNodeIds:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'编写'+ref,upstreamRefs,inputNodeIds,memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
async function harness(t:{after(fn:()=>Promise<void>):void},generate:(r:AIGenerateRequest,signal?:AbortSignal)=>Promise<AIGenerateResult>=async()=>output('真实成果')){
 const provider={manifest:defineManifest('execution-fixture','fixture',{providesCapabilities:['ai.generate@1']}),start(c:import('../src/core/contracts.ts').PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:generate});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()]);await kernel.start();
 t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
 const ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
 const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const policy=()=>ask<CollaborationPolicyView>('ai.collaboration.policy@1');
 const setPolicy=async(changes:Partial<CollaborationPolicyView['policy']>,runId?:string)=>{const p=await policy();return dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,policy:{...p.policy,...changes},...runId?{runId}:{}});};
 const plan=async(tasks:CollaborationPlan['tasks'],concurrency=2)=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency,tasks});
 const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<500;i++){const s=await state();if(predicate(s))return s;await new Promise(r=>setTimeout(r,10));}assert.fail('未进入预期状态：'+JSON.stringify(await state()));};
 const trace=(cardId?:string,args:Record<string,unknown>={})=>ask<CollaborationTracePage>('ai.collaboration.trace@1',{...cardId?{cardId}:{},...args});
 return{kernel,dispatch,ask,state,policy,setPolicy,plan,wait,trace};
}

test('manual rework paused before network admission preserves its draft through save and explicit resume',async t=>{
 let entered=false,release!:()=>void,drafts=0;const gate=new Promise<void>(r=>{release=r;}),seen:string[]=[];t.after(()=>release());
 const h=await harness(t,async request=>{const review=request.messages.some(m=>m.content.startsWith('任务要求：\n编写R'));if(review)return output(JSON.stringify({outputs:[{body:'Accepted'}],loopVerdict:{version:1,passed:true,feedback:''}}));const raw=JSON.stringify(request);seen.push(raw);if(++drafts===2){entered=true;await gate;try{await request.dispatchGuard?.beforeSend();}catch(error){throw new NetworkRequestNotSentError(error);}}return output('Draft');});
 await h.plan([role('A'),{...role('R',['A']),loopEnabled:true,loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3}}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),card=done.graph.cards[0]!,source=done.run!.tasks[card.id]!.outputs[0]!;await h.dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:card.id,mode:'edit',targetId:source.id});await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:source.length,insert:'UNSENT_MANUAL_REVISION_419',expectedRevision:source.revision});await h.dispatch('ai.workflow.continue@1',{runId:done.run!.id,cardId:card.id});await h.wait(()=>entered);await h.dispatch('ai.collaboration.control@1',{runId:done.run!.id,action:'pause'});release();await h.wait(s=>s.run!.tasks[card.id]!.status==='waiting');const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));await h.dispatch('system.document.replace',saved);await new Promise(r=>setTimeout(r,100));const before=drafts;await h.dispatch('ai.collaboration.control@1',{runId:done.run!.id,action:'resume'});await h.wait(s=>s.run?.state==='completed');assert.equal(drafts,before+1);assert.match(seen.at(-1)!,/UNSENT_MANUAL_REVISION_419/);
});

test('a run request cap blocks downstream before HTTP, retains spend and can be explicitly raised',async t=>{
 const calls:AIGenerateRequest[]=[];const h=await harness(t,async r=>{calls.push(r);return output('上游事实'+calls.length);});
 await h.setPolicy({maxRequests:1});await h.plan([role('大纲'),role('卷纲',['大纲'])]);await h.dispatch('ai.collaboration.start@1');
 const blocked=await h.wait(s=>Object.values(s.run!.tasks).some(x=>x.status==='failed'));
 const [a,b]=blocked.graph.cards;assert.equal(calls.length,1);assert.equal(blocked.run!.tasks[a!.id]!.status,'published');assert.match(blocked.run!.tasks[b!.id]!.error!,/预算/);
 const p=await h.policy();assert.equal(p.ledger!.requests,1);assert.equal(p.ledger!.usedTokens,150);assert.equal(p.ledger!.reservedTokens,0);
 await h.setPolicy({maxRequests:3},blocked.run!.id);await h.dispatch('ai.collaboration.retry@1',{runId:blocked.run!.id,cardId:b!.id});
 const done=await h.wait(s=>s.run?.state==='completed');assert.equal(calls.length,2);assert.equal((await h.policy()).ledger!.requests,2);assert.equal((await h.policy()).ledger!.usedTokens,300);
 assert.equal(done.run!.tasks[b!.id]!.inputs[0]!.id,done.run!.tasks[a!.id]!.outputs[0]!.id);
 assert.match(JSON.stringify(calls[1]),/上游事实1/);
});

test('parallel calls reserve a shared token budget atomically before either response',async t=>{
 let calls=0,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});t.after(()=>release());
 const h=await harness(t,async()=>{calls++;await gate;return output('成果');});
 await h.setPolicy({maxTokens:14000});await h.plan([role('甲'),role('乙')]);await h.dispatch('ai.collaboration.start@1');
 const blocked=await h.wait(s=>Object.values(s.run!.tasks).some(x=>x.status==='failed'));assert.equal(calls,1);assert(blocked.run!.paused);
 const ledger=(await h.policy()).ledger!;assert.equal(ledger.requests,1);assert(ledger.reservedTokens>0);assert(ledger.reservedTokens<=14000);
 release();await h.wait(s=>Object.values(s.run!.tasks).some(x=>!!x.delivery));assert.equal(calls,1);assert.equal((await h.policy()).ledger!.reservedTokens,0);
});

test('unknown transport usage stays charged, late settlement replaces it exactly once',async t=>{
 const h=await harness(t,async()=>{throw new Error('连接中断，服务端可能已执行');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');
 const failed=await h.wait(s=>Object.values(s.run!.tasks).some(x=>x.status==='failed'));const before=await h.trace();
 assert.equal(before.ledger!.requests,1);assert(before.ledger!.usedTokens>0);assert.equal(before.ledger!.reservedTokens,0);
 const event=before.events.find(x=>x.kind==='request-unknown')!;assert(event.requestId);
 await h.dispatch('ai.collaboration.request.settle@1',{runId:failed.run!.id,requestId:event.requestId,tokens:321});
 await h.dispatch('ai.collaboration.request.settle@1',{runId:failed.run!.id,requestId:event.requestId,tokens:321});
 assert.equal((await h.policy()).ledger!.usedTokens,321);assert.equal((await h.policy()).ledger!.requests,1);
});

test('a locally cancelled network admission releases token reservation with evidence of zero send',async t=>{
 const h=await harness(t,async()=>{throw new NetworkRequestNotSentError(new DOMException('cancelled while queued','AbortError'));});await h.plan([role('排队')]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>Object.values(s.run!.tasks).some(x=>x.status==='failed'));
 const trace=await h.trace();assert.equal(trace.ledger!.usedTokens,0);assert.equal(trace.ledger!.reservedTokens,0);assert.equal(trace.ledger!.pending.length,0);assert(!trace.events.some(e=>e.kind==='request-unknown'));
});

test('cancelling a workflow while its generation is still queued records zero usage after task cancellation',async t=>{
 let entered=false;
 const h=await harness(t,async(_request,signal)=>{entered=true;return new Promise((_resolve,reject)=>{const abort=()=>reject(new NetworkRequestNotSentError(signal?.reason));signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});});
 await h.plan([role('排队'),role('下游',['排队'])]);await h.dispatch('ai.collaboration.start@1');const started=await h.wait(()=>entered);
 await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'cancel'});
 for(let i=0;i<100&&(await h.policy()).ledger!.pending.length;i++)await new Promise(r=>setTimeout(r,10));
 await new Promise(r=>setTimeout(r,30));const ledger=(await h.policy()).ledger!;
 assert.equal(ledger.pending.length,0);assert.equal(ledger.reservedTokens,0);assert.equal(ledger.usedTokens,0,'A cancelled unsent request must not remain charged as unknown');assert.equal((await h.state()).run!.state,'cancelled');
});

test('a known late generation receipt settles a cancelled run without publishing or replaying it',async t=>{
 let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});t.after(()=>release());
 const h=await harness(t,async()=>{entered=true;await gate;return output('取消后的迟到成果');});await h.plan([role('甲'),role('乙',['甲'])]);await h.dispatch('ai.collaboration.start@1');const started=await h.wait(()=>entered);
 await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'cancel'});release();
 for(let i=0;i<100&&(await h.policy()).ledger!.usedTokens!==150;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal((await h.policy()).ledger!.usedTokens,150);assert.equal((await h.policy()).ledger!.requests,1);assert.equal((await h.state()).run!.tasks[started.graph.cards[0]!.id]!.outputs.length,0);
});

test('pausing an unsent request defers it without a failed task and explicit resume starts a fresh admission',async t=>{
 let queued=false,release!:()=>void,calls=0,admissions=0;const gate=new Promise<void>(r=>{release=r;});t.after(()=>release());
 const h=await harness(t,async(request)=>{if(++admissions===1){queued=true;await gate;}try{await request.dispatchGuard?.beforeSend();}catch(error){throw new NetworkRequestNotSentError(error);}calls++;return output('已发送的成果');});
 await h.plan([role('排队'),role('下游',['排队'])]);await h.dispatch('ai.collaboration.start@1');const started=await h.wait(()=>queued);await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'pause'});release();
 const deferred=await h.wait(s=>s.run!.tasks[started.graph.cards[0]!.id]!.status!=='running');const task=deferred.run!.tasks[started.graph.cards[0]!.id]!;
 assert.equal(task.status,'waiting');assert.equal(calls,0);assert.equal((await h.policy()).ledger!.usedTokens,0);assert(deferred.run!.paused);
 await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'resume'});await h.wait(s=>s.run?.state==='completed');assert.equal(calls,2);assert.equal((await h.policy()).ledger!.requests,3);
});

test('late receipt from a replaced book cannot mutate a reopened copy with the same run and request IDs',async t=>{
 let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});t.after(()=>release());const h=await harness(t,async()=>{entered=true;await gate;return output('旧页面迟到成果');});
 await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>entered);
 const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));await h.dispatch('system.document.replace',saved);await h.wait(s=>!!s.run?.paused&&Object.values(s.run.tasks).some(task=>task.status==='failed'));
 await new Promise(r=>setTimeout(r,20));const ledger=await h.policy();release();await new Promise(r=>setTimeout(r,80));assert.deepEqual((await h.policy()).ledger,ledger.ledger);
});

test('bound settlement rejects a mismatched lease and settles an unknown request exactly once',async t=>{
 const h=await harness(t,async()=>{throw new Error('unknown remote result');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'));
 const source=await h.ask<ProjectSource>('system.project.source'),receipt=Object.entries(source.document.namespaces.aiCollaboration!).find(([key])=>key.startsWith('request:'))![1] as import('../src/protocols/ai-collaboration-execution.ts').CollaborationRequestReceipt,identity=(await h.ask<import('../src/protocols/files.ts').DocumentRevisionSnapshot>('system.document.revision')).identity!;
 const input={version:2,...Object.fromEntries(['runId','cardId','attempt','leaseId'].map(key=>[key,receipt[key as keyof typeof receipt]])),requestId:receipt.id,identity,tokens:321};
 await assert.rejects(h.dispatch('ai.collaboration.request.settle@2',{...input,leaseId:'wrong-lease'}),/不匹配/u);await h.dispatch('ai.collaboration.request.settle@2',input);await h.dispatch('ai.collaboration.request.settle@2',input);assert.equal((await h.policy()).ledger!.usedTokens,321);assert.equal((await h.policy()).ledger!.requests,1);
});

test('pausing immediately after start does not fail cards that have only been claimed',async t=>{
 const h=await harness(t);await h.plan(Array.from({length:8},(_,i)=>role('并行'+i)),8);await h.dispatch('ai.collaboration.start@1');const started=await h.state();await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'pause'});await new Promise(r=>setTimeout(r,60));assert.equal(Object.values((await h.state()).run!.tasks).filter(task=>task.status==='failed').length,0);await h.dispatch('ai.collaboration.control@1',{runId:started.run!.id,action:'resume'});await h.wait(s=>s.run?.state==='completed');
});

test('selected skill revisions invalidate their role and downstream while unselected skills do not',async t=>{
 const h=await harness(t),skill=await h.dispatch<import('../src/protocols/ai-skills.ts').AISkillDescriptor>('ai.skills.create@3',{version:3,name:'写作规则',description:'保持设定',instructions:'按输入完成任务',automation:{version:3,capabilities:[]}});
 await h.plan([{...role('甲'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}},role('乙',['甲'])]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
 await h.dispatch('ai.skills.create@3',{version:3,name:'不相关',description:'未选择',instructions:'没有影响',automation:{version:3,capabilities:[]}});await new Promise(r=>setTimeout(r,60));assert.equal((await h.state()).run!.state,'completed');
 await h.dispatch('ai.skills.update@2',{version:2,id:skill.id,expectedRevision:skill.revision,name:skill.name,description:skill.description,instructions:'按新的方式完成任务',automation:{version:3,capabilities:[]}});
 const stale=await h.wait(s=>Object.values(s.run!.tasks).every(x=>!!x.stale));assert(stale.run!.paused);assert.match(stale.run!.tasks[stale.graph.cards[0]!.id]!.stale!.reason,/规则/);
});

test('group membership changes invalidate consumers and downstream without affecting other completed work',async t=>{
 const h=await harness(t),ids:string[]=[];for(const title of ['甲','乙','丙'])ids.push((await h.dispatch<{id:string}>('node.create',{title,body:title+'资料'})).id);
 await h.dispatch('selection.set',{ids:ids.slice(0,2)});await h.dispatch('group.create',{title:'输入组'});const group=(await h.kernel.capabilities.request<import('../src/protocols/groups.ts').GroupRecord[]>('groups.list@1'))[0]!;
 await h.plan([{...role('读组'),objectBindings:{version:1,inputGroupIds:[group.id],insertionGroupIds:[]}},role('下游',['读组']),role('无关')]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
 await h.dispatch('group.membership.add',{groupId:group.id,nodeIds:[ids[2]!]});const stale=await h.wait(s=>!!s.run!.tasks[s.graph.cards[1]!.id]!.stale);
 assert(stale.run!.tasks[stale.graph.cards[0]!.id]!.stale!.sourceIds.includes(group.id));assert.equal(stale.run!.tasks[stale.graph.cards[2]!.id]!.status,'published');
 await h.dispatch('ai.collaboration.rerunAffected@1',{runId:stale.run!.id});const done=await h.wait(s=>s.run?.state==='completed');assert.equal(done.run!.tasks[done.graph.cards[0]!.id]!.inputs.length,3);
});

test('legacy completed v6 runs are rejected without model replay or replacing the current run',async t=>{
 let calls=0;const h=await harness(t,async()=>{calls++;return output('旧书成果');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
 const source=structuredClone(await h.ask<ProjectSource>('system.project.source'));const ns=source.document.namespaces.aiCollaboration!;const run=ns['run:'+done.run!.id] as NonNullable<CollaborationState['run']>;delete run.definition;for(const task of Object.values(run.tasks))delete task.lease;for(const key of Object.keys(ns))if(/^(?:execution:|request:|trace:|seen:|observedRun:|attempt:|candidate:)/u.test(key))delete ns[key];
 source.plugins.find(p=>p.id==='ai-assistant')!.dataVersion=6;await assert.rejects(h.dispatch('system.document.replace',await parseProject(await serializeProject(source))),/只支持当前数据版本/u);
 assert.equal(calls,1);assert.equal((await h.state()).run!.state,'completed');assert.equal(Object.hasOwn((await h.policy()).ledger!,'legacy'),false);
});

test('an imported staged reference cannot read or delete other orchestration data',async t=>{
 const h=await harness(t);await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
 const source=structuredClone(await h.ask<ProjectSource>('system.project.source'));const ns=source.document.namespaces.aiCollaboration!,run=ns['run:'+done.run!.id] as NonNullable<CollaborationState['run']>;run.state='running';run.paused=true;const task=run.tasks[done.graph.cards[0]!.id]!;task.status='failed';task.delivery={version:1,attempt:task.attempt,provider:'fixture',model:'fixture',chunks:[['graph']]};
 await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));assert.match((await h.state()).error!,/暂存协议/);await assert.rejects(h.dispatch('ai.collaboration.retry@1',{runId:run.id,cardId:task.cardId}),/暂存协议/);
 assert.deepEqual((await h.ask<ProjectSource>('system.project.source')).document.namespaces.aiCollaboration!.graph,ns.graph);
});

test('edits invalidate descendants; rerun preserves independent work and old artifacts with exact new source revisions',async t=>{
 const calls:AIGenerateRequest[]=[];const h=await harness(t,async r=>{calls.push(r);return output('成果'+calls.length);});
 const input=await h.dispatch<{id:string}>('node.create',{title:'约束',body:'最初事实'});
 await h.plan([role('大纲',[],[input.id]),role('正文',['大纲']),role('独立')]);await h.dispatch('ai.collaboration.start@1');
 const first=await h.wait(s=>s.run?.state==='completed');const [a,b,c]=first.graph.cards,old=Object.values(first.run!.tasks).flatMap(x=>x.outputs.map(y=>y.id));
 await h.dispatch('content.applyDelta',{nodeId:input.id,expectedRevision:first.run!.tasks[a!.id]!.inputs[0]!.revision,start:0,deleteCount:0,insert:'更新事实'});
 const stale=await h.wait(s=>!!s.run!.tasks[b!.id]!.stale);assert(stale.run!.tasks[a!.id]!.stale);assert.equal(stale.run!.tasks[c!.id]!.status,'published');assert.equal(calls.length,3);
 await h.dispatch('ai.collaboration.rerunAffected@1',{runId:first.run!.id});const done=await h.wait(s=>s.run?.state==='completed');
 assert.equal(calls.length,5);assert.deepEqual(done.run!.tasks[c!.id]!.outputs,first.run!.tasks[c!.id]!.outputs);
 assert.equal(done.run!.tasks[a!.id]!.inputs[0]!.revision,first.run!.tasks[a!.id]!.inputs[0]!.revision+1);assert.match(JSON.stringify(calls.slice(3)),/更新事实/);
 const summaries=await h.kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');assert(old.every(id=>summaries.some(x=>x.id===id)));
 assert.equal(done.run!.tasks[b!.id]!.inputs[0]!.id,done.run!.tasks[a!.id]!.outputs[0]!.id);assert.equal((await h.policy()).ledger!.requests,5);
 const trace=await h.trace(a!.id);assert(trace.events.length<=20);assert.equal(trace.task!.inputs[0]!.revision,done.run!.tasks[a!.id]!.inputs[0]!.revision);assert.doesNotMatch(JSON.stringify(trace),/最初事实|更新事实/);
 const history=await h.trace(a!.id,{attempt:first.run!.tasks[a!.id]!.attempt});assert.equal(history.task!.inputs[0]!.revision,first.run!.tasks[a!.id]!.inputs[0]!.revision);
 await assert.rejects(h.trace(a!.id,{attempt:first.run!.tasks[c!.id]!.attempt}),/不属于/);
});

test('a staged candidate survives unavailable canvas operations and reload; retry publishes with zero extra model calls',async t=>{
 let calls=0,enter!:()=>void,release!:()=>void;const entered=new Promise<void>(r=>{enter=r;}),gate=new Promise<void>(r=>{release=r;});t.after(()=>release());
 const h=await harness(t,async()=>{calls++;enter();await gate;return output('已计费且必须复用的成果');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');await entered;
 await h.kernel.plugins.stop('canvas-control');release();const failed=await h.wait(s=>Object.values(s.run!.tasks).some(x=>x.status==='failed'&&!!x.delivery));const card=failed.graph.cards[0]!;
 assert.equal(calls,1);assert(failed.run!.tasks[card.id]!.delivery!.chunks.length);
 const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));await h.kernel.plugins.start('canvas-control');await h.dispatch('system.document.replace',saved);
 await h.wait(s=>!!s.run?.paused&&!!s.run.tasks[card.id]!.delivery?.held);assert.equal(calls,1);
 await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:card.id});const done=await h.wait(s=>s.run?.state==='completed');assert.equal(calls,1);assert.equal((await h.policy()).ledger!.requests,1);
 const item=done.run!.tasks[card.id]!;assert.equal(item.delivery,undefined);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:item.outputs[0]!.id,start:0,length:100})).text,'已计费且必须复用的成果');
 const count=(await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length;await h.dispatch('ai.collaboration.finish@1',{runId:done.run!.id,cardId:card.id,attempt:item.attempt});assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length,count);
});

test('undo holds staged publication and never refunds or replays model usage',async t=>{
 let calls=0;const h=await harness(t,async()=>{calls++;return output('可撤销成果');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
 const spent=(await h.policy()).ledger!;await h.dispatch('history.undo');await h.wait(s=>!!s.run?.paused);await new Promise(r=>setTimeout(r,80));
 assert.equal(calls,1);assert.equal((await h.policy()).ledger!.requests,spent.requests);assert.equal((await h.policy()).ledger!.usedTokens,spent.usedTokens);
 assert((await h.state()).run!.tasks[done.graph.cards[0]!.id]!.delivery);await h.dispatch('history.redo');await h.wait(s=>s.run?.state==='completed');assert.equal(calls,1);
});

test('incomplete saved candidate fails explicitly after resume instead of hanging or regenerating',async t=>{
 let calls=0;const h=await harness(t,async()=>{calls++;return output('已付费成果');});await h.plan([role('甲')]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
 await h.dispatch('history.undo');await h.wait(s=>!!s.run?.paused);const source=structuredClone(await h.ask<ProjectSource>('system.project.source')),ns=source.document.namespaces.aiCollaboration!;const run=ns['run:'+done.run!.id] as NonNullable<CollaborationState['run']>;const task=run.tasks[done.graph.cards[0]!.id]!;delete ns[task.delivery!.chunks[0]![0]!];
 await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));await h.wait(s=>!!s.run?.paused);await h.dispatch('ai.collaboration.control@1',{runId:run.id,action:'resume'});
 const failed=await h.wait(s=>s.run?.tasks[task.cardId]?.status==='failed');assert.match(failed.run!.tasks[task.cardId]!.error!,/暂存不完整/);assert.equal(calls,1);assert(failed.run!.tasks[task.cardId]!.delivery);
});

test('malformed native topology and future budget protocols stop before any model request without dropping data',async t=>{
 let calls=0;const h=await harness(t,async()=>{calls++;return output('不会执行');});await h.plan([role('甲'),role('乙',['甲'])]);
 const source=structuredClone(await h.ask<ProjectSource>('system.project.source'));const ns=source.document.namespaces.aiCollaboration!;const graph=ns.graph as CollaborationState['graph'];graph.cards[1]!.upstreamIds=[];
 await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));await assert.rejects(h.dispatch('ai.collaboration.start@1'),/连线与任务绑定不一致/);assert.equal(calls,0);
 ns.executionPolicy={version:2,revision:0,policy:{version:2}};await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));await assert.rejects(h.policy(),/版本不兼容/);assert.equal(calls,0);
 assert.deepEqual((await h.ask<ProjectSource>('system.project.source')).document.namespaces.aiCollaboration!.executionPolicy,ns.executionPolicy);
});

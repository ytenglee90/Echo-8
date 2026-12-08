import assert from 'node:assert/strict';
import test from 'node:test';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {defineManifest} from '../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {migrateCollaborationGroupOutputs} from '../src/plugins/ai-assistant/collaboration-output-migration.ts';
import {parseProject,serializeProject} from '../src/plugins/import-export/codec.ts';
import {isTitleConnection,type ConnectionGraphSnapshot} from '../src/protocols/connections.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../src/protocols/ai.ts';
import type {CollaborationPlan,CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {GroupRecord} from '../src/protocols/groups.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import {assertCollaborationExecution} from '../src/protocols/ai-collaboration-execution.ts';

const slots=(request:AIGenerateRequest):string[]=>JSON.parse(request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.split('\n成果标题（按顺序）：')[1]!);
const result=(request:AIGenerateRequest):AIGenerateResult=>{const titles=slots(request),bodies=titles.map((title,index)=>({body:`独立成果 ${index+1}：${title}`}));return {provider:'fixture',model:'local',finishReason:'stop',text:bodies.length===1?bodies[0]!.body:JSON.stringify({outputs:bodies})};};
const role=(ref:string,upstreamRefs:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:ref,upstreamRefs,inputNodeIds:[],memorySourceIds:[],outputTitles:['任务成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
const loopResult=(bodies:string[],passed:boolean,feedback=''):AIGenerateResult=>({provider:'fixture',model:'local',finishReason:'stop',text:JSON.stringify({outputs:bodies.map(body=>({body})),loopVerdict:{version:1,passed,feedback}})});
async function harness(t:{after(fn:()=>Promise<void>):void},generate?:(request:AIGenerateRequest)=>Promise<AIGenerateResult>){
 const requests:AIGenerateRequest[]=[];
 const provider={manifest:defineManifest('group-output-fixture','fixture',{providesCapabilities:['ai.generate@1']}),start(context:import('../src/core/contracts.ts').PluginContext){context.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async request=>{requests.push(request);return generate?generate(request):result(request);}});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()]);await kernel.start();
 t.after(async()=>{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);});
 const dispatch=<T=unknown>(type:string,input?:unknown)=>kernel.router.dispatch<T>(type,input,'core.test'),ask=<T=unknown>(type:string,input?:unknown)=>kernel.router.ask<T>(type,input,'core.test');
 const state=()=>ask<CollaborationState>('ai.collaboration.state@1'),groups=()=>kernel.capabilities.request<GroupRecord[]>('groups.list@1');
 const node=async(title:string,body=title,presentation?:'text-box')=>{const {id}=await dispatch<{id:string}>('node.create',{title,body});if(presentation)await dispatch('node.presentation.set',{id,presentation});return id;};
 const group=async(title:string,ids:string[])=>{await dispatch('selection.set',{ids});await dispatch('group.create',{title});return (await groups()).find(g=>g.title===title)!;};
 const plan=async(tasks:CollaborationPlan['tasks'])=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});
 const connect=(from:string,to:string,fromKind?:'group'|'assistant',toKind?:'group'|'assistant')=>dispatch('connection.create',{from:{nodeId:from,...fromKind?{kind:fromKind}:{},side:'right'},to:{nodeId:to,...toKind?{kind:toKind}:{},side:'left'}});
 const body=async(id:string)=>(await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start:0,length:1000})).text;
 const wait=async(predicate:(state:CollaborationState)=>boolean)=>{for(let i=0;i<400;i++){const current=await state();if(predicate(current))return current;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail(JSON.stringify(await state()));};
 const save=async()=>parseProject(await serializeProject(await ask<ProjectSource>('system.project.source')));
 return {kernel,dispatch,ask,state,node,group,groups,plan,connect,body,wait,save,requests};
}

test('a native return from a two-member output group loops atomically, persists and releases both final outputs once',async t=>{
 let round=0;const calls:string[]=[];
 const h=await harness(t,async request=>{
  const name=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.split('\n')[1]!;calls.push(name);
  if(name==='B'){round++;assert.equal(slots(request).length,2);return loopResult(['甲定稿'+round,'乙定稿'+round],round===2,round===1?'GROUP-FEEDBACK':'');}
  if(name==='A'&&round===1)assert.match(JSON.stringify(request.messages),/GROUP-FEEDBACK/u);
  if(name==='C'){assert.equal(round,2);assert.match(JSON.stringify(request.messages),/甲定稿2/u);assert.match(JSON.stringify(request.messages),/乙定稿2/u);assert.doesNotMatch(JSON.stringify(request.messages),/甲定稿1/u);}
  return {provider:'fixture',model:'local',finishReason:'stop',text:name+'稿件'};
 });
 const a=await h.node('甲','甲原文'),b=await h.node('乙','乙原文'),group=await h.group('双份成果',[a,b]);
 await h.plan([role('A'),{...role('B',['A']),agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},role('C',['B'])]);
 const [entry,controller,consumer]=(await h.state()).graph.cards;
 await h.connect(controller!.id,group.id,'assistant','group');const before=await h.state(),history=h.kernel.history.getState().undoCount;
 await h.connect(controller!.id,entry!.id,'assistant','assistant');assert.equal(h.kernel.history.getState().undoCount,history+1);
 assert.equal((await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.filter(edge=>edge.control).length,1);
 await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph,before.graph);await h.dispatch('history.redo');
 await h.dispatch('system.document.replace',await h.save());await h.dispatch('ai.collaboration.startFrom@1',{cardId:consumer!.id});
 const done=await h.wait(s=>s.run?.state==='completed');assert.deepEqual(calls,['A','B','A','B','C']);
 assert.deepEqual(done.run!.loops![controller!.id]!.history.map(item=>item.verdict.passed),[false,true]);
 assert.deepEqual(done.run!.tasks[controller!.id]!.outputs.map(source=>source.id),[a,b]);assert.equal(await h.body(a),'甲定稿2');assert.equal(await h.body(b),'乙定稿2');assert.deepEqual((await h.groups())[0],group);
 await h.dispatch('system.document.replace',await h.save());assert.deepEqual((await h.state()).run,done.run);assert.equal(calls.length,5);
});

test('sequenced loop verdicts survive manual publication, a failed item retry and reload without letting a last passing item erase an earlier rejection',async t=>{
 let secondFailed=false;const calls:string[]=[];let reviews=0;
 const h=await harness(t,async request=>{
  const instruction=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content,name=instruction.split('\n')[1]!;calls.push(name);
  if(name!=='B'){if(name==='C')assert.equal(reviews,4);return {provider:'fixture',model:'local',finishReason:'stop',text:name+'稿件'};}
  const title=slots(request)[0]!;assert.equal(slots(request).length,1);
  if(title.startsWith('乙')&&!secondFailed){secondFailed=true;throw new Error('第二份暂时失败');}
  reviews++;return loopResult([title.split('（')[0]+'定稿'+reviews],reviews!==1,reviews===1?'FIRST-ITEM-REJECT':'');
 });
 const a=await h.node('甲'),b=await h.node('乙'),group=await h.group('逐份成果',[a,b]);
 await h.plan([role('A'),{...role('B',['A']),sequence:{version:1},autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']},objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id},loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3}},role('C',['B'])]);
 const [,controller,consumer]=(await h.state()).graph.cards;await h.dispatch('ai.collaboration.start@1');
 for(let item=0;item<4;item++){
  const current=await h.wait(s=>s.run?.tasks[controller!.id]?.status==='review'),task=current.run!.tasks[controller!.id]!;
  assert.equal(current.run!.tasks[consumer!.id]!.status,'waiting');assert.equal(current.run!.loops![controller!.id]!.history.length,item<2?0:1);
  if(item===1){assert.equal(task.sequence!.completed[0]!.loopVerdict!.passed,false);await h.dispatch('system.document.replace',await h.save());await h.wait(s=>s.run?.paused===true);assert.equal(reviews,2);await h.dispatch('ai.collaboration.control@1',{runId:current.run!.id,action:'resume'});}
  await h.dispatch('ai.collaboration.publish@1',{runId:current.run!.id,cardId:controller!.id,attempt:task.attempt});
  if(item===0){
   const failed=await h.wait(s=>s.run?.tasks[controller!.id]?.status==='failed');assert.equal(failed.run!.tasks[controller!.id]!.sequence!.completed.length,1);assert.equal(await h.body(a),'甲定稿1');
   await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:controller!.id});
  }
 }
 const done=await h.wait(s=>s.run?.state==='completed'),loop=done.run!.loops![controller!.id]!,task=done.run!.tasks[controller!.id]!;
 assert.deepEqual(loop.history.map(item=>item.verdict.passed),[false,true]);assert.match(loop.history[0]!.verdict.feedback,/第 1 份：FIRST-ITEM-REJECT/u);
 assert.deepEqual(task.sequence!.completed.map(item=>item.loopVerdict),[{version:1,passed:true,feedback:''},{version:1,passed:true,feedback:''}]);assert.equal(task.loopVerdict!.passed,true);
 assert.equal(calls.filter(name=>name==='A').length,2);assert.equal(calls.filter(name=>name==='B').length,5);assert.equal(calls.filter(name=>name==='C').length,1);assert.deepEqual((await h.groups())[0],group);
 await h.dispatch('system.document.replace',await h.save());assert.deepEqual((await h.state()).run!.tasks[controller!.id]!.sequence,task.sequence);
 const source=await h.save(),older=createAIAssistantPlugin();older.manifest.dataVersion=17;older.migrations=older.migrations!.filter(m=>m.to<=17);
 const oldKernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),older]);await oldKernel.start();try{await assert.rejects(oldKernel.router.dispatch('system.document.replace',source,'core.test'),/数据版本 26 高于/u);}finally{for(const plugin of oldKernel.plugins.list().reverse())if(plugin.status==='active')await oldKernel.plugins.stop(plugin.id);}
});

for(const invalid of ['missing-output','missing-verdict'] as const)test(`a ${invalid} loop reply never partially overwrites a group or releases downstream`,async t=>{
 const h=await harness(t,async request=>slots(request).length===2?{provider:'fixture',model:'local',finishReason:'stop',text:JSON.stringify({outputs:[{body:'甲新稿'},...invalid==='missing-verdict'?[{body:'乙新稿'}]:[]],...invalid==='missing-output'?{loopVerdict:{version:1,passed:true,feedback:''}}:{}})}:result(request));
 const a=await h.node('甲','甲原文'),b=await h.node('乙','乙原文'),group=await h.group('成果',[a,b]);
 await h.plan([role('A'),{...role('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:2},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']},objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}},role('C',['B'])]);
 await h.dispatch('ai.collaboration.start@1');const failed=await h.wait(s=>s.run?.tasks[s.graph.cards[1]!.id]?.status==='failed');assert.equal(await h.body(a),'甲原文');assert.equal(await h.body(b),'乙原文');assert.equal(h.requests.length,2);assert.equal(failed.run!.tasks[failed.graph.cards[2]!.id]!.status,'waiting');assert.equal(failed.run!.loops![failed.graph.cards[1]!.id]!.history.length,0);
});

test('the pictured six-task graph writes group members 3 and 6 and independent 2 without changing membership or dependencies',async t=>{
 const h=await harness(t,async request=>{const current=await h.state(),name=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.split('\n')[1]!,card=current.graph.cards.find(c=>c.name===name)!;assert(card.upstreamIds.every(id=>current.run!.tasks[id]!.status==='published'));return result(request);});
 const ids:Record<number,string>={};for(const n of [1,4,5,3,6,2])ids[n]=await h.node('新节点'+n,'原文'+n,n===5?'text-box':undefined);
 const input=await h.group('输入组',[ids[1]!,ids[4]!]),output=await h.group('输出组',[ids[3]!,ids[6]!]);
 await h.plan([role('AI1'),role('AI2',['AI1']),role('AI3',['AI2']),role('AI4',['AI3']),role('AI5',['AI1']),role('AI6',['AI5'])]);
 const cards=(await h.state()).graph.cards,card=(name:string)=>cards.find(c=>c.name===name)!;
 await h.connect(input.id,card('AI2').id,'group','assistant');await h.connect(ids[5]!,card('AI2').id,undefined,'assistant');await h.connect(card('AI3').id,output.id,'assistant','group');await h.connect(card('AI3').id,ids[2]!,'assistant');
 await h.dispatch('ai.collaboration.startFrom@1',{cardId:card('AI1').id});const done=await h.wait(s=>s.run?.state==='completed');
 assert.equal(h.requests.length,6);const three=done.run!.tasks[card('AI3').id]!,two=done.run!.tasks[card('AI2').id]!;
 assert.deepEqual(three.outputs.map(s=>s.id),[ids[3],ids[6],ids[2]]);assert.deepEqual(two.inputs.filter(s=>s.relation==='insert').map(s=>s.id).sort(),[ids[1],ids[4],ids[5]].sort());
 for(const [index,n]of [3,6,2].entries())assert.match(await h.body(ids[n]!),new RegExp('独立成果 '+(index+1)+'：新节点'+n));
 assert.deepEqual((await h.groups()).find(g=>g.id===output.id),output);
 for(const source of three.outputs)assert(done.run!.tasks[card('AI4').id]!.inputs.some(s=>s.id===source.id&&s.revision===source.revision));
 const edges=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert.equal(edges.connections.filter(e=>!isTitleConnection(e)).length,5);assert(!edges.connections.some(e=>e.from.nodeId===card('AI3').id&&[ids[3],ids[6]].includes(e.to.nodeId)));
});

test('overlapping group and direct targets are deduplicated by ID, textbox writes stay visible, and save/undo/redo retain the original group',async t=>{
 const h=await harness(t),a=await h.node('同名','原文甲'),b=await h.node('同名','隐藏正文','text-box'),c=await h.node('独立','原文丙'),group=await h.group('输出组',[a,b]);
 await h.plan([{...role('写入'),outputNodeIds:[a,c],outputTitles:['甲','丙'],objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);
 await h.dispatch('system.document.replace',await h.save());await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),task=Object.values(done.run!.tasks)[0]!;
 assert.deepEqual(task.outputs.map(s=>s.id),[a,b,c]);assert.equal(h.requests.length,1);assert.equal(new Set(slots(h.requests[0]!)).size,3);
 const summaries=await h.kernel.capabilities.request<import('../src/protocols/content.ts').ContentSummary[]>('content.summaries@1');assert.match(summaries.find(s=>s.id===b)!.title,/独立成果 2/u);assert.equal(await h.body(b),'隐藏正文');
 assert.deepEqual((await h.groups())[0],group);const after=await h.body(a);
 await h.dispatch('history.undo');assert.equal(await h.body(a),'原文甲');assert.equal(await h.body(c),'原文丙');assert.deepEqual((await h.groups())[0],group);
 await h.dispatch('history.redo');assert.equal(await h.body(a),after);assert.deepEqual((await h.groups())[0],group);
 const saved=await h.save();assert.equal(saved.manifest.plugins.find(p=>p.id==='ai-assistant')!.dataVersion,26);await h.dispatch('system.document.replace',saved);assert.equal((await h.state()).run?.state,'completed');assert.equal(h.requests.length,1);assert.deepEqual((await h.groups())[0],group);
});

for(const change of ['membership','text','delete'] as const)test(`a ${change} change during group generation blocks every stale output`,async t=>{
 let release!:(result:AIGenerateResult)=>void;const h=await harness(t,()=>new Promise(resolve=>{release=resolve;}));
 const a=await h.node('组内甲','原文甲'),b=await h.node('组内乙','原文乙'),c=await h.node('独立','原文丙'),extra=await h.node('新增','新增原文'),group=await h.group('输出组',[a,b]);
 await h.plan([{...role('写入'),outputNodeIds:[c],objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);
 try{
  if(change==='membership')await h.dispatch('group.membership.add',{groupId:group.id,nodeIds:[extra]});
  if(change==='text')await h.dispatch('content.applyDelta',{nodeId:a,start:0,deleteCount:3,insert:'用户新稿',expectedRevision:1});
  if(change==='delete')await h.dispatch('group.ungroup',{id:group.id});
 }finally{release(result(h.requests[0]!));}
 const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(task=>task.status==='failed'));
 assert(failed.run!.paused||Object.values(failed.run!.tasks).some(task=>!!task.error));assert.equal(await h.body(b),'原文乙');assert.equal(await h.body(c),'原文丙');assert.equal(h.requests.length,1);
 assert.equal(await h.body(a),change==='text'?'用户新稿':'原文甲');
});

test('sequential group outputs keep their slots through manual publication and never release downstream early',async t=>{
 const h=await harness(t),a=await h.node('甲'),b=await h.node('乙'),c=await h.node('独立'),group=await h.group('输出组',[a,b]);
 await h.plan([{...role('逐项'),sequence:{version:1},autoPublish:false,outputNodeIds:[c],objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}},role('下游',['逐项'])]);await h.dispatch('ai.collaboration.start@1');
 for(let index=0;index<3;index++){const review=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review'),card=review.graph.cards[0]!,task=review.run!.tasks[card.id]!;assert.equal(h.requests.length,index+1);assert.equal(review.run!.tasks[review.graph.cards[1]!.id]!.status,'waiting');await h.dispatch('ai.collaboration.publish@1',{runId:review.run!.id,cardId:card.id,attempt:task.attempt});}
 const done=await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,4);assert.equal(Object.values(done.run!.tasks)[0]!.sequence!.completed.length,3);assert.deepEqual((await h.groups())[0],group);
});

test('v9 migration retains completed results and opaque data but holds old group candidates and descendants',()=>{
 const run={version:1,state:'running',paused:false,graph:{version:1,cards:[{id:'a',objectBindings:{outputGroupId:'g'}},{id:'b',upstreamIds:['a']},{id:'c',upstreamIds:[]}]},tasks:{a:{status:'running',delivery:{version:1,held:false,chunks:[['candidate']]}},b:{status:'waiting'},c:{status:'published',outputs:['keep']}}};
 const data={aiCollaboration:{unknown:{keep:true},'run:active':run,'run:done':{...run,state:'completed'},'run:future':{version:99,state:'running',opaque:'keep'},'candidate:old':'保留候选'}};
 const migrated=migrateCollaborationGroupOutputs(data),next=migrated.aiCollaboration!['run:active'] as typeof run;
 assert.equal(next.paused,true);assert.equal(next.tasks.a.status,'failed');assert.equal(next.tasks.a.delivery.held,true);assert.equal(next.tasks.b.status,'failed');assert.deepEqual(next.tasks.c,run.tasks.c);assert.deepEqual(migrated.aiCollaboration!['run:done'],data.aiCollaboration['run:done']);assert.deepEqual(migrated.aiCollaboration!['run:future'],data.aiCollaboration['run:future']);assert.equal(migrated.aiCollaboration!['candidate:old'],'保留候选');assert.equal(run.paused,false);assert.deepEqual(migrateCollaborationGroupOutputs(migrated),migrated);
});

test('staged group outputs survive reload and retry publishes every original target without another request',async t=>{
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});t.after(()=>release());
 const h=await harness(t,async request=>{await gate;return result(request);}),a=await h.node('甲','旧甲'),b=await h.node('乙','旧乙'),c=await h.node('独立','旧丙'),group=await h.group('输出组',[a,b]);
 await h.plan([{...role('写入'),outputNodeIds:[c],objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>h.requests.length===1);
 await h.kernel.plugins.stop('canvas-control');release();const failed=await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'&&!!task.delivery)),card=failed.graph.cards[0]!,saved=await h.save();
 await h.kernel.plugins.start('canvas-control');await h.dispatch('system.document.replace',saved);await h.wait(s=>!!s.run?.paused&&!!s.run.tasks[card.id]!.delivery?.held);
 await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:card.id});const done=await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,1);assert.deepEqual(done.run!.tasks[card.id]!.outputs.map(source=>source.id),[a,b,c]);assert.deepEqual((await h.groups())[0],group);
 for(const id of [a,b,c])assert.match(await h.body(id),/独立成果/u);
 const task=done.run!.tasks[card.id]!;await h.dispatch('ai.collaboration.finish@1',{runId:done.run!.id,cardId:card.id,attempt:task.attempt});assert.deepEqual((await h.groups())[0],group);assert.equal(h.requests.length,1);
 const future=structuredClone(done.run!);future.tasks[card.id]!.outputTargets!.version=99 as 1;assert.throws(()=>assertCollaborationExecution(future),/输出目标协议/u);
 const outside=structuredClone(done.run!);outside.tasks[card.id]!.outputTargets!.nodeIds[0]='unbound-node';assert.throws(()=>assertCollaborationExecution(outside),/超出已绑定/u);
});

test('oversized group outputs stop before a model call without dropping members',async t=>{
 const h=await harness(t),ids:string[]=[];for(let i=0;i<21;i++)ids.push(await h.node('目标'+i,'保留'+i));const group=await h.group('输出组',ids);
 await h.plan([{...role('写入'),objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/20/u);
 assert.equal(h.requests.length,0);assert.deepEqual((await h.groups())[0],group);assert.equal(await h.body(ids[20]!),'保留20');
});

test('opening a v9 unfinished group run is rejected without replacing published results',async t=>{
 const h=await harness(t),a=await h.node('甲','旧甲'),b=await h.node('乙','旧乙'),c=await h.node('独立','旧丙'),group=await h.group('输出组',[a,b]);
 await h.plan([{...role('写入'),outputNodeIds:[c],objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
 const legacy=await h.save(),run=legacy.document.namespaces.aiCollaboration!['run:'+done.run!.id] as NonNullable<CollaborationState['run']>,card=done.graph.cards[0]!;
 legacy.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion=9;run.state='running';run.tasks[card.id]!.status='review';delete run.tasks[card.id]!.outputTargets;
 await assert.rejects(h.dispatch('system.document.replace',legacy),/数据迁移/u);assert.equal((await h.state()).run!.state,'completed');assert.equal(h.requests.length,1);assert.deepEqual((await h.groups())[0],group);assert.deepEqual((await h.state()).run!.tasks[card.id]!.outputs.map(source=>source.id),[a,b,c]);
});

test('retry cannot bypass a group output count mismatch in explicit sequential input mappings',async t=>{
 const h=await harness(t),a=await h.node('甲','旧甲'),b=await h.node('乙','旧乙'),group=await h.group('输出组',[a,b]);
 await h.plan([role('上游'),{...role('写入',['上游']),sequence:{version:1,inputs:[{upstreamId:'上游',outputIndexes:[[0]]}]},objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id}}]);await h.dispatch('ai.collaboration.start@1');
 const failed=await h.wait(s=>s.run?.tasks[s.graph.cards[1]!.id]?.status==='failed'),card=failed.graph.cards[1]!;assert.match(failed.run!.tasks[card.id]!.error!,/逐项输入映射/u);assert.equal(h.requests.length,1);
 await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:card.id});const repeated=await h.wait(s=>s.run?.tasks[card.id]?.status==='failed'||h.requests.length>1);
 assert.equal(repeated.run!.tasks[card.id]!.status,'failed');assert.equal(h.requests.length,1);assert.equal(await h.body(a),'旧甲');assert.equal(await h.body(b),'旧乙');assert.deepEqual((await h.groups())[0],group);
});

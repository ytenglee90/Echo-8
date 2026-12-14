import assert from 'node:assert/strict';
import test from 'node:test';
import {workflowHarness,workflowTask,generated} from './helpers/workflow-harness.ts';
import type {GroupRecord} from '../src/protocols/groups.ts';
import type {ConnectionGraphSnapshot} from '../src/protocols/connections.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import {projectExecution} from '../src/plugins/ai-assistant/execution-state.ts';

test('a submitted middle card starts there, leaves its empty manager alone and automatically hands off to empty downstream roles',async t=>{
  let release!:()=>void;
  const h=await workflowHarness(async request=>{
    const task=request.messages.find(message=>message.content.startsWith('任务要求：'))!.content;
    if(h.requests.length===1){assert.match(task,/写大纲 SUBMIT_241/u);await new Promise<void>(resolve=>{release=resolve;});return generated('OUTLINE_ACTUAL_241');}
    if(h.requests.length===2){assert.match(JSON.stringify(request.messages),/OUTLINE_ACTUAL_241/u);assert.match(task,/卷纲/u);return generated('VOLUME_ACTUAL_241');}
    assert.match(task,/EXISTING_CHAPTER_REQUIREMENT/u);assert.match(JSON.stringify(request.messages),/VOLUME_ACTUAL_241/u);return generated('CHAPTER_ACTUAL_241');
  });t.after(async()=>{release?.();await h.stop();});
  await h.plan(['协作经理','大纲','卷纲','章纲'].map((name,index)=>({...workflowTask(name,index?[['协作经理','大纲','卷纲'][index-1]!]:[]),instruction:index===3?'EXISTING_CHAPTER_REQUIREMENT':'',agentOptions:{version:1,mode:'auto',skillIds:index===3?['builtin/natural-expression']:[]}})));
  const before=(await h.state()).graph,entry=before.cards[1]!;
  await h.dispatch('ai.collaboration.submitTask@1',{cardId:entry.id,expectedRevision:before.revision,instruction:'写大纲 SUBMIT_241'});
  const pending=await h.wait(()=>!!release);assert.equal(h.requests.length,1);assert.equal(pending.run!.tasks[before.cards[0]!.id],undefined);assert.equal(pending.run!.tasks[before.cards[2]!.id]!.status,'waiting');
  assert.deepEqual(pending.graph.cards[0],before.cards[0]);assert.deepEqual(pending.graph.cards[1]!.upstreamIds,before.cards[1]!.upstreamIds);assert.deepEqual(pending.run!.graph.cards[0]!.upstreamIds,[]);
  release();const done=await h.wait(state=>state.run?.state==='completed');assert.equal(h.requests.length,3);assert.equal(Object.values(done.run!.tasks).filter(task=>task.status==='published').length,3);
  assert.equal(done.graph.cards[3]!.instruction,'EXISTING_CHAPTER_REQUIREMENT');assert.deepEqual(done.run!.entry,{version:1,cardId:entry.id,upstreamIds:before.cards[1]!.upstreamIds});
  assert.deepEqual(done.graph.cards[3]!.agentOptions.skillIds,['builtin/natural-expression']);
  await h.reopen();assert.equal(h.requests.length,3);assert.deepEqual((await h.state()).run!.entry,done.run!.entry);assert.equal(JSON.stringify((await h.state()).graph),JSON.stringify(done.graph));
});

test('middle-card submission retains required fan-in and stale revision fences without changing the graph or sending requests',async t=>{
  const h=await workflowHarness();t.after(h.stop);
  await h.plan([workflowTask('before'),{...workflowTask('entry',['before']),instruction:''},workflowTask('other'),workflowTask('join',['entry','other'])]);const before=(await h.state()).graph;
  await assert.rejects(h.dispatch('ai.collaboration.submitTask@1',{cardId:before.cards[1]!.id,expectedRevision:before.revision,instruction:'从这里运行'}),/join还需要范围外上游 other/u);
  assert.deepEqual((await h.state()).graph,before);assert.equal((await h.state()).run,undefined);assert.equal(h.requests.length,0);
  await assert.rejects(h.dispatch('ai.collaboration.submitTask@1',{cardId:before.cards[1]!.id,expectedRevision:before.revision-1,instruction:'过期请求'}),/画布流程已变化/u);assert.equal(h.requests.length,0);
});

test('AI data 27 migrates active work paused and unknown entry versions retain original data without requests',async t=>{
  const h=await workflowHarness();t.after(h.stop);await h.plan([workflowTask('before'),workflowTask('entry',['before'])]);const graph=(await h.state()).graph;
  await h.dispatch('ai.collaboration.submitTask@1',{cardId:graph.cards[1]!.id,expectedRevision:graph.revision,instruction:'执行当前任务'});const done=await h.wait(state=>state.run?.state==='completed');
  const saved=await parseProject(await h.book());saved.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion=27;
  const value=saved.document.namespaces.aiCollaboration!['run:'+done.run!.id] as typeof done.run;value!.state='running';value!.paused=false;
  const count=h.requests.length;await h.dispatch('system.document.replace',saved);assert.equal((await h.state()).run!.paused,true);assert.equal(h.requests.length,count);
  const future=await parseProject(await h.book());(future.document.namespaces.aiCollaboration!['run:'+done.run!.id] as {entry:unknown}).entry={version:99,cardId:graph.cards[1]!.id,upstreamIds:[],keep:'future'};
  await h.dispatch('system.document.replace',future);assert.match((await h.state()).error!,/卡片任务入口版本/u);assert.equal(h.requests.length,count);
  const retained=await parseProject(await h.book());assert.deepEqual((retained.document.namespaces.aiCollaboration!['run:'+done.run!.id] as {entry:unknown}).entry,{version:99,cardId:graph.cards[1]!.id,upstreamIds:[],keep:'future'});assert.equal(retained.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion,28);
});

test('automatic entry waits for actual upstream publication, ignores legacy manual handoff and groups each cards outputs',async t=>{
  let release!:()=>void;
  const h=await workflowHarness(async request=>{
    const task=request.messages.find(m=>m.content.startsWith('任务要求：'))!.content;
    if(task.includes('CASE=outline')){await new Promise<void>(r=>{release=r;});return generated(JSON.stringify({outputs:[{body:'OUTLINE-769'},{body:'SETTING-523'}]}));}
    assert.match(JSON.stringify(request.messages),/OUTLINE-769/u);
    return generated('FINAL-814');
  });t.after(async()=>{release?.();await h.stop();});
  await h.plan([{...workflowTask('outline'),autoPublish:false,outputTitles:['故事大纲','人物设定']},{...workflowTask('draft',['outline']),autoPublish:false}]);
  const before=(await h.state()).graph,first=before.cards[0]!,second=before.cards[1]!;
  await h.dispatch('ai.collaboration.startFrom@2',{cardId:first.id,expectedRevision:before.revision});
  const pending=await h.wait(()=>!!release);assert.equal(h.requests.length,1);assert.equal(pending.run!.tasks[second.id]!.status,'waiting');
  assert.match(projectExecution(pending,second.sessionId).detail!,/outline/u);
  release();const done=await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,2);
  assert(Object.values(done.run!.tasks).every(task=>task.status==='published'));
  const groups=await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  const native=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  for(const card of done.graph.cards){
    const id=done.run!.automation!.outputGroups[card.id]!,group=groups.find(g=>g.id===id)!;
    assert.deepEqual(group.memberIds.slice(1),done.run!.tasks[card.id]!.outputs.map(o=>o.id));
    const outgoing=native.connections.filter(e=>e.from.nodeId===card.id&&e.titleRoute);
    assert.equal(outgoing.length,1);assert.equal(outgoing[0]!.to.nodeId,id);
  }
  const count=h.requests.length;await h.reopen();assert.equal(h.requests.length,count);assert.deepEqual((await h.state()).run!.automation,done.run!.automation);
});

test('chat start captures its instruction once, supplies the generic default and reuses valid ancestors without running them again',async t=>{
  const h=await workflowHarness(request=>generated(request.messages.some(m=>m.content.includes('CASE=source'))?'SOURCE-41':'REVISION-92'));t.after(h.stop);
  await h.plan([workflowTask('source'),{...workflowTask('writer',['source']),agentOptions:{version:1,mode:'auto',skillIds:[]}}]);
  let state=await h.state();const source=state.graph.cards[0]!,writer=state.graph.cards[1]!;
  await h.dispatch('ai.collaboration.startFrom@2',{cardId:writer.id,expectedRevision:state.graph.revision,instruction:'直接写小说片段'});await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,2);
  state=await h.state();const count=h.requests.length,previous=state.run!.tasks[source.id]!.outputs;
  await h.dispatch('ai.collaboration.startFrom@2',{cardId:writer.id,expectedRevision:state.graph.revision,instruction:'直接写小说片段 CHAT-297'});
  const done=await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,count+1);assert.deepEqual(done.run!.tasks[source.id]!.outputs,previous);
  assert.equal(done.graph.cards.find(c=>c.id===writer.id)!.instruction,'直接写小说片段 CHAT-297');
  assert.deepEqual(done.graph.cards.find(c=>c.id===writer.id)!.agentOptions.skillIds,['builtin/task-execution']);
  const snapshot=h.kernel.store.snapshot().document.namespaces;
  const text=Object.values(snapshot.aiTranscriptChunks??{}).filter(v=>(v as {sessionId:string}).sessionId===writer.sessionId).map(v=>(v as {text:string}).text).join('');
  assert.equal((text.match(/CHAT-297/gu)??[]).length,2); // one user request and one task receipt
});

test('automatic sequence retains one result group and releases downstream only after every item',async t=>{
  const h=await workflowHarness(()=>generated('已保存的实际成果'));t.after(h.stop);
  await h.plan([{...workflowTask('chapters'),outputTitles:['第一章','第二章','第三章'],sequence:{version:1},autoPublish:false},workflowTask('review',['chapters'])]);
  await h.dispatch('ai.collaboration.start@2');const done=await h.wait(s=>s.run?.state==='completed');
  const card=done.graph.cards[0]!,task=done.run!.tasks[card.id]!;assert.equal(task.sequence!.completed.length,3);assert.equal(h.requests.length,4);
  const groups=await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1');assert.equal(groups.find(g=>g.id===done.run!.automation!.outputGroups[card.id])!.memberIds.length,4);
});

test('AI data 26 migrates active work to a paused readable record without authorizing requests',async t=>{
  const h=await workflowHarness();t.after(h.stop);await h.plan([workflowTask('legacy')]);
  await h.dispatch('ai.collaboration.start@2');const done=await h.wait(s=>s.run?.state==='completed'),book=await parseProject(await h.book());
  book.manifest.plugins.find(p=>p.id==='ai-assistant')!.dataVersion=26;
  const run=book.document.namespaces.aiCollaboration!['run:'+done.run!.id] as typeof done.run;
  run!.state='running';run!.paused=false;delete run!.automation;
  const count=h.requests.length;await h.dispatch('system.document.replace',book);const restored=await h.state();assert.equal(restored.run!.paused,true);assert.equal(h.requests.length,count);
  assert.deepEqual(restored.run!.tasks,run!.tasks);
});

test('failed automatic publication rolls back its group, heading, outputs and temporary group identity',async t=>{
  const h=await workflowHarness();t.after(h.stop);await h.plan([workflowTask('draft'),workflowTask('next',['draft'])]);
  const before=(await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length;
  const statuses:unknown[]=[];const stop=h.kernel.router.subscribeSignal('core.test','ai.status',event=>{statuses.push(event.payload);});t.after(stop);
  let rejected=false;h.kernel.transactions.setPersistenceSink(record=>{if(!rejected&&record.label==='生成并登记协作文字成果'){rejected=true;throw new Error('模拟自动成果持久化失败');}});
  await h.dispatch('ai.collaboration.start@2');const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(task=>task.status==='failed'));
  assert.equal(h.requests.length,1);assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length,before);
  assert.deepEqual(await h.kernel.capabilities.request('groups.list@1'),[]);assert.deepEqual(failed.run!.automation!.outputGroups,{});
  assert.equal(failed.run!.tasks[failed.graph.cards[1]!.id]!.status,'waiting');assert.deepEqual(statuses,[]);
});

test('rerunning a consumer reuses accepted loop prerequisites and leaves unrelated unconfigured cards untouched',async t=>{
  let rounds=0;const h=await workflowHarness(request=>{
    const task=request.messages.find(m=>m.content.startsWith('任务要求：'))!.content;
    if(task.includes('CASE=review'))return generated(JSON.stringify({outputs:[{body:'验收记录'}],loopVerdict:{version:1,passed:++rounds===3,feedback:rounds===3?'':'需要继续修改'}}));
    return generated('实际正文与交接成果');
  });t.after(h.stop);
  await h.plan([workflowTask('draft'),{...workflowTask('review',['draft']),loop:{version:2,entryId:'draft',criteriaSource:'skills',maxRounds:3}},workflowTask('consumer',['review']),{...workflowTask('unrelated'),instruction:'',agentOptions:{version:1,mode:'auto',skillIds:[]}}]);
  const initial=(await h.state()).graph;
  await h.dispatch('ai.collaboration.startFrom@2',{cardId:initial.cards[0]!.id,expectedRevision:initial.revision});const done=await h.wait(s=>s.run?.state==='completed');
  assert.equal(h.requests.length,7);assert.equal(rounds,3);const groups=await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  assert.equal(groups.find(g=>g.id===done.run!.automation!.outputGroups[initial.cards[0]!.id])!.memberIds.length,4);
  assert.deepEqual(done.graph.cards[3],initial.cards[3]);
  await h.dispatch('ai.collaboration.startFrom@2',{cardId:initial.cards[2]!.id,expectedRevision:done.graph.revision});await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,8);assert.equal(rounds,3);
});

test('unknown automatic-run metadata stays intact and cannot dispatch another model request',async t=>{
  const h=await workflowHarness();t.after(h.stop);await h.plan([workflowTask('saved')]);await h.dispatch('ai.collaboration.start@2');const done=await h.wait(s=>s.run?.state==='completed');
  const book=await parseProject(await h.book()),ns=book.document.namespaces.aiCollaboration!,run=ns['run:'+done.run!.id] as {automation:unknown};run.automation={version:99,handoff:'future',opaque:'retain-original'};
  const count=h.requests.length;await h.dispatch('system.document.replace',book);assert.match((await h.state()).error!,/协议不受支持/u);
  assert.deepEqual((h.kernel.store.snapshot().document.namespaces.aiCollaboration!['run:'+done.run!.id] as typeof run).automation,run.automation);assert.equal(h.requests.length,count);
});

test('merging chat references revalidates the complete card before changing the graph or admitting a request',async t=>{
  const h=await workflowHarness();t.after(h.stop);const ids:string[]=[];
  for(let i=0;i<33;i++)ids.push((await h.dispatch<{id:string}>('node.create',{title:'资料'+i,body:'实际资料'})).id);
  await h.plan([{...workflowTask('bounded'),inputNodeIds:ids.slice(0,32)}]);const before=(await h.state()).graph;
  await assert.rejects(h.dispatch('ai.collaboration.startFrom@2',{cardId:before.cards[0]!.id,expectedRevision:before.revision,instruction:'按资料执行',inputNodeIds:[ids[32]!]}),/协作配置无效|超过上限/u);
  assert.deepEqual((await h.state()).graph,before);assert.equal((await h.state()).run,undefined);assert.equal(h.requests.length,0);
});

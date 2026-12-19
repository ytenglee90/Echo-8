import assert from 'node:assert/strict';
import test from 'node:test';
import { createSkillBundle } from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { parseStandardSkill,serializeStandardSkill } from '../src/plugins/ai-assistant/skill-package-format.ts';
import { parseProject } from '../src/plugins/import-export/codec.ts';
import type { AIContextReadRequest } from '../src/protocols/ai.ts';
import type { WorkflowImpact,WorkflowVersionComparison } from '../src/protocols/assistant-diagnostics.ts';
import { isWorkflowSourceArchive,isWorkflowSourceArchiveInput } from '../src/protocols/workflow-source-versions.ts';
import { generated,workflowTask as task,workflowHarness } from './helpers/workflow-harness.ts';

test('source snapshots survive source deletion, fresh hosts and reads across a surrogate pair chunk boundary',async t=>{
 const body='甲'.repeat(8191)+'🧭'+'乙'.repeat(9000),h=await workflowHarness();t.after(h.stop);const source=await h.dispatch<{id:string}>('node.create',{title:'原件',body});await h.plan([{...task('a'),inputNodeIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),card=done.graph.cards[0]!,runId=done.run!.id,count=h.requests.length;
 await h.dispatch('selection.set',{ids:[source.id]});await h.dispatch('selection.delete');await h.reopen();const compare=await h.ask<WorkflowVersionComparison>('ai.workflow.compare@1',{runId,cardId:card.id,inputId:source.id,start:8185,length:30});assert.equal(compare.input?.text,body.slice(8185,8215));assert.equal(compare.input?.retained,true);assert.equal(compare.inputs[0]?.status,'missing');assert.equal(h.requests.length,count);
});

test('source chunks deduplicate within a run and an unknown head or corrupted block is never replaced by current prose',async t=>{
 const h=await workflowHarness(),body='相同的原件'.repeat(2000);t.after(h.stop);const source=await h.dispatch<{id:string}>('node.create',{title:'共同原件',body});await h.plan(['a','b'].map(ref=>({...task(ref),inputNodeIds:[source.id]})));await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),runId=done.run!.id,card=done.graph.cards[0]!,project=await parseProject(await h.book()),ns=project.document.namespaces.aiCollaboration!;
 const heads=Object.keys(ns).filter(k=>k.startsWith('source-version:')),chunks=Object.keys(ns).filter(k=>k.startsWith('source-version-chunk:'));assert.equal(heads.length,2);assert.equal(chunks.length,Math.ceil(body.length/8192));
 const original=structuredClone(ns[heads[0]!]!);ns[heads[0]!]={version:99,opaque:'KEEP_UNKNOWN_SOURCE_HISTORY'};await h.dispatch('system.document.replace',project);const affected=done.graph.cards.find(c=>c.id===(original as {cardId:string}).cardId)!;await assert.rejects(h.ask('ai.workflow.compare@1',{runId,cardId:affected.id}),/未知/u);const preserved=await parseProject(await h.book());assert.deepEqual(preserved.document.namespaces.aiCollaboration![heads[0]!],ns[heads[0]!]);
 ns[heads[0]!]=original;ns[chunks[0]!]={version:1,text:'被篡改的分块'};await h.dispatch('system.document.replace',project);await assert.rejects(h.ask('ai.workflow.compare@1',{runId,cardId:card.id,start:0,length:100}),/校验失败/u);
});

test('archiving rejects forged prose and stale leases and duplicate receipts do not add archive records or requests',async t=>{
 let release=()=>{};const h=await workflowHarness(async()=>{await new Promise<void>(r=>{release=r;});return generated('成果');});t.after(async()=>{release();await h.stop();});const body='实际采用的完整原件',source=await h.dispatch<{id:string}>('node.create',{title:'来源',body});await h.plan([{...task('a'),inputNodeIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');const active=await h.wait(()=>h.requests.length===1),card=active.graph.cards[0]!,current=active.run!.tasks[card.id]!,input={version:1 as const,runId:active.run!.id,cardId:card.id,attempt:current.attempt,leaseId:current.lease!.id,evidence:[{id:source.id,revision:1,text:body}]};
 await assert.rejects(h.dispatch('ai.collaboration.sources.record@1',{...input,leaseId:'stale-lease'}),/失效/u);await assert.rejects(h.dispatch('ai.collaboration.sources.record@1',{...input,evidence:[{id:source.id,revision:1,text:'伪'.repeat(body.length)}]}),/实际来源不一致/u);
 const before=structuredClone(h.kernel.store.snapshot().document.namespaces.aiCollaboration);await h.dispatch('ai.collaboration.sources.record@1',input);await h.dispatch('ai.collaboration.sources.record@1',input);assert.deepEqual(h.kernel.store.snapshot().document.namespaces.aiCollaboration,before);assert.equal(h.requests.length,1);release();await h.wait(s=>s.run?.state==='completed');
});

test('only admitted excerpt ranges are archived; unseen tails never become historical evidence',async t=>{
 const h=await workflowHarness();t.after(h.stop);const bundle=createSkillBundle('bounded-source','节选资料','只采用已装配的头部'),parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:'bounded-source',metadata:{...parsed.metadata,'echo8-context-contract':'references/context.json'}});bundle.files.push({path:'references/context.json',text:JSON.stringify({version:1,sources:{flow:{coverage:'excerpt',maxCharacters:9000},reference:{coverage:'excerpt',maxCharacters:9000,minSources:1}}})});const skill=await h.dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle}),body='可用的头部。'.repeat(3500)+'UNSEEN_TAIL_MUST_NOT_BE_ARCHIVED',source=await h.dispatch<{id:string}>('node.create',{title:'节选来源',body});await h.plan([{...task('a',[],[skill.id]),inputNodeIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');await h.reopen();const compare=await h.ask<WorkflowVersionComparison>('ai.workflow.compare@1',{runId:done.run!.id,cardId:done.graph.cards[0]!.id,start:0,length:8192});assert(compare.input!.total>0&&compare.input!.total<=9000);assert.equal(compare.input?.text,body.slice(0,Math.min(8192,compare.input!.total)));const archiveChunks=Object.entries(h.kernel.store.snapshot().document.namespaces.aiCollaboration!).filter(([key])=>key.startsWith('source-version-chunk:'));assert(!JSON.stringify(archiveChunks).includes('UNSEEN_TAIL_MUST_NOT_BE_ARCHIVED'));
});

test('retired workflow books are rejected without changing current source archives or unknown input fields',async t=>{
  const h=await workflowHarness();t.after(h.stop);const source=await h.dispatch<{id:string}>('node.create',{title:'当前原件',body:'原版'});
  await h.plan([{...task('a'),inputNodeIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  const project=await parseProject(await h.book());project.manifest.plugins.find(p=>p.id==='ai-assistant')!.dataVersion=25;
  project.document.namespaces.aiCollaboration!.futureMetadata={version:99,keep:'original'};const input=structuredClone(project),before=await parseProject(await h.book());
  await assert.rejects(h.dispatch('system.document.replace',project),/只支持当前数据版本/u);
  const after=await parseProject(await h.book());assert.deepEqual(after.document,before.document);assert.deepEqual(project,input);
});

test('source archive validators reject unknown versions, duplicate sources and unbounded evidence',()=>{
 assert(!isWorkflowSourceArchive({version:2}));assert(!isWorkflowSourceArchiveInput({version:1,runId:'r',cardId:'c',attempt:'a',leaseId:'l',evidence:[{id:'s',revision:1,text:'x'.repeat(48001)}]}));assert(!isWorkflowSourceArchiveInput({version:1,runId:'r',cardId:'c',attempt:'a',leaseId:'l',evidence:[{id:'s',revision:1,text:'a',unexpected:true}]}));
});

test('manual adoption inherits its original material basis across its new attempt and a fresh host',async t=>{
 const h=await workflowHarness();t.after(h.stop);const original='人工采用前的来源版本',source=await h.dispatch<{id:string}>('node.create',{title:'原始材料',body:original});await h.plan([{...task('draft'),inputNodeIds:[source.id]},task('downstream',['draft'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),card=done.graph.cards[0]!,out=done.run!.tasks[card.id]!.outputs[0]!;
 await h.dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:card.id,mode:'edit',targetId:out.id});await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:'采用的人工稿',expectedRevision:out.revision});const impact=await h.ask<WorkflowImpact>('ai.workflow.impact@1',{cardId:card.id});await h.dispatch('ai.workflow.continue@2',{runId:done.run!.id,cardId:card.id,adopt:true,preview:impact.revision});await h.wait(s=>s.run?.state==='completed');await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:original.length,insert:'后来的新版材料',expectedRevision:1});await h.reopen();const compare=await h.ask<WorkflowVersionComparison>('ai.workflow.compare@1',{runId:done.run!.id,cardId:card.id});assert.equal(compare.current?.text,'采用的人工稿');assert.equal(compare.input?.text,original);assert.equal(compare.input?.retained,true);assert.equal(compare.input?.range?.length,original.length);
});

test('one saved original can be an explicit text source and an authorized memory without losing either snapshot',async t=>{
 const h=await workflowHarness();t.after(h.stop);const body='同一份已授权原件',source=await h.dispatch<{id:string}>('node.create',{title:'共同原件',body});
 const stop=h.kernel.capabilities.register('dual-memory-fixture',{key:'context.read@1',priority:200,invoke:value=>{const input=value as AIContextReadRequest;return input.sourceId===source.id?{handled:true,source:{sourceId:source.id,title:'共同原件',kind:'text',provider:'dual-memory-fixture',revision:1,length:body.length},start:input.start,text:body.slice(input.start,input.start+input.length)}:{handled:false};}});t.after(stop);
 h.kernel.router.registerCommand('ai-assistant',{type:'dual-memory-record',handle:()=>({transaction:{label:'双重资料测试',history:false,patches:[{op:'set',domain:'document',namespace:'aiMemoryIndex',key:source.id,value:{schemaVersion:2,sourceId:source.id,sessionId:'other-assistant',title:'共同原件',sourceRevision:1,sourceLength:body.length,summary:'摘要',keywords:[],anchors:[],createdAt:1,enabled:true}}]}})});await h.dispatch('dual-memory-record');await h.plan([{...task('a'),inputNodeIds:[source.id],memorySourceIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');const archives=Object.entries(h.kernel.store.snapshot().document.namespaces.aiCollaboration!).filter(([key])=>key.startsWith('source-version:')).map(([,value])=>value);assert(archives.every(isWorkflowSourceArchive));assert.deepEqual(archives[0]!.sources.map(s=>s.kind),['text','memory']);assert.equal(h.requests.length,1);assert.equal(done.run!.state,'completed');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { auditAssistantConnectionContract } from '../src/plugins/ai-assistant/engine/connection-contract.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createSkillBundle } from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIAssistantConnections } from '../src/protocols/ai-agent.ts';
import type { CollaborationCard,CollaborationGraph,CollaborationPlan,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AISkillDescriptor } from '../src/protocols/ai-skills.ts';
import type { AIGenerateRequest,AIGenerateResult } from '../src/protocols/ai.ts';
import { assistantConnectionMeaningV1 } from '../src/protocols/assistant-connection-contract.ts';
import { isTitleConnection,type ConnectionEndpoint,type ConnectionGraphSnapshot,type ConnectionLogicalGraph,type ConnectionRecord } from '../src/protocols/connections.ts';
import type { ProjectSource } from '../src/protocols/files.ts';

const end=(nodeId:string,kind?:ConnectionEndpoint['kind'],side:ConnectionEndpoint['side']='left'):ConnectionEndpoint=>({nodeId,side,...kind?{kind}:{}});
const edge=(id:string,from:ConnectionEndpoint,to:ConnectionEndpoint,control?:ConnectionRecord['control']):ConnectionRecord=>({id,from,to,...control?{control}:{},labelWidth:180,labelHeight:48,revision:1,createdAt:0});
const card=(id:string,upstreamIds:string[]=[],extra:Partial<CollaborationCard>={}):CollaborationCard=>({id,sessionId:id,name:id,x:0,y:0,instruction:'处理当前任务',upstreamIds,inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']},...extra});
const graph=(cards:CollaborationCard[]):CollaborationGraph=>({version:1,revision:1,concurrency:2,cards});
const logical=(connections:ConnectionRecord[]):ConnectionLogicalGraph=>({version:1,links:connections.map(e=>({id:e.id,from:e.from,to:e.to,relation:isTitleConnection(e)?'insert':'flow',segments:[e.id]}))});
function example(){
 const g=graph([card('write',[],{inputNodeIds:['brief'],outputNodeIds:['draft']}),card('review',['write'],{loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:2}}),card('deliver',['review'])]);
 const lines=[edge('read',end('brief',undefined,'title'),end('write','assistant')),edge('write',end('write','assistant','right'),end('draft',undefined,'title')),edge('depend',end('write','assistant','right'),end('review','assistant')),edge('return',end('review','assistant','right'),end('write','assistant'),{version:1,kind:'loop',maxRounds:2}),edge('deliver',end('review','assistant','right'),end('deliver','assistant'))];
 return {g,native:{version:1 as const,connections:lines,junctions:[]},logical:logical(lines)};
}
test('three execution meanings distinguish read/write binding, dependency and skill-controlled return independently of canvas geometry',()=>{
 const e=example(),before=structuredClone(e),report=auditAssistantConnectionContract(e.g,e.logical,e.native);assert.equal(report.status,'ready');assert.deepEqual(report.counts,{reads:1,writes:1,dependencies:2,returns:1});
 const shifted=structuredClone(e.g);shifted.cards.forEach((c,i)=>{c.x=5000-i*900;c.y=5000-i*800;});assert.deepEqual(auditAssistantConnectionContract(shifted,e.logical,e.native),report);assert.deepEqual(e,before);
 for(const material of [undefined,'group'] as const){assert.equal(assistantConnectionMeaningV1({from:end('material',material),to:end('a','assistant'),relation:'insert'})!.kind,'insert');assert.equal(assistantConnectionMeaningV1({from:end('a','assistant','right'),to:end('material',material),relation:'insert'})!.kind,'insert');}
 assert.throws(()=>assistantConnectionMeaningV1({from:end('a','assistant'),to:end('b','assistant'),relation:'flow'}),/输出端/u);
 assert.throws(()=>assistantConnectionMeaningV1({from:end('a','assistant','right'),to:end('b','assistant','right'),relation:'flow'}),/输入端/u);
 assert.throws(()=>assistantConnectionMeaningV1({from:end('a','assistant','right'),to:end('b','assistant'),relation:'insert'}),/实线/u);
 assert.throws(()=>assistantConnectionMeaningV1({from:end('material'),to:end('b','assistant'),relation:'flow'}),/虚线/u);
 const control={version:1 as const,kind:'loop' as const,maxRounds:3,roundSource:{version:1 as const,nodeId:'number'}},meaning=assistantConnectionMeaningV1({from:end('a','assistant','right'),to:end('b','assistant'),relation:'flow',control})!;assert.equal(meaning.kind,'loop');if(meaning.kind==='loop')meaning.control.roundSource!.nodeId='forged';assert.equal(control.roundSource.nodeId,'number');
});
test('the contract rejects port, identity, line-family and loop mismatches without rewriting imported records',()=>{
 for(const corruption of ['port','identity','missing','extra','loop-missing','loop-limit','future-control','loop-on-material'] as const){
  const e=example();if(corruption==='port')e.logical.links[2]!.from.side='left';if(corruption==='identity')delete e.logical.links[2]!.from.kind;if(corruption==='missing')e.logical.links.pop();if(corruption==='extra'){const line=edge('extra',end('deliver','assistant','right'),end('write','assistant'));e.native.connections.push(line);e.logical.links.push(...logical([line]).links);}if(corruption==='loop-missing')delete e.native.connections[3]!.control;if(corruption==='loop-limit')e.native.connections[3]!.control!.maxRounds=3;if(corruption==='future-control')(e.native.connections[3]!.control as {version:number}).version=99;if(corruption==='loop-on-material')e.native.connections[0]!.control={version:1,kind:'loop',maxRounds:2};
  const before=structuredClone(e),report=auditAssistantConnectionContract(e.g,e.logical,e.native);assert.equal(report.status,'blocked',corruption);assert(report.issueCount>0);assert.deepEqual(e,before);
 }
 const legacy=example();delete legacy.native.connections[3]!.control;assert.equal(auditAssistantConnectionContract(legacy.g,legacy.logical,legacy.native,undefined,true).status,'ready');assert.equal(auditAssistantConnectionContract(legacy.g,legacy.logical,legacy.native).status,'blocked');
 const future=example();(future.logical as {version:number}).version=99;const before=structuredClone(future);assert.equal(auditAssistantConnectionContract(future.g,future.logical,future.native).status,'blocked');assert.deepEqual(future,before);
});
test('ordinary routing remains unrelated while a mixed assistant junction path cannot disguise a material dependency',()=>{
 const e=example(),insert=e.logical.links[0]!,first=edge('trunk',insert.from,end('point','junction'),undefined),last=edge('branch',end('point','junction','right'),insert.to);first.titleRoute=true;last.titleRoute=false;e.native.connections.splice(0,1,first,last);insert.segments=[first.id,last.id];assert.equal(auditAssistantConnectionContract(e.g,e.logical,e.native).status,'blocked');
 last.titleRoute=true;assert.equal(auditAssistantConnectionContract(e.g,e.logical,e.native).status,'ready');
 const ordinary=edge('ordinary',end('plain-a',undefined,'right'),end('plain-b'));e.native.connections.push(ordinary);e.logical.links.push(...logical([ordinary]).links);assert.equal(auditAssistantConnectionContract(e.g,e.logical,e.native).status,'ready');
});
test('generated fork/join graphs enforce all three meanings and reject every deleted binding',()=>{
 let seed=20261203;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let sample=0;sample<48;sample++){
  const count=4+random()%13,cards:CollaborationCard[]=[],lines:ConnectionRecord[]=[];
  for(let i=0;i<count;i++){const id='task-'+i,parents=i?[...new Set([String(i-1),String(random()%i)])].map(n=>'task-'+n):[];cards.push(card(id,parents,{inputNodeIds:['input-'+i],outputNodeIds:['output-'+i]}));lines.push(edge('read-'+i,end('input-'+i,undefined,'title'),end(id,'assistant')),edge('write-'+i,end(id,'assistant','right'),end('output-'+i,undefined,'title')),...parents.map(p=>edge('flow-'+p+'-'+i,end(p,'assistant','right'),end(id,'assistant'))));}
  const controller=cards.at(-1)!;controller.loop={version:2,entryId:cards[0]!.id,criteriaSource:'skills',maxRounds:3};lines.push(edge('return',end(controller.id,'assistant','right'),end(cards[0]!.id,'assistant'),{version:1,kind:'loop',maxRounds:3}));const g=graph(cards),native:ConnectionGraphSnapshot={version:1,connections:lines,junctions:[]},l=logical(lines),report=auditAssistantConnectionContract(g,l,native);assert.equal(report.status,'ready');assert.equal(report.counts.reads,count);assert.equal(report.counts.writes,count);assert.equal(report.counts.returns,1);
  const index=random()%l.links.length,bad={...l,links:l.links.filter((_,i)=>i!==index)};assert.equal(auditAssistantConnectionContract(g,bad,native).status,'blocked');
 }
});

async function host(t:{after(fn:()=>Promise<void>):void},generate:(r:AIGenerateRequest)=>string){
 const requests:AIGenerateRequest[]=[],provider={manifest:defineManifest('contract-model','contract fixture',{providesCapabilities:['ai.generate@1']}),start(c:PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:r=>{requests.push(r);return {text:generate(r),provider:'fixture',model:'fixture',finishReason:'stop'} satisfies AIGenerateResult;}});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test'),ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test'),state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<600;i++){const s=await state();if(predicate(s))return s;await new Promise(r=>setTimeout(r,10));}assert.fail(JSON.stringify(await state()));};
 const plan=async(tasks:CollaborationPlan['tasks'])=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});
 const task=(ref:string,parents:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'TASK:'+ref,inputNodeIds:[],upstreamRefs:parents,memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
 const view=async(name:string)=>{const c=(await state()).graph.cards.find(c=>c.name===name)!;const opened=await dispatch<{assistantId:string}>('ai.assistant.openSession',{sessionId:c.sessionId});return ask<AIAssistantConnections>('ai.agent.connections@1',{assistantId:opened.assistantId});};
 return {kernel,dispatch,ask,state,wait,plan,task,view,requests};
}
const own=(r:AIGenerateRequest)=>r.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;
test('the public three-line contract survives moves, undo, export and reopening without generating',async t=>{
 const h=await host(t,()=>assert.fail('no model requests'));const brief=(await h.dispatch<{id:string}>('node.create',{title:'新闻资料',body:'只读事实'})).id,draft=(await h.dispatch<{id:string}>('node.create',{title:'新闻成果',body:'原始目标'})).id;
 await h.plan([{...h.task('write'),inputNodeIds:[brief],outputNodeIds:[draft]},{...h.task('review',['write']),loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:2}},h.task('deliver',['review'])]);const before=await h.view('review');assert.equal(before.contract!.status,'ready');assert.deepEqual(before.contract!.counts,{reads:1,writes:1,dependencies:2,returns:1});assert.equal(before.returnTo!.title,'write');
 const c=(await h.state()).graph.cards[0]!;await h.dispatch('ai.collaboration.move@1',{cardId:c.id,x:800,y:-500});assert.deepEqual((await h.view('review')).contract!.counts,before.contract!.counts);await h.dispatch('history.undo');
 const source=await h.ask<ProjectSource>('system.project.source');await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));assert.equal((await h.view('review')).contract!.status,'ready');assert.equal(h.requests.length,0);
 const numeric=(await h.dispatch<{id:string}>('node.create',{title:'返工上限',body:'5'})).id,current=await h.state(),review=current.graph.cards.find(c=>c.name==='review')!;await h.dispatch('ai.collaboration.save@1',{expectedRevision:current.graph.revision,card:{...review,loop:{...review.loop!,roundSource:{version:1,nodeId:numeric}}}});const dynamic=await h.view('review');assert.equal(dynamic.contract!.status,'ready');assert.equal(dynamic.returnTo!.roundSource!.nodeId,numeric);dynamic.returnTo!.roundSource!.nodeId='forged';assert.equal((await h.view('review')).returnTo!.roundSource!.nodeId,numeric);assert.equal(h.requests.length,0);
});
test('selected skill decisions drive rejection then release; report wording cannot bypass the return edge',async t=>{
 let reviews=0,writes=0,deliveries=0;const h=await host(t,r=>{if(own(r).includes('TASK:review')){reviews++;assert(r.messages.some(m=>m.content.includes('EVIDENCE_RULE_42')));return JSON.stringify({outputs:[{body:reviews===1?'文字声称通过，但实际判定须返工':'依据已经核对'}],loopVerdict:{version:1,passed:reviews>1,feedback:reviews===1?'补充第2条主张的原始来源':''}});}if(own(r).includes('TASK:deliver')){deliveries++;assert.equal(reviews,2);return '已放行交付';}writes++;return '新闻事实稿版本'+writes;});
 const bundle=createSkillBundle('news-evidence-review','新闻证据复核','仅核对当前资料','EVIDENCE_RULE_42：每条主张须有来源；不足则退回并说明，充分才放行。');const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 await h.plan([h.task('write'),{...h.task('review',['write']),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:3}},h.task('deliver',['review'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),review=done.graph.cards.find(c=>c.name==='review')!;assert.deepEqual(done.run!.loops![review.id]!.history.map(x=>x.verdict.passed),[false,true]);assert.equal(writes,2);assert.equal(deliveries,1);assert.equal((await h.view('review')).contract!.status,'ready');
 const count=h.requests.length;await h.dispatch('system.document.replace',await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source'))));assert.equal(h.requests.length,count);assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
});
test('a changed review skill cannot release a previously checked candidate or send downstream requests',async t=>{
 const h=await host(t,r=>own(r).includes('TASK:review')?JSON.stringify({outputs:[{body:'旧规则报告'}],loopVerdict:{version:1,passed:true,feedback:''}}):'当前成果'),bundle=createSkillBundle('changing-review','可修订验收','规则来源','RULE_REV_1：按当前证据核对');const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 await h.plan([h.task('write'),{...h.task('review',['write']),autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:3}},h.task('deliver',['review'])]);await h.dispatch('ai.collaboration.start@1');const held=await h.wait(s=>s.run?.tasks[s.graph.cards.find(c=>c.name==='review')!.id]?.status==='review'),review=held.graph.cards.find(c=>c.name==='review')!,task=held.run!.tasks[review.id]!;
 const publication=h.dispatch('ai.collaboration.publish@1',{runId:held.run!.id,cardId:review.id,attempt:task.attempt}),revision=h.dispatch('ai.skills.saveBundle@1',{version:1,id:skill.id,expectedRevision:skill.revision,...createSkillBundle(skill.id,'可修订验收','规则来源','RULE_REV_2：新规则必须重新验收')});await publication;await revision;const paused=await h.wait(s=>s.run?.paused===true);assert.equal(h.requests.length,2);assert.notEqual(paused.run!.loops![review.id]!.status,'passed');assert.equal(paused.run!.tasks[paused.graph.cards.find(c=>c.name==='deliver')!.id]!.status,'failed');
});
test('imported wrong assistant ports are retained, reported and blocked before any model request',async t=>{
 const h=await host(t,()=>assert.fail('invalid graph cannot generate'));await h.plan([h.task('a'),h.task('b',['a'])]);const source=structuredClone(await h.ask<ProjectSource>('system.project.source')),connections=source.document.namespaces.connections!;const entry=Object.values(connections).find(v=>typeof v==='object'&&v!==null&&'from'in v) as ConnectionRecord;entry.from.side='left';const raw=JSON.stringify(source);await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));assert.equal((await h.view('b')).contract!.status,'blocked');await assert.rejects(h.dispatch('ai.collaboration.start@1'),/输出端|连线/u);assert.equal(h.requests.length,0);assert.equal(JSON.stringify(source),raw);const exported=await h.ask<ProjectSource>('system.project.source');assert.equal((exported.document.namespaces.connections![entry.id] as ConnectionRecord).from.side,'left');
});

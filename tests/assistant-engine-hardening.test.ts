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
import {createSkillBundle,validateSkillLayout} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {parseStandardSkill,serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {adaptImportedSkill,inspectSkillCompatibility} from '../src/plugins/ai-assistant/skill-import-adapter.ts';
import {skillExportArtifact,readSkillImport} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {parsePersonalSkillPackages} from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import {assertSkillContractsCompatible} from '../src/protocols/skill-contract-intersection.ts';
import {isSkillOutputContract,assertOutputContract,type SkillOutputContract} from '../src/protocols/skill-output-contract.ts';
import {migrateEngineHardening} from '../src/plugins/ai-assistant/engine/hardening-migration.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../src/protocols/ai.ts';
import type {CollaborationPlan,CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {PluginContext} from '../src/core/contracts.ts';

const result=(text:string):AIGenerateResult=>({text,provider:'fixture',model:'fixture',finishReason:'stop'});
const task=(ref:string,parents:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:ref,upstreamRefs:parents,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
async function fixture(t:{after(fn:()=>Promise<void>):void},generate:(request:AIGenerateRequest)=>Promise<AIGenerateResult>=async()=>result('成果')){
  const requests:AIGenerateRequest[]=[];
  const provider={manifest:defineManifest('hardening-fixture','fixture',{providesCapabilities:['ai.generate@1']}),start(c:PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async request=>{requests.push(request);return generate(request);}});}};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()]);await kernel.start();
  t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
  const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
  const state=()=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');
  const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<500;i++){const s=await state();if(predicate(s))return s;await delay(10);}assert.fail(JSON.stringify(await state()));};
  const plan=async(tasks:CollaborationPlan['tasks'])=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});
  const skill=async(id:string,contract:SkillOutputContract)=>{const bundle=createSkillBundle(id,id,'测试结构化输出'),parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:id,metadata:{...parsed.metadata,'echo8-output-contract':'result.json'}});bundle.files.push({path:'result.json',text:JSON.stringify(contract)});return dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});};
  return {kernel,dispatch,state,wait,plan,skill,requests};
}
const objectContract=(type:'string'|'number'):SkillOutputContract=>({version:1,kind:'json',schema:{type:'object',properties:{headline:{type}},required:['headline']}});

test('malformed loop JSON holds downstream work and a deliberate retry receives a safe format diagnostic',async t=>{
  let reviews=0;
  const h=await fixture(t,async request=>{
    const own=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;
    if(!own.startsWith('任务要求：\nreview'))return result('真实上游资料');
    if(++reviews===1)return result('{"outputs":[{"body":"检查"}],"loopVerdict":{"version":1,"passed":true,"feedback":"unterminated}}');
    assert(request.messages.some(m=>m.content.startsWith('上一轮交接未通过的诊断')&&m.content.includes('有效 JSON')));
    return result(JSON.stringify({outputs:[{body:'检查完整'}],loopVerdict:{version:1,passed:true,feedback:''}}));
  });
  await h.plan([task('producer'),{...task('review',['producer']),loopEnabled:true,loop:{version:2,entryId:'producer',criteriaSource:'skills',maxRounds:2}},task('delivery',['review'])]);
  await h.dispatch('ai.collaboration.start@1');const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(task=>task.status==='failed')),review=failed.graph.cards.find(c=>c.name==='review')!;
  assert.match(failed.run!.tasks[review.id]!.error!,/^循环验收须返回有效 JSON/u);assert.equal(h.requests.length,2);assert.equal(failed.run!.tasks[failed.graph.cards.find(c=>c.name==='delivery')!.id]!.status,'waiting');
  await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:review.id});await h.wait(s=>s.run?.state==='completed');assert.equal(reviews,2);assert.equal(h.requests.length,4);
});

for(const textBox of [false,true])test(`manual publication rechecks the current ${textBox?'textbox':'body'} against its frozen contract`,async t=>{
  const h=await fixture(t,async()=>result('{"headline":"有效"}'));const selected=await h.skill('headline-skill',objectContract('string'));
  const destination=await h.dispatch<{id:string}>('node.create',{title:'目标',body:'原文'});if(textBox)await h.dispatch('node.presentation.set',{id:destination.id,presentation:'text-box'});
  await h.plan([{...task('producer'),outputNodeIds:[destination.id],autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[selected.id]}},task('consumer',['producer'])]);await h.dispatch('ai.collaboration.start@1');
  const before=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review'),run=before.run!,card=before.graph.cards[0]!,producer=run.tasks[card.id]!,output=producer.outputs[0]!;
  const edit=h.dispatch(textBox?'node.rename':'content.applyDelta',textBox?{id:output.id,title:'{"headline":7}'}:{nodeId:output.id,start:0,deleteCount:output.length,insert:'{"headline":7}',expectedRevision:output.revision});
  const publish=h.dispatch('ai.collaboration.publish@1',{runId:run.id,cardId:card.id,attempt:producer.attempt});
  const outcomes=await Promise.allSettled([edit,publish]);assert.equal(outcomes[0]!.status,'fulfilled');assert.equal(outcomes[1]!.status,'rejected');
  assert.match(String((outcomes[1] as PromiseRejectedResult).reason),/结构|修订|变化/u);await delay(30);assert.equal(h.requests.length,1);assert.notEqual((await h.state()).run!.tasks[before.graph.cards[1]!.id]!.status,'published');
});

test('valid manually edited JSON remains adoptable without another generation',async t=>{
  const h=await fixture(t,async()=>result('{"headline":"初稿"}'));const selected=await h.skill('valid-edit',objectContract('string'));
  await h.plan([{...task('producer'),autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[selected.id]}}]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='review')),run=s.run!,card=s.graph.cards[0]!,current=run.tasks[card.id]!,output=current.outputs[0]!;
  const edit=h.dispatch('content.applyDelta',{nodeId:output.id,start:0,deleteCount:output.length,insert:'{"headline":"人工修订"}',expectedRevision:output.revision});const publish=h.dispatch('ai.collaboration.publish@1',{runId:run.id,cardId:card.id,attempt:current.attempt});await Promise.all([edit,publish]);assert.equal((await h.state()).run!.state,'completed');assert.equal(h.requests.length,1);
});

for(const sequential of [false,true])test(`manual publication rechecks every ${sequential?'sequential':'parallel'} group output before downstream admission`,async t=>{
  const h=await fixture(t,async request=>{const titles=JSON.parse(request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.split('\n成果标题（按顺序）：')[1]!) as string[];const body='{"headline":"有效"}';return result(titles.length===1?body:JSON.stringify({outputs:titles.map(()=>({body}))}));});
  const selected=await h.skill('group-headline',objectContract('string')),ids:string[]=[];
  for(const title of ['甲','乙'])ids.push((await h.dispatch<{id:string}>('node.create',{title,body:'原文'})).id);
  await h.dispatch('selection.set',{ids});await h.dispatch('group.create',{title:'输出组'});
  const group=(await h.kernel.capabilities.request<import('../src/protocols/groups.ts').GroupRecord[]>('groups.list@1'))[0]!;
  await h.plan([{...task('producer'),autoPublish:false,...sequential?{sequence:{version:1 as const}}:{},objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:group.id},agentOptions:{version:1,mode:'auto',skillIds:[selected.id]}},task('consumer',['producer'])]);
  await h.dispatch('ai.collaboration.start@1');let s=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review');
  if(sequential){const current=s.run!.tasks[s.graph.cards[0]!.id]!;await h.dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:current.cardId,attempt:current.attempt});s=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review'&&h.requests.length===2);}
  const current=s.run!.tasks[s.graph.cards[0]!.id]!,output=current.outputs[0]!;
  const edit=h.dispatch('content.applyDelta',{nodeId:output.id,start:0,deleteCount:output.length,insert:'{"headline":7}',expectedRevision:output.revision});
  const publish=h.dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:current.cardId,attempt:current.attempt});await edit;await assert.rejects(publish,/结构|修订|变化/u);await delay(30);
  assert.equal(h.requests.length,sequential?2:1);assert.notEqual((await h.state()).run!.tasks[s.graph.cards[1]!.id]!.status,'published');assert.deepEqual((await h.kernel.capabilities.request<import('../src/protocols/groups.ts').GroupRecord[]>('groups.list@1'))[0],group);
});

test('conflicting selected field types fail before generation',async t=>{
  const h=await fixture(t),a=await h.skill('string-contract',objectContract('string')),b=await h.skill('number-contract',objectContract('number'));
  await h.plan([{...task('conflict'),agentOptions:{version:1,mode:'auto',skillIds:[a.id,b.id]}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/结构冲突/u);assert.equal(h.requests.length,0);assert.equal((await h.state()).preparation,undefined);
});

test('bounded schema intersection respects required fields, optional fields and empty arrays',()=>{
  const check=(schemas:NonNullable<SkillOutputContract['schema']>[])=>assertSkillContractsCompatible(schemas.map((schema,i)=>({id:'skill-'+i,contract:{version:1,kind:'json',schema}})));
  assert.throws(()=>check([{type:'number',minimum:5},{type:'integer',maximum:4}]),/冲突/u);
  assert.throws(()=>check([{type:'string',enum:['a']},{type:'string',enum:['b']}]),/冲突/u);
  assert.throws(()=>check([{type:'object',properties:{a:{type:'string'}},required:['a']},{type:'object',additionalProperties:false}]),/冲突/u);
  assert.throws(()=>check([{type:'array',minItems:1,items:{type:'string'}},{type:'array',items:{type:'number'}}]),/冲突/u);
  assert.doesNotThrow(()=>check([{type:'object',properties:{a:{type:'string'}}},{type:'object',properties:{a:{type:'number'}}}]));
  assert.doesNotThrow(()=>check([{type:'array',items:{type:'string'}},{type:'array',items:{type:'number'}}]));
  assert.doesNotThrow(()=>check([{type:'integer',minimum:1},{type:'number',maximum:1.5}]));
});

test('array declaration and execution agree at the resource boundary',()=>{
  const valid:SkillOutputContract={version:1,kind:'json',schema:{type:'array',minItems:2000,maxItems:2000,items:{type:'integer'}}};assert.equal(isSkillOutputContract(valid),true);assertOutputContract(JSON.stringify(Array(2000).fill(0)),valid);
  assert.equal(isSkillOutputContract({...valid,schema:{type:'array',minItems:2001,maxItems:2001}}),false);
});

test('long external rules and nested vendor metadata survive adapter, ZIP, save and personal restore',async t=>{
  const h=await fixture(t);const raw='---\nname: external-long\ndescription: Preserve facts.\nmetadata:\n  vendor:\n    nested: true\n---\n'+('Preserve names, dates and quotations.\n'.repeat(1000));
  const bundle=adaptImportedSkill({markdown:raw,files:[]});validateSkillLayout(bundle);const parsed=parseStandardSkill(bundle.markdown);assert.deepEqual((parsed.frontmatter.metadata as Record<string,unknown>).vendor,{nested:true});assert.equal(bundle.files.find(f=>f.path===parsed.metadata!['echo8-original'])!.text,raw);assert.equal(inspectSkillCompatibility(bundle).status,'adapted');
  const saved=await h.dispatch<{id:string;revision:number}>('ai.skills.saveBundle@1',{version:1,...bundle});const exported=await h.dispatch<import('../src/protocols/ai-skills.ts').AISkillExport>('ai.skills.export@1',{version:1,id:saved.id,expectedRevision:saved.revision});const archive=skillExportArtifact([exported]);const imported=await readSkillImport([new File([archive.blob],archive.filename)],false);assert.equal(imported.files.find(f=>f.path===parsed.metadata!['echo8-original'])!.text,raw);
  const records=h.kernel.store.snapshot().workspace.namespaces.aiSkillPackages!;const restored=parsePersonalSkillPackages(JSON.stringify({version:6,records}));assert.deepEqual((restored[saved.id] as {frontmatter:unknown}).frontmatter,parsed.frontmatter);
});

test('missing references and host scripts are preserved but cannot claim executable compatibility',async t=>{
  const h=await fixture(t),raw='---\nname: host-dependent\ndescription: Host workflow\nmetadata: {vendor: {source: test}}\n---\nRead [required](references/missing.md).\n```sh\nnode scripts/check.js input.txt\n```';const bundle=adaptImportedSkill({markdown:raw,files:[]});validateSkillLayout(bundle);const report=inspectSkillCompatibility(bundle);assert.equal(report.status,'missing');assert.deepEqual(report.missingResources,['references/missing.md']);assert(report.unsupportedCapabilities.includes('本地脚本执行'));
  const saved=await h.dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});await h.plan([{...task('dependency'),agentOptions:{version:1,mode:'auto',skillIds:[saved.id]}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/尚需适配/u);assert.equal(h.requests.length,0);
});

test('slow preparation leaves editing available and can be cancelled before any model request',async t=>{
  const h=await fixture(t);let release!:()=>void,entered=false;const gate=new Promise<void>(resolve=>{release=resolve;});const stop=h.kernel.capabilities.register('slow-journal',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
  try{
    await h.plan([task('prepare')]);const start=h.dispatch('ai.collaboration.start@1');const rejected=assert.rejects(start,/abort|cancel|取消/iu);await h.wait(s=>entered&&!!s.preparation);const id=(await h.state()).preparation!.id;
    await Promise.race([h.dispatch('node.create',{title:'仍可编辑',body:'用户输入'}),delay(1000).then(()=>{throw new Error('Unrelated editing was blocked');})]);await h.dispatch('ai.collaboration.prepare.cancel@1',{id});await rejected;release();await delay(30);assert.equal((await h.state()).run,undefined);assert.equal(h.requests.length,0);assert.equal((await h.state()).preparation,undefined);
  }finally{release();stop();}
});

test('a changed frozen source during preparation cannot commit a stale run',async t=>{
  const h=await fixture(t);let release!:()=>void,entered=false;const gate=new Promise<void>(resolve=>{release=resolve;});const stop=h.kernel.capabilities.register('slow-journal',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
  try{const node=await h.dispatch<{id:string}>('node.create',{title:'来源',body:'旧资料'});await h.plan([{...task('prepare'),inputNodeIds:[node.id]}]);const start=h.dispatch('ai.collaboration.start@1');const rejected=assert.rejects(start,/变化/u);await h.wait(()=>entered);await h.dispatch('content.applyDelta',{nodeId:node.id,start:0,deleteCount:0,insert:'新',expectedRevision:1});release();await rejected;assert.equal(h.requests.length,0);}finally{release();stop();}
});

test('a preparation cancel queued during final commit cancels that exact run before generation',async t=>{
  const h=await fixture(t);let entered=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  const stop=h.kernel.capabilities.register('slow-lease',{key:'execution.lease@1',priority:100,invoke:async value=>{
    if((value as {action:string}).action==='acquire'){entered=true;await gate;return {id:'late-prepare-lease',release:async()=>undefined};}return true;
  }});
  try{
    await h.plan([task('prepare')]);const start=h.dispatch('ai.collaboration.start@1');const preparing=await h.wait(s=>entered&&!!s.preparation);
    const cancel=h.dispatch('ai.collaboration.prepare.cancel@1',{id:preparing.preparation!.id});release();await start;await cancel;
    await h.wait(s=>s.run?.state==='cancelled');await delay(30);assert.equal(h.requests.length,0);
  }finally{release();stop();}
});

test('unknown tools require a bound executor receipt, reconcile once and retain no raw result',async t=>{
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const h=await fixture(t,async()=>{await gate;return result('成果');});
  try{
    await h.plan([task('tool')]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.lease?.started)),run=s.run!,card=s.graph.cards[0]!,current=run.tasks[card.id]!;
    await h.dispatch('ai.collaboration.tool.begin@1',{runId:run.id,cardId:card.id,attempt:current.attempt,leaseId:current.lease!.id,operationId:'hardening-op',name:'read_skill_resource',argumentCharacters:0});await h.dispatch('ai.collaboration.recover@1');await h.dispatch('ai.collaboration.tool.settle@1',{runId:run.id,operationId:'hardening-op',completed:true});
    const records=()=>h.kernel.store.snapshot().document.namespaces.aiCollaboration!;assert.equal((records()['operation:hardening-op'] as {status:string}).status,'unknown');
    const receipt={version:2,runId:run.id,cardId:card.id,attempt:current.attempt,leaseId:current.lease!.id,operationId:'hardening-op',receipt:{version:1,source:'executor',sha256:'a'.repeat(64),messageCount:1}};
    await assert.rejects(h.dispatch('ai.collaboration.tool.settle@2',{...receipt,leaseId:'wrong'}),/不匹配/u);await h.dispatch('ai.collaboration.tool.settle@2',receipt);await h.dispatch('ai.collaboration.tool.settle@2',receipt);assert.equal((records()['operation:hardening-op'] as {status:string}).status,'completed');await assert.rejects(h.dispatch('ai.collaboration.tool.settle@2',{...receipt,receipt:{...receipt.receipt,sha256:'b'.repeat(64)}}),/冲突/u);assert.equal((records()['tool-receipt:hardening-op'] as {body?:unknown}).body,undefined);
  }finally{release();}
});

test('generic prepared commands yield the serial lane and reject stale registrations',async()=>{
  const kernel=new ApplicationKernel([]);let release!:(value:unknown)=>void;const gate=new Promise<unknown>(resolve=>{release=resolve;});let committed=false;
  const stop=kernel.router.registerCommand('core.fixture',{type:'prepare-test',prepare:{version:1,run:()=>gate},handle:()=>{committed=true;return {result:1};}});kernel.router.registerCommand('core.fixture',{type:'ordinary-test',handle:()=>({result:2})});const start=kernel.router.dispatch('prepare-test',undefined,'core.test');const rejected=assert.rejects(start,/owner changed/u);await kernel.router.dispatch('ordinary-test',undefined,'core.test');stop();release('prepared');await rejected;assert.equal(committed,false);
});

test('20 to 21 preserves unsupported old projections, candidates and unknown data without replay',()=>{
  const old={version:1,scopeId:'old-book',storageMode:'journal',graphRevision:1,cards:[{cardId:'card',skills:[{id:'skill',revision:1}],sources:[],groups:[],outputIds:[],outputContracts:[{version:1,kind:'json',schema:{type:'array',minItems:2001}}]}]};
  const before={aiCollaboration:{'run:old':{version:1,state:'running',engine:old,opaque:{keep:true}},'candidate:old':'候选原文'},unrelated:{keep:'外来数据'}};
  const after=migrateEngineHardening(before),run=after.aiCollaboration!['run:old'] as {paused:boolean;engine?:unknown;legacyEngine:unknown;opaque:unknown};assert.equal(run.paused,true);assert.equal(run.engine,undefined);assert.deepEqual(run.legacyEngine,old);assert.deepEqual(run.opaque,{keep:true});assert.equal(after.aiCollaboration!['candidate:old'],'候选原文');assert.deepEqual(after.unrelated,before.unrelated);assert.deepEqual(migrateEngineHardening(after),after);assert.equal(before.aiCollaboration['run:old'].engine,old);
  const conflict={...old,cards:[{...old.cards[0]!,outputContracts:[objectContract('string'),objectContract('number')]}]};
  const migrated=migrateEngineHardening({aiCollaboration:{'run:conflict':{version:1,state:'running',engine:conflict}}}).aiCollaboration!['run:conflict'] as {engine?:unknown;legacyEngine:unknown};assert.equal(migrated.engine,undefined);assert.deepEqual(migrated.legacyEngine,conflict);
});

test('prepared command ownership is checked again when the commit reaches the serial lane',async()=>{
  const kernel=new ApplicationKernel([]);let ready!:(value:unknown)=>void,release!:()=>void,blocked=false,committed=false;
  const preparation=new Promise<unknown>(resolve=>{ready=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});
  const stop=kernel.router.registerCommand('core.fixture',{type:'prepare-race',prepare:{version:1,run:()=>preparation},handle:()=>{committed=true;return {};}});
  kernel.router.registerCommand('core.fixture',{type:'block-lane',handle:async()=>{blocked=true;await gate;return {};}});
  const start=kernel.router.dispatch('prepare-race',undefined,'core.test'),rejected=assert.rejects(start,/owner changed/u);
  const lane=kernel.router.dispatch('block-lane',undefined,'core.test');while(!blocked)await delay(1);ready('ready');await delay(10);
  stop();kernel.router.registerCommand('core.fixture',{type:'prepare-race',handle:()=>{committed=true;return {};}});release();await lane;await rejected;assert.equal(committed,false);
});

test('selected skill changes during preparation invalidate the frozen revision before any generation',async t=>{
  const h=await fixture(t);let release!:()=>void,entered=false;const gate=new Promise<void>(resolve=>{release=resolve;});const stop=h.kernel.capabilities.register('slow-journal',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
  try{
    const bundle=createSkillBundle('changing-rules','规则','修订测试');const saved=await h.dispatch<{id:string;revision:number}>('ai.skills.saveBundle@1',{version:1,...bundle});await h.plan([{...task('prepare'),agentOptions:{version:1,mode:'auto',skillIds:[saved.id]}}]);const start=h.dispatch('ai.collaboration.start@1');const rejected=assert.rejects(start,/技能已变化/u);await h.wait(()=>entered);await h.dispatch('ai.skills.saveBundle@1',{version:1,id:saved.id,expectedRevision:saved.revision,...bundle});release();await rejected;assert.equal(h.requests.length,0);
  }finally{release();stop();}
});

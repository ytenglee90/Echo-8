import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { BUILTIN_SKILLS } from '../src/plugins/ai-assistant/builtin-skills.ts';
import { readAssistantRules } from '../src/plugins/ai-assistant/engine/skill-rules.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { roleCapabilities } from '../src/plugins/ai-assistant/role-access.ts';
import { createSkillBundle,skillBundleFromRecord,validateSkillLayout } from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { readSkillImport,skillExportArtifact } from '../src/plugins/ai-assistant/skill-file-import.ts';
import { inspectSkillCompatibility } from '../src/plugins/ai-assistant/skill-import-adapter.ts';
import { PROFESSIONAL_SKILLS } from '../src/plugins/ai-assistant/skill-library/index.ts';
import { PROFESSIONAL_LIBRARY_REVISION,PROFESSIONAL_LIBRARY_VERSION } from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import { SPECIALIST_ROLES } from '../src/plugins/ai-assistant/skill-library/specialist-roles.ts';
import { PROFESSIONAL_TASKS } from '../src/plugins/ai-assistant/skill-library/task-skills.ts';
import { parseStandardSkill } from '../src/plugins/ai-assistant/skill-package-format.ts';
import { readAISkillCatalog,readAISkillDetails } from '../src/plugins/ai-assistant/skills-runtime.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationPlan,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AISkillDescriptor,AISkillExport } from '../src/protocols/ai-skills.ts';
import type { AIGenerateRequest,AIGenerateResult } from '../src/protocols/ai.ts';
import { isAssistantContextPolicy,type AssistantContextView } from '../src/protocols/assistant-context.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { isSkillOutputContract } from '../src/protocols/skill-output-contract.ts';
import { CREATIVE_BRIEF,INJECTED_ERROR,creativeTasks } from './fixtures/professional-quality-cases.ts';
import { acceptanceFixture } from './helpers/acceptance-report.ts';

const plugins=()=>[createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin()];
const stop=async(kernel:ApplicationKernel)=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);};
async function harness(t:{after(fn:()=>Promise<void>):void},generate?:(r:AIGenerateRequest)=>AIGenerateResult){
  const calls:AIGenerateRequest[]=[];
  const provider={manifest:defineManifest('library-model','fixture',{providesCapabilities:['ai.generate@1','ai.provider.catalog@1']}),start(c:PluginContext){
    c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:r=>{calls.push(r);return generate?.(r)??{text:'当前任务的独立成果',provider:'fixture',model:'fixture',finishReason:'stop'};}});
    c.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture',options:[{id:'fixture',label:'fixture',platform:'openai-compatible',model:'fixture',contextWindowTokens:32768,configured:true}]})});
  }};
  const kernel=new ApplicationKernel([...plugins(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();t.after(()=>stop(kernel));
  const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
  const ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
  const context={capabilities:testCapabilities(kernel.capabilities),store:kernel.store} as unknown as PluginContext;
  const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
  const wait=async(check:(s:CollaborationState)=>boolean)=>{for(let i=0;i<500;i++){const s=await state();if(check(s))return s;await new Promise(r=>setTimeout(r,10));}assert.fail(JSON.stringify(await state()));};
  return {kernel,context,calls,dispatch,ask,state,wait};
}
const task=(ref:string,skillIds:string[],parents:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'LIBRARY_TASK='+ref,upstreamRefs:parents,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds}});

test('all authored task and role bundles export/import without losing rules, examples, references or contracts',async t=>{
  const h=await harness(t),catalog=await readAISkillCatalog(h.context);
  assert.equal(PROFESSIONAL_SKILLS.length,20);assert.equal(catalog.length,33);
  assert.equal(new Set(catalog.map(s=>s.id)).size,catalog.length);
  assert.equal(PROFESSIONAL_SKILLS.filter(s=>s.metadata['echo8-kind']==='role').length,7);
  for(const skill of PROFESSIONAL_SKILLS){
    const descriptor=catalog.find(s=>s.id===skill.id)!;assert.equal(descriptor.packageVersion,skill.id==='builtin/fiction-longform'?'2.5.1':PROFESSIONAL_LIBRARY_VERSION);
    const bundle=skillBundleFromRecord(skill);validateSkillLayout(bundle);assert.equal(inspectSkillCompatibility(bundle).status,'ready');
    const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:descriptor.revision});
    assert.deepEqual(exported.files,bundle.files);
    const artifact=skillExportArtifact([exported]),imported=await readSkillImport([new File([artifact.blob],artifact.filename)],false);
    assert.deepEqual(imported.files,exported.files);assert.deepEqual(parseStandardSkill(imported.markdown),parseStandardSkill(exported.markdown));
    const details=await readAISkillDetails(h.context,descriptor,new AbortController().signal);
    for(const path of ['references/workflow.md','references/output.md','references/gotchas.md'])assert(details.ruleParts.some(p=>p.path===path&&p.text===bundle.files.find(f=>f.path===path)!.text));
    assert(!details.ruleParts.some(p=>p.path==='references/examples.md'),'optional examples stay progressive');
    const calibration=[...PROFESSIONAL_TASKS,...SPECIALIST_ROLES].find(def=>'builtin/'+def.id===skill.id)?.calibration;
    if(calibration){const rules=details.ruleParts.find(p=>p.path==='references/workflow.md')!.text;assert(rules.includes(calibration.problem));assert(rules.includes(calibration.repair),'calibration must be in mandatory rules, not only an optional example');}
    assert(isAssistantContextPolicy(JSON.parse(bundle.files.find(f=>f.path==='references/context.json')!.text)));
    assert(isSkillOutputContract(JSON.parse(bundle.files.find(f=>f.path==='references/format.json')!.text)));
    assert.deepEqual(roleCapabilities(h.context,{skillIds:[skill.id]}),[],'authored rules grant no host permissions');
  }
  assert.equal(h.calls.length,0);
});

test('expanded catalog retains every one of 48 personal skills alongside all builtins',async t=>{
  const h=await harness(t),ids:string[]=[];
  for(let i=0;i<48;i++){const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...createSkillBundle('personal-'+i,'个人技能 '+i,'按个人规则工作。')});ids.push(skill.id);}
  const catalog=await readAISkillCatalog(h.context);assert.equal(catalog.length,BUILTIN_SKILLS.length+48);
  for(const id of [...ids,...BUILTIN_SKILLS.map(s=>s.id)])assert(catalog.some(s=>s.id===id),id);
  await assert.rejects(h.kernel.capabilities.request('ai.skills.catalog@1'),/unavailable/u);
  const last=catalog.find(s=>s.id===ids.at(-1))!;assert((await readAISkillDetails(h.context,last,new AbortController().signal)).instructions);
  await assert.rejects(h.dispatch('ai.skills.saveBundle@1',{version:1,...createSkillBundle('one-too-many','额外技能','超出个人上限。')}),/已满/u);
  assert.equal(h.calls.length,0);
});
test('exported files and read metadata are snapshots and cannot mutate builtin rules without a revision',async t=>{
 const h=await harness(t),skill=PROFESSIONAL_SKILLS.find(s=>s.id==='builtin/narrative-specialist')!,descriptor=(await readAISkillCatalog(h.context)).find(s=>s.id===skill.id)!;
 const original=skill.files.find(f=>f.path==='scripts/inspect-text.json')!.text;
 const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:descriptor.revision});exported.files.find(f=>f.path==='scripts/inspect-text.json')!.text='MUTATED_EXPORT_MUST_STAY_LOCAL';
 const reads=await h.kernel.capabilities.requestAll<import('../src/protocols/ai-skills.ts').AISkillReadContribution>('ai.skills.read@1',{version:1,id:skill.id,expectedRevision:descriptor.revision});reads.find(r=>r.handled)!.metadata!['version']='MUTATED_METADATA_MUST_STAY_LOCAL';
 assert.equal(skill.files.find(f=>f.path==='scripts/inspect-text.json')!.text,original);assert.equal(skill.metadata.version,PROFESSIONAL_LIBRARY_VERSION);
 const again=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:descriptor.revision});assert.equal(again.files.find(f=>f.path==='scripts/inspect-text.json')!.text,original);assert.equal((await readAISkillCatalog(h.context)).find(s=>s.id===skill.id)!.revision,descriptor.revision);assert.equal(h.calls.length,0);
});

test('changed builtin content rejects old default revisions while existing personal methods remain authoritative',async t=>{
  const h=await harness(t),id='builtin/narrative-specialist',current=(await readAISkillCatalog(h.context)).find(s=>s.id===id)!;
  assert.equal(current.revision,PROFESSIONAL_LIBRARY_REVISION);
  await assert.rejects(h.kernel.capabilities.request('ai.skills.read@1',{version:1,id,expectedRevision:1}),/修订/u);
  await assert.rejects(h.kernel.capabilities.request('ai.skills.resourceRead@1',{version:1,id,expectedRevision:1,path:'references/workflow.md',start:0,length:50}),/修订/u);
  const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id,expectedRevision:current.revision});
  await assert.rejects(h.dispatch('ai.skills.saveBundle@1',{version:1,id,expectedRevision:1,markdown:exported.markdown,files:exported.files}),/修订/u);
  exported.files.find(f=>f.path==='references/workflow.md')!.text+='\nPERSONAL_METHOD_839';
  const saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,id,expectedRevision:current.revision,markdown:exported.markdown,files:exported.files});assert.equal(saved.revision,current.revision+1);
  assert.match((await readAISkillDetails(h.context,saved,new AbortController().signal)).instructions!,/PERSONAL_METHOD_839/u);
  assert.equal(h.calls.length,0);
});

test('current catalog merges providers, rejects retired versions and ambiguity and fails visibly on overflow',async()=>{
  const skill=(id:string,provider:string):AISkillDescriptor=>({version:1,id,provider,name:id,description:'可用技能',revision:1});
  let contributions:unknown[]=[{version:2,provider:'first',skills:[skill('new-item','first'),skill('collision','first')]},{version:2,provider:'second',skills:[skill('other-item','second'),skill('collision','second')]}];
  const requested:string[]=[];
  const context={capabilities:testCapabilities({requestAll:async(key:string)=>{requested.push(key);return contributions;}})} as unknown as PluginContext;
  assert.deepEqual((await readAISkillCatalog(context)).map(s=>s.id),['new-item','other-item']);
  assert.deepEqual(requested,['ai.skills.catalog@2']);
  contributions=[{version:1,provider:'old',skills:[skill('old-item','old')]}];await assert.rejects(readAISkillCatalog(context),/版本/u);
  contributions=[{version:2,provider:'first',skills:Array.from({length:129},(_,i)=>skill('item-'+i,'first'))}];await assert.rejects(readAISkillCatalog(context),/限额/u);
  contributions=[{version:2,provider:'first',skills:Array.from({length:128},(_,i)=>skill('item-'+i,'first'))},{version:2,provider:'second',skills:[skill('extra','second')]}];await assert.rejects(readAISkillCatalog(context),/合计/u);
  const abort=new AbortController();abort.abort();await assert.rejects(readAISkillCatalog(context,abort.signal),{name:'AbortError'});
});

test('a personal role override and hidden library item survive fresh personal restoration without entering the book',async t=>{
  const h=await harness(t),id='builtin/character-specialist',base=(await readAISkillCatalog(h.context)).find(s=>s.id===id)!;
  const bundle=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id,expectedRevision:base.revision});
  bundle.files.find(f=>f.path==='references/workflow.md')!.text+='\nAUTHOR_PERSONAL_METHOD_784 保留作者的人物方法。';
  const saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,id,expectedRevision:base.revision,markdown:bundle.markdown,files:bundle.files});
  await h.dispatch('ai.skills.remove@2',{version:1,id:'builtin/cover-direction',expectedRevision:base.revision});await h.dispatch('ai.skills.persistPersonal@1');
  const key='ai-assistant:installed-skill-packages@1',asset=(await h.kernel.persistence.readPersonalTextAsset(key))!;
  const book=await h.ask<ProjectSource>('system.project.source');assert(!JSON.stringify(book.document).includes('AUTHOR_PERSONAL_METHOD_784'));
  const fresh=new ApplicationKernel([...plugins(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await fresh.persistence.writePersonalTextAsset(key,asset);await fresh.start();t.after(()=>stop(fresh));
  await fresh.router.dispatch('ai.skills.persistPersonal@1',undefined,'core.test');
  const context={capabilities:testCapabilities(fresh.capabilities),store:fresh.store} as unknown as PluginContext,catalog=await readAISkillCatalog(context);
  const role=catalog.find(s=>s.id===id)!;assert.equal(role.revision,saved.revision);assert(!catalog.some(s=>s.id==='builtin/cover-direction'));
  assert.match((await readAISkillDetails(context,role,new AbortController().signal)).instructions!,/AUTHOR_PERSONAL_METHOD_784/u);
  await assert.rejects(fresh.router.dispatch('ai.skills.saveBundle@1',{version:1,id,expectedRevision:1,markdown:bundle.markdown,files:bundle.files},'core.test'),/修订/u);
});

test('native branches and a join load only selected authored rules and publish through the existing executor',async t=>{
  const h=await harness(t,r=>{
    const own=r.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;
    const ref=own.match(/LIBRARY_TASK=(\w+)/u)![1]!;
    const raw=JSON.stringify(r.messages);
    if(ref==='join'){assert(raw.includes('STRUCTURE_RESULT_784'));assert(raw.includes('CHARACTER_RESULT_784'));}
    return {text:ref==='structure'?'STRUCTURE_RESULT_784':ref==='character'?'CHARACTER_RESULT_784':'JOIN_RESULT_784',provider:'fixture',model:'fixture',finishReason:'stop'};
  });
  const tasks=[task('structure',['builtin/fiction-longform','builtin/story-structure-specialist']),task('character',['builtin/character-specialist']),task('join',['builtin/fiction-longform','builtin/narrative-specialist'],['structure','character'])];
  await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks});const cards=(await h.state()).graph.cards;
  const rules=await readAssistantRules(h.context,cards[0]!,new AbortController().signal);assert.equal(rules.contracts.length,2);assert.equal(rules.policy.output?.preferredTokens,4096);
  await h.dispatch('ai.context.preview@1',{version:1,cardId:cards[0]!.id});
  const preview=(await h.ask<AssistantContextView>('ai.context.state@1',{cardId:cards[0]!.id})).preview!;assert.equal(preview.status,'ready');assert.equal(h.calls.length,0);
  const book=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));await h.dispatch('system.document.replace',book);
  await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');assert.equal(h.calls.length,3);
  const request=h.calls.find(r=>r.messages.some(m=>m.content.startsWith('任务要求：\nLIBRARY_TASK=structure')))!;
  const content=JSON.stringify(request.messages);assert(content.includes('原局势—目标—阻力—选择—代价—新局势'));
  assert(!content.includes('书稿查询员：执行步骤'));assert(!content.includes('以上为独立编写的教学例子'));
  for(const card of cards)assert.equal(done.run!.tasks[card.id]!.status,'published');
  const join=cards.find(c=>c.name==='join')!,result=done.run!.tasks[join.id]!.outputs[0]!;
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:result.id,start:0,length:100})).text,'JOIN_RESULT_784');
});

test('authored creative workflow rejects a corrupt candidate, keeps both branch results and rechecks locked manual prose after reopen',async t=>{
  const locked='这句话由作者锁定，逐字保留。';
  let draftCount=0,reviewCount=0;
  const h=await harness(t,request=>{
    const raw=JSON.stringify(request.messages),ref=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.match(/QUALITY_TASK=([a-z-]+)/u)![1]!;
    let text='';
    if(ref==='structure')text='PLAN_724：敲门时停止，不揭示身份。';
    else if(ref==='characters')text='VOICE_724：严厉但通过移灯照顾学徒。';
    else if(ref==='draft'){
      assert(raw.includes('PLAN_724'));assert(raw.includes('VOICE_724'));
      if(++draftCount>1){assert(raw.includes(INJECTED_ERROR));assert(raw.includes('错误位于结尾'));}
      text='原始正文_724：林砚停在门前，铜钥匙仍在周衡手里。';
    }else if(ref==='review'){
      const passed=++reviewCount>1;
      text=JSON.stringify({outputs:[{body:acceptanceFixture(request,passed?'pass':'fail',passed?'对照当前稿，结尾未开门，钥匙仍由周衡保管。':'错误位于结尾：拿走钥匙、揭晓身份和开门均违背委托。','请移除越界内容，保留其余正文。')}],loopVerdict:{version:1,passed,feedback:passed?'':'错误位于结尾，请移除越界内容，保留其余正文。'}});
    }else if(ref==='polish'){
      assert(raw.includes('原始正文_724'));
      text='修订正文_724：林砚停在门前，铜钥匙仍在周衡手里。'+(raw.includes(locked)?'\n'+locked:'');
    }else if(ref==='final-review'){
      assert(raw.includes('修订正文_724'));if(raw.includes('作者明确锁定：'))assert(raw.includes(locked));
      text=JSON.stringify({outputs:[{body:acceptanceFixture(request,'pass','对照当前修订稿、原委托及作者约束检查，具备原文依据。')}],loopVerdict:{version:1,passed:true,feedback:''}});
    }else if(ref==='publication')text='交付正文_724：林砚停在门前。'+(raw.includes(locked)?'\n'+locked:'');
    else assert.fail(ref);
    return {text,provider:'fixture',model:'fixture',finishReason:'stop'};
  });
  const source=await h.dispatch<{id:string}>('node.create',{title:'委托',body:CREATIVE_BRIEF});
  const contract=await h.dispatch<{id:string}>('node.create',{title:'作者保留条件',body:'没有额外锁定句。'});
  await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:creativeTasks(source.id,contract.id)});
  await h.dispatch('ai.collaboration.start@1');
  let checkpoint=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='review'));
  const draft=checkpoint.graph.cards.find(c=>c.name==='正文写作')!,first=checkpoint.run!.tasks[draft.id]!,candidate=first.outputs[0]!;
  await h.dispatch('content.applyDelta',{nodeId:candidate.id,start:candidate.length,deleteCount:0,insert:'\n'+INJECTED_ERROR,expectedRevision:candidate.revision});
  await h.dispatch('ai.collaboration.publish@1',{runId:checkpoint.run!.id,cardId:draft.id,attempt:first.attempt});
  checkpoint=await h.wait(s=>s.run?.tasks[draft.id]?.status==='review'&&s.run.tasks[draft.id]!.attempt!==first.attempt);
  const next=checkpoint.run!.tasks[draft.id]!;await h.dispatch('ai.collaboration.publish@1',{runId:checkpoint.run!.id,cardId:draft.id,attempt:next.attempt});
  const completed=await h.wait(s=>s.run?.state==='completed'),review=completed.graph.cards.find(c=>c.name==='审稿返工')!;
  assert.deepEqual(completed.run!.loops![review.id]!.history.map(item=>item.verdict.passed),[false,true]);
  const before=structuredClone(completed.run!.tasks),editor=completed.graph.cards.find(c=>c.name==='表达修订')!,out=completed.run!.tasks[editor.id]!.outputs[0]!;
  await h.dispatch('ai.workflow.takeover@1',{runId:completed.run!.id,cardId:editor.id,mode:'edit',targetId:out.id});
  await h.dispatch('content.applyDelta',{nodeId:out.id,start:out.length,deleteCount:0,insert:'\n'+locked,expectedRevision:out.revision});
  await h.dispatch('content.applyDelta',{nodeId:contract.id,start:0,deleteCount:'没有额外锁定句。'.length,insert:'作者明确锁定：'+locked,expectedRevision:1});
  const snapshot=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source'))),count=h.calls.length;
  await h.dispatch('system.document.replace',snapshot);assert.equal(h.calls.length,count);
  assert.equal((await h.ask<{action:string}>('ai.workflow.workbench@1',{cardId:editor.id})).action,'rerun');
  await h.dispatch('ai.workflow.continue@1',{runId:completed.run!.id,cardId:editor.id});const done=await h.wait(s=>s.run?.state==='completed');
  assert.equal(h.calls.length-count,3,'only polish, its reviewer and the downstream publisher rerun');
  for(const name of ['结构规划','人物方案','正文写作','审稿返工']){const card=done.graph.cards.find(c=>c.name===name)!;assert.deepEqual(done.run!.tasks[card.id],before[card.id]);}
  const publisher=done.graph.cards.find(c=>c.name==='发布材料')!,output=done.run!.tasks[publisher.id]!.outputs[0]!;
  assert((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:1000})).text.includes(locked));
});

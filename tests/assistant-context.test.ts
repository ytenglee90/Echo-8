import assert from 'node:assert/strict';
import test from 'node:test';
import {ApplicationKernel} from '../src/core/kernel.ts';
import type {PatchOperation,PluginContext} from '../src/core/contracts.ts';
import {defineManifest} from '../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {createSkillBundle} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {parseStandardSkill,serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {adaptImportedSkill} from '../src/plugins/ai-assistant/skill-import-adapter.ts';
import {mergeContextPolicies} from '../src/plugins/ai-assistant/engine/skill-rules.ts';
import {migrateAssistantContext} from '../src/plugins/ai-assistant/engine/context-migration.ts';
import {isAssistantContextPolicy,isAssistantContextReport,type AssistantContextPolicy,type AssistantContextView} from '../src/protocols/assistant-context.ts';
import type {CollaborationPlan,CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {AIGenerateRequest,AIGenerateResult,AIContextReadRequest,AIMemoryIndexRecord} from '../src/protocols/ai.ts';
import type {GroupRecord} from '../src/protocols/groups.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import {parseProject,serializeProject} from '../src/plugins/import-export/codec.ts';
import {estimateAITokens} from '../src/services/ai-token-estimate.ts';

const delay=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
const role=(ref:string,parents:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'完成当前任务 '+ref,upstreamRefs:parents,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
async function fixture(t:{after(fn:()=>Promise<void>):void},generate:(r:AIGenerateRequest)=>Promise<AIGenerateResult>=async()=>({text:'真实成果',provider:'fixture',model:'fixture',finishReason:'stop'})){
  const calls:AIGenerateRequest[]=[],memories=new Map<string,{text:string;revision:number}>(),memoryReads:string[]=[];let window=16000;
  const provider={manifest:defineManifest('context-fixture','fixture',{providesCapabilities:['ai.generate@1','ai.provider.catalog@1','context.read@1']}),start(c:PluginContext){
    c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async r=>{calls.push(r);return generate(r);}});
    c.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture',options:[{id:'fixture',label:'fixture',platform:'openai-compatible',model:'fixture',contextWindowTokens:window,configured:true}]})});
    c.capabilities.provide<AIContextReadRequest>({key:'context.read@1',invoke:r=>{const m=memories.get(r.sourceId);if(!m)return {handled:false};if(r.length)memoryReads.push(r.sourceId);return {handled:true,source:{sourceId:r.sourceId,title:r.sourceId,kind:'text',provider:'context-fixture',revision:m.revision,length:m.text.length},start:r.start,text:m.text.slice(r.start,r.start+r.length)};}});
  }};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()]);await kernel.start();
  t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
  kernel.router.registerCommand('ai-assistant',{type:'context-fixture-patch',handle:input=>({transaction:{label:'fixture',history:false,patches:input as PatchOperation[]}})});
  const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test'),ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
  const state=()=>ask<CollaborationState>('ai.collaboration.state@1'),wait=async(check:(s:CollaborationState)=>boolean)=>{for(let i=0;i<500;i++){const s=await state();if(check(s))return s;await delay(10);}assert.fail(JSON.stringify(await state()));};
  const plan=async(tasks:CollaborationPlan['tasks'])=>{await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});return (await state()).graph.cards;};
  const view=(cardId:string,offset=0)=>ask<AssistantContextView>('ai.context.state@1',{cardId,offset});
  const preview=async(cardId:string)=>{await dispatch('ai.context.preview@1',{version:1,cardId});return (await view(cardId)).preview!;};
  const skill=async(id:string,policy?:AssistantContextPolicy,contract?:unknown,measurements=false)=>{const bundle=createSkillBundle(id,id,'上下文规则','RULE_COMPLETE_82K 按任务要求处理；不得省略必读规则。'),parsed=parseStandardSkill(bundle.markdown);if(policy)bundle.files.push({path:'context.json',text:JSON.stringify(policy)});if(contract)bundle.files.push({path:'result.json',text:JSON.stringify(contract)});bundle.files.push({path:'references/optional.md',text:'OPTIONAL_UNREAD_77Z'});bundle.markdown=serializeStandardSkill({...parsed,name:id,metadata:{...parsed.metadata,...measurements?{'echo8-source-measurements':'1'}:{},...policy?{'echo8-context-contract':'context.json'}:{},...contract?{'echo8-output-contract':'result.json'}:{}}});return dispatch<{id:string;revision:number}>('ai.skills.saveBundle@1',{version:1,...bundle});};
  const node=(title:string,body:string)=>dispatch<{id:string}>('node.create',{title,body});
  const save=async()=>parseProject(await serializeProject(await ask<ProjectSource>('system.project.source')));
  return {kernel,dispatch,ask,state,wait,plan,view,preview,skill,node,save,calls,memories,memoryReads,setWindow:(n:number)=>{window=n;},patch:(patches:PatchOperation[])=>dispatch('context-fixture-patch',patches)};
}

test('preview shares first-request assembly without model, lease, journal or document writes',async t=>{
  const h=await fixture(t),source=await h.node('公开资料','FACT_BODY_19X'),unrelated=await h.node('无关资料','NEVER_READ_91X'),skill=await h.skill('context-rules');
  const [card]=await h.plan([{...role('新闻'),inputNodeIds:[source.id],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  let effects=0;const stops=['execution.lease@1','persistence.barrier@1'].map(key=>h.kernel.capabilities.register('forbidden-preview',{key,priority:200,invoke:()=>{effects++;throw new Error('Preview touched an execution effect');}}));
  const before=h.kernel.store.snapshot().document;const report=await h.preview(card!.id);stops.forEach(stop=>stop());
  assert.equal(report.status,'ready');assert.equal(report.stale,undefined);assert.equal(h.calls.length,0);assert.equal(effects,0);assert.deepEqual(h.kernel.store.snapshot().document,before);assert.equal((await h.state()).run,undefined);
  assert(report.items.some(i=>i.id===source.id&&i.category==='reference'&&i.ranges[0]?.length==='FACT_BODY_19X'.length));assert(!report.items.some(i=>i.id===unrelated.id));assert(report.items.some(i=>i.path==='references/optional.md'&&i.status==='lazy'));
  assert.equal(report.allocations.reduce((n,a)=>n+a.tokens,0),report.budget.inputTokens);assert.doesNotMatch(JSON.stringify(report),/FACT_BODY_19X|NEVER_READ_91X|RULE_COMPLETE_82K|OPTIONAL_UNREAD_77Z/u);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');const actual=(await h.view(card!.id)).actual!;
  assert.equal(h.calls.length,1);assert.equal(actual.budget.inputTokens,estimateAITokens(JSON.stringify(h.calls[0]!.messages))+estimateAITokens(JSON.stringify(h.calls[0]!.tools??[])));
  assert.equal(actual.budget.inputTokens,report.budget.inputTokens);assert.equal(actual.budget.outputTokens,report.budget.outputTokens);assert.equal((JSON.stringify(h.calls[0]!.messages).match(/RULE_COMPLETE_82K/gu)??[]).length,1);
  assert(!JSON.stringify(h.calls[0]!.messages).includes('hanCodePoints'),'no measurement overhead when the selected skill did not request it');
});

test('only connected source changes stale a preview and the next preview uses the current revision',async t=>{
  const h=await fixture(t),source=await h.node('输入','旧资料'),other=await h.node('别处','其他'),[card]=await h.plan([{...role('脚本'),inputNodeIds:[source.id]}]);await h.preview(card!.id);
  await h.dispatch('content.applyDelta',{nodeId:other.id,start:0,deleteCount:0,insert:'新',expectedRevision:1});await delay(20);assert.equal((await h.view(card!.id)).preview!.stale,undefined);
  await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:0,insert:'新',expectedRevision:1});await delay(20);assert.equal((await h.view(card!.id)).preview!.stale,true);
  assert.equal((await h.preview(card!.id)).items.find(i=>i.id===source.id)!.revision,2);assert.equal(h.calls.length,0);
});

test('a future upstream is waiting evidence and never treated as a published draft',async t=>{
  const h=await fixture(t),cards=await h.plan([role('提取'),role('脚本',['提取'])]),report=await h.preview(cards[1]!.id);
  assert.equal(report.status,'waiting');assert(report.items.some(i=>i.id===cards[0]!.id&&i.status==='waiting'&&i.includedCharacters===0));assert.equal(h.calls.length,0);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');const actual=(await h.view(cards[1]!.id)).actual!;assert(actual.items.some(i=>i.category==='flow'&&i.status==='included'));assert.equal(h.calls.length,2);
});

test('a published artifact behind an unfinished loop is not admitted by downstream preview',async t=>{
  let release!:()=>void;const gate=new Promise<void>(r=>{release=r;});const h=await fixture(t,async request=>{const instruction=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;if(instruction.includes('完成当前任务 验收')){await gate;return {text:JSON.stringify({outputs:[{body:'检查报告'}],loopVerdict:{version:1,passed:true,feedback:''}}),provider:'fixture',model:'fixture',finishReason:'stop'};}return {text:'真实上游成果',provider:'fixture',model:'fixture',finishReason:'stop'};});
  try{const cards=await h.plan([role('初稿'),{...role('验收',['初稿']),loop:{version:2,entryId:'初稿',criteriaSource:'skills',maxRounds:2}},role('交付',['初稿'])]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.tasks[cards[0]!.id]?.status==='published'&&h.calls.length===2);const report=await h.preview(cards[2]!.id);assert.equal(report.status,'waiting');assert.equal(report.stale,undefined);assert.match(JSON.stringify(report.issues),/循环验收放行/u);assert(!report.items.some(i=>i.category==='flow'&&i.status==='included'));assert.equal(h.calls.length,2);release();await h.wait(s=>s.run?.state==='completed');assert.equal(h.calls.length,3);}finally{release();}
});

test('contradictory selected schemas report skill IDs and field before a run or fee',async t=>{
  const h=await fixture(t),schema=(type:string)=>({version:1,kind:'json',schema:{type:'object',required:['headline'],properties:{headline:{type}}}}),a=await h.skill('string-rule',undefined,schema('string')),b=await h.skill('number-rule',undefined,schema('number'));
  const [card]=await h.plan([{...role('核查'),agentOptions:{version:1,mode:'auto',skillIds:[a.id,b.id]}}]),report=await h.preview(card!.id);
  assert.equal(report.status,'blocked');assert.match(JSON.stringify(report.issues),/string-rule.*number-rule.*headline/u);assert.equal((await h.state()).run,undefined);assert.equal(h.calls.length,0);
});

test('skill-required reference counts block both preview and execution with no model request',async t=>{
  const h=await fixture(t),skill=await h.skill('needs-reference',{version:1,sources:{reference:{coverage:'full',minSources:1}}}),[card]=await h.plan([{...role('核实'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  const report=await h.preview(card!.id);assert.equal(report.status,'blocked');assert.match(JSON.stringify(report.issues),/至少 1 份参考资料/u);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));assert.equal(h.calls.length,0);assert.equal((await h.view(card!.id)).actual!.status,'blocked');
});

test('full sources above the character envelope are rejected before any body read',async t=>{
  const h=await fixture(t),n=await h.node('巨大资料','巨'.repeat(48001)),[card]=await h.plan([{...role('整理'),inputNodeIds:[n.id]}]);let reads=0;
  const stop=h.kernel.capabilities.register('count-body',{key:'content.read@1',priority:200,invoke:()=>{reads++;throw new Error('Oversized body must not be read');}});
  try{const report=await h.preview(card!.id);assert.equal(report.status,'blocked');assert.match(JSON.stringify(report.issues),/48000/u);assert.equal(reads,0);assert.equal(h.calls.length,0);}finally{stop();}
});

test('an explicit excerpt policy bounds reads and preserves complete rules and output reservation',async t=>{
  const h=await fixture(t),n=await h.node('长资料','HEAD_FACT_22A\n'+'余'.repeat(80000)+'UNSENT_TAIL_66R'),skill=await h.skill('excerpt-rules',{version:1,sources:{reference:{coverage:'excerpt',minSources:1,maxCharacters:1800}},output:{minimumTokens:1500,preferredTokens:3000}}),[card]=await h.plan([{...role('新闻'),inputNodeIds:[n.id],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  const report=await h.preview(card!.id),item=report.items.find(i=>i.id===n.id)!;assert.equal(report.status,'ready');assert.equal(item.status,'excerpt');assert(item.includedCharacters>0&&item.includedCharacters<=1800);assert.equal(item.ranges[0]!.start,0);assert.match(item.reason!,/其余正文未发送/u);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');assert.match(JSON.stringify(h.calls[0]!.messages),/HEAD_FACT_22A|RULE_COMPLETE_82K/u);assert.doesNotMatch(JSON.stringify(h.calls[0]!.messages),/UNSENT_TAIL_66R/u);assert(h.calls[0]!.maxOutputTokens>=1500);assert.equal((await h.view(card!.id)).actual!.budget.sourceCharacters,item.includedCharacters);
});

test('textbox excerpts cannot leak their unsent visible text through source-title metadata',async t=>{
  const h=await fixture(t),n=await h.node('TEXTBOX_HEAD_82A '+'长'.repeat(12000)+'TEXTBOX_UNSENT_99Z','隐藏正文'),skill=await h.skill('textbox-excerpt',{version:1,sources:{reference:{coverage:'excerpt',minSources:1,maxCharacters:900}}});
  await h.dispatch('node.presentation.set',{id:n.id,presentation:'text-box'});const [card]=await h.plan([{...role('摘取'),inputNodeIds:[n.id],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]),report=await h.preview(card!.id);assert.equal(report.status,'ready');assert.doesNotMatch(JSON.stringify(report),/TEXTBOX_HEAD_82A|TEXTBOX_UNSENT_99Z/u);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');assert.match(JSON.stringify(h.calls[0]!.messages),/TEXTBOX_HEAD_82A/u);assert.doesNotMatch(JSON.stringify(h.calls[0]!.messages),/TEXTBOX_UNSENT_99Z|隐藏正文/u);
});

test('an excerpt character limit never sends half of a Unicode surrogate pair',async t=>{
  const h=await fixture(t),n=await h.node('Unicode资料','A🧭TAIL'),skill=await h.skill('unicode-excerpt',{version:1,sources:{reference:{coverage:'excerpt',minSources:1,maxCharacters:2}}}),[card]=await h.plan([{...role('摘取'),inputNodeIds:[n.id],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  const report=await h.preview(card!.id);assert.equal(report.items.find(i=>i.id===n.id)!.includedCharacters,1);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');const evidence=JSON.parse(h.calls[0]!.messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'))!.content.split('\n').slice(1).join('\n')) as Array<{text:string}>;assert.equal(evidence[0]!.text,'A');
});

test('parallel destination collisions appear in preview and explicit native task order resolves them',async t=>{
  const h=await fixture(t),n=await h.node('共同目标','保留稿');let cards=await h.plan([{...role('甲'),outputNodeIds:[n.id]},{...role('乙'),outputNodeIds:[n.id]}]);const blocked=await h.preview(cards[0]!.id);assert.equal(blocked.status,'blocked');assert.match(JSON.stringify(blocked.issues),/并行写入同一目标/u);assert.equal(h.calls.length,0);
  cards=await h.plan([{...role('甲'),outputNodeIds:[n.id]},{...role('乙',['甲']),outputNodeIds:[n.id]}]);assert.equal((await h.preview(cards[0]!.id)).status,'ready');assert.equal(h.calls.length,0);
});

test('an undersized model budget never truncates required skill rules to make a request fit',async t=>{
  const h=await fixture(t);h.setWindow(1800);const skill=await h.skill('large-core'),[card]=await h.plan([{...role('核查'),instruction:'必须执行完整规则。'.repeat(700),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  const report=await h.preview(card!.id);assert.equal(report.status,'blocked');assert.match(JSON.stringify(report.issues),/上下文|预算/u);assert.equal(report.budget.windowTokens,1800);assert.equal(h.calls.length,0);
});

test('model windows above the host envelope remain visible and bounded',async t=>{
  const h=await fixture(t);h.setWindow(1000000);const [card]=await h.plan([role('核查')]),report=await h.preview(card!.id);assert.equal(report.model!.configuredWindowTokens,1000000);assert.equal(report.budget.windowTokens,131072);assert(report.issues.some(i=>i.code==='window-limit'));assert.equal(report.status,'ready');
});

test('an unavailable selected connection is reported before input assembly or generation',async t=>{
  const h=await fixture(t),[card]=await h.plan([{...role('检查'),providerId:'removed-model'}]),report=await h.preview(card!.id);assert.equal(report.status,'blocked');assert(report.issues.some(i=>i.code==='model-missing'));assert.equal(h.calls.length,0);
  await h.kernel.plugins.stop('context-fixture');
  const stop=h.kernel.capabilities.register('unconfigured-model',{key:'ai.provider.catalog@1',priority:200,invoke:()=>({activeId:'removed-model',options:[{id:'removed-model',model:'fixture',platform:'openai-compatible',configured:false,contextWindowTokens:16000}]})});try{const next=await h.preview(card!.id);assert.equal(next.status,'blocked');assert(next.issues.some(i=>i.code==='model-unconfigured'));}finally{stop();}
});

test('unknown context policy versions are retained as files and cannot become executable rules',async t=>{
  const h=await fixture(t),bundle=createSkillBundle('future-context','future-context','Future policy'),parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:'future-context',metadata:{...parsed.metadata,'echo8-context-contract':'context.json'}});bundle.files.push({path:'context.json',text:'{"version":99,"opaque":"PRESERVE"}'});
  const skill=await h.dispatch<{id:string;revision:number}>('ai.skills.saveBundle@1',{version:1,...bundle}),[card]=await h.plan([{...role('检查'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);assert.equal((await h.preview(card!.id)).status,'blocked');const exported=await h.dispatch<{files:Array<{text:string}>}>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:skill.revision});assert(exported.files.some(f=>f.text.includes('PRESERVE')));assert.equal(h.calls.length,0);
});

test('actual context receipts reject another lease, foreign source and inconsistent budgets',async t=>{
  let release!:()=>void;const gate=new Promise<void>(r=>{release=r;}),h=await fixture(t,async()=>{await gate;return {text:'成果',provider:'fixture',model:'fixture',finishReason:'stop'};});
  try{const n=await h.node('资料','事实'),[card]=await h.plan([{...role('检查'),inputNodeIds:[n.id]}]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(()=>h.calls.length===1),task=s.run!.tasks[card!.id]!,page=(await h.view(card!.id)).actual!,{totalItems:_total,nextOffset:_next,stale:_stale,...report}=page;void _total;void _next;void _stale;
    const key={version:1,runId:s.run!.id,cardId:card!.id,attempt:task.attempt,leaseId:task.lease!.id,report};
    await assert.rejects(h.dispatch('ai.collaboration.context.record@1',{...key,leaseId:'wrong-lease'}),/失效/u);
    await assert.rejects(h.dispatch('ai.collaboration.context.record@1',{...key,report:{...report,items:report.items.map(i=>i.id===n.id?{...i,id:'not-connected'}:i)}}),/来源/u);
    await assert.rejects(h.dispatch('ai.collaboration.context.record@1',{...key,report:{...report,budget:{...report.budget,inputTokens:report.budget.inputTokens+1}}}),/预算/u);
    assert.deepEqual((await h.view(card!.id)).actual,page);
  }finally{release();}
});

test('a slow preview leaves editing and cancellation available and never saves a late preview',async t=>{
  const h=await fixture(t),n=await h.node('资料','内容'),[card]=await h.plan([{...role('预检'),inputNodeIds:[n.id]}]);let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
  const stop=h.kernel.capabilities.register('slow-preview',{key:'content.read@1',priority:200,invoke:async()=>{entered=true;await gate;return {revision:1,text:'内容'};}});
  try{const start=h.dispatch('ai.context.preview@1',{version:1,cardId:card!.id}),rejected=assert.rejects(start,/abort|cancel/iu);for(let i=0;i<200&&!entered;i++)await delay(5);assert(entered);const id=(await h.view(card!.id)).preparing!.id;
    await Promise.race([h.node('仍可编辑','用户输入'),delay(1000).then(()=>assert.fail('Preview blocked editing'))]);await h.dispatch('ai.context.cancel@1',{id});await rejected;release();await delay(20);assert.equal((await h.view(card!.id)).preview,undefined);assert.equal(h.calls.length,0);
  }finally{release();stop();}
});

test('a source change during slow preview cannot be presented as a fresh ready plan',async t=>{
  const h=await fixture(t),n=await h.node('资料','内容'),[card]=await h.plan([{...role('预检'),inputNodeIds:[n.id]}]);let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
  const stop=h.kernel.capabilities.register('changing-preview',{key:'content.read@1',priority:200,invoke:async()=>{entered=true;await gate;return {revision:1,text:'内容'};}});
  try{const start=h.preview(card!.id);for(let i=0;i<200&&!entered;i++)await delay(5);await h.dispatch('content.applyDelta',{nodeId:n.id,start:0,deleteCount:0,insert:'新',expectedRevision:1});release();const report=await start;assert(report.stale||report.status==='blocked');assert.equal(h.calls.length,0);}finally{release();stop();}
});

test('hot disable cancels a preview and re-enable starts with no old context cache or paid work',async t=>{
  const h=await fixture(t),n=await h.node('资料','内容'),[card]=await h.plan([{...role('预检'),inputNodeIds:[n.id]}]);let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
  const stop=h.kernel.capabilities.register('preview-unplug',{key:'content.read@1',priority:200,invoke:async()=>{entered=true;await gate;return {revision:1,text:'内容'};}});
  try{const start=h.dispatch('ai.context.preview@1',{version:1,cardId:card!.id}),rejected=assert.rejects(start,/abort|cancel|owner changed/iu);for(let i=0;i<200&&!entered;i++)await delay(5);assert(entered);await h.kernel.plugins.stop('ai-assistant');await rejected;release();stop();await h.kernel.plugins.start('ai-assistant');assert.equal((await h.view(card!.id)).preview,undefined);assert.equal((await h.preview(card!.id)).status,'ready');assert.equal(h.calls.length,0);}finally{release();stop();}
});

test('document replacement cancels in-flight preview and cannot adopt its late source report',async t=>{
  const h=await fixture(t),n=await h.node('资料','内容'),[card]=await h.plan([{...role('预检'),inputNodeIds:[n.id]}]),saved=await h.save();let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
  const stop=h.kernel.capabilities.register('preview-replace',{key:'content.read@1',priority:200,invoke:async()=>{entered=true;await gate;return {revision:1,text:'内容'};}});
  try{const pending=h.dispatch('ai.context.preview@1',{version:1,cardId:card!.id}),rejected=assert.rejects(pending,/abort|cancel|失效/iu);for(let i=0;i<200&&!entered;i++)await delay(5);assert(entered);await h.dispatch('system.document.replace',saved);await rejected;release();await delay(20);assert.equal((await h.view(card!.id)).preview,undefined);assert.equal(h.calls.length,0);}finally{release();stop();}
});

test('missing external resources surface in preflight while their original remains intact',async t=>{
  const h=await fixture(t),raw='---\nname: external-context\ndescription: external\n---\nRead [required](references/lost.md).\n```sh\nnode scripts/check.js\n```',bundle=adaptImportedSkill({markdown:raw,files:[]});
  const skill=await h.dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle}),[card]=await h.plan([{...role('资料'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]),report=await h.preview(card!.id);assert.equal(report.status,'blocked');assert.match(JSON.stringify(report.issues),/references\/lost.md|本地脚本/u);assert.equal(h.calls.length,0);
});

test('source reports page group members and never enumerate or send unrelated canvas bodies',async t=>{
  const h=await fixture(t),ids:string[]=[];for(let i=0;i<42;i++)ids.push((await h.node('资料'+i,'事实'+i)).id);const outside=await h.node('未连接','OUTSIDE_SECRET');
  await h.dispatch('selection.set',{ids});await h.dispatch('group.create',{title:'输入组'});const [group]=await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  const [card]=await h.plan([{...role('汇总'),objectBindings:{version:1,inputGroupIds:[group!.id],insertionGroupIds:[]}}]),first=await h.preview(card!.id);assert(first.totalItems>42);assert.equal(first.items.length,20);assert.equal(first.nextOffset,20);const next=(await h.view(card!.id,20)).preview!;assert(next.items.length>0);assert(![...first.items,...next.items].some(i=>i.id===outside.id));assert.equal(h.calls.length,0);
  await h.dispatch('group.membership.add',{groupId:group!.id,nodeIds:[outside.id]});await delay(20);assert.equal((await h.view(card!.id)).preview!.stale,true);
});

test('actual metadata survives book round-trip, while preview cache does not',async t=>{
  const h=await fixture(t),n=await h.node('资料','SECRET_BODY_KEEP_33Z'),[card]=await h.plan([{...role('输出'),inputNodeIds:[n.id]}]);await h.preview(card!.id);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');const before=(await h.view(card!.id)).actual!;
  const saved=await h.save();assert.equal(saved.manifest.plugins.find(p=>p.id==='ai-assistant')!.dataVersion,26);await h.dispatch('system.document.replace',saved);await delay(20);const restored=await h.view(card!.id);assert.equal(restored.preview,undefined);assert.deepEqual(restored.actual,before);assert.equal(h.calls.length,1);assert.doesNotMatch(JSON.stringify(restored.actual),/SECRET_BODY_KEEP_33Z/u);
});

test('shared memory assembly reads only the selected saved original and never sibling memories',async t=>{
  const h=await fixture(t),id='memory:shared',text='GRANTED_MEMORY_72X';h.memories.set(id,{text,revision:1});h.memories.set('memory:sibling',{text:'SIBLING_PRIVATE_19Z',revision:1});
  const record=(sourceId:string):AIMemoryIndexRecord=>({schemaVersion:2,sourceId,sessionId:'other-assistant',title:sourceId,sourceRevision:1,sourceLength:h.memories.get(sourceId)!.text.length,summary:'摘要',keywords:[],anchors:[],createdAt:1,enabled:true});
  await h.patch([id,'memory:sibling'].map(key=>({op:'set',domain:'document',namespace:'aiMemoryIndex',key,value:record(key)})));
  const [card]=await h.plan([{...role('共享核查'),memorySourceIds:[id]}]),report=await h.preview(card!.id);assert.equal(report.status,'ready');assert(report.items.some(i=>i.id===id&&i.category==='memory'&&i.status==='included'));assert(h.memoryReads.every(source=>source===id));assert.doesNotMatch(JSON.stringify(report),/GRANTED_MEMORY_72X|SIBLING_PRIVATE_19Z/u);
});

test('revoking memory during preparation makes the old preview stale or blocked',async t=>{
  const h=await fixture(t),id='memory:revoke';h.memories.set(id,{text:'PRIVATE_MEMORY',revision:1});
  await h.patch([{op:'set',domain:'document',namespace:'aiMemoryIndex',key:id,value:{schemaVersion:2,sourceId:id,sessionId:'other',title:id,sourceRevision:1,sourceLength:14,summary:'摘要',keywords:[],anchors:[],createdAt:1,enabled:true}}]);
  const [card]=await h.plan([{...role('记忆核对'),memorySourceIds:[id]}]);let entered=false,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
  const stop=h.kernel.capabilities.register('memory-gate',{key:'context.read@1',priority:200,invoke:async value=>{const r=value as AIContextReadRequest;if(r.sourceId!==id)return {handled:false};if(r.length){entered=true;await gate;}return {handled:true,source:{sourceId:id,title:id,kind:'text',provider:'context-fixture',revision:1,length:14},start:r.start,text:'PRIVATE_MEMORY'.slice(r.start,r.start+r.length)};}});
  try{const pending=h.preview(card!.id);for(let i=0;i<200&&!entered;i++)await delay(5);assert(entered);const graph=(await h.state()).graph,windows=(h.kernel.store.snapshot().workspace.namespaces.aiAssistantUI?.assistants as Array<{sessionId:string;memorySourceIds?:string[]}>|undefined)??[];
    await h.patch([{op:'set',domain:'document',namespace:'aiCollaboration',key:'graph',value:{...graph,revision:graph.revision+1,cards:graph.cards.map(c=>({...c,memorySourceIds:[]}))}}]);await h.patch([{op:'set',domain:'workspace',namespace:'aiAssistantUI',key:'assistants',value:windows.map(w=>({...w,memorySourceIds:[]}))}]);release();const report=await pending;assert(report.stale||report.status==='blocked');assert.equal(h.calls.length,0);
  }finally{release();stop();}
});

test('report validation rejects unknown versions, raw content fields and out-of-source ranges',async t=>{
  const h=await fixture(t),[card]=await h.plan([role('检查')]);const page=await h.preview(card!.id),{totalItems:_total,nextOffset:_next,stale:_stale,...report}=page;void _total;void _next;void _stale;
  assert(isAssistantContextReport(report));assert(!isAssistantContextReport({...report,version:2}));assert(!isAssistantContextReport({...report,text:'must-not-persist'}));assert(!isAssistantContextReport({...report,budget:{windowTokens:16000}}));
  assert(!isAssistantContextReport({...report,items:[{...report.items[0],ranges:[{start:100000,length:1}]}]}));
});

test('unknown historical context reports are retained and shown as unsupported',async t=>{
  const h=await fixture(t),[card]=await h.plan([role('检查')]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.state==='completed'),run=s.run!,attempt=run.tasks[card!.id]!.attempt,key=`context:${run.id}:${attempt}`;
  await h.patch([{op:'set',domain:'document',namespace:'aiCollaboration',key,value:{version:99,opaque:'PRESERVE'}}]);assert.match((await h.view(card!.id)).error!,/未知/u);assert.deepEqual(h.kernel.store.snapshot().document.namespaces.aiCollaboration![key],{version:99,opaque:'PRESERVE'});assert.equal(h.calls.length,1);
});

test('context contract merge takes stricter full coverage and input/output minima without guessing business rules',()=>{
  const merged=mergeContextPolicies([{id:'a',policy:{version:1,sources:{reference:{coverage:'excerpt',maxCharacters:1000,minSources:1}},output:{minimumTokens:1000}}},{id:'b',policy:{version:1,sources:{reference:{coverage:'full',minSources:2}},output:{preferredTokens:3000}}}]);
  assert.equal(merged.sources!.reference!.coverage,'full');assert.equal(merged.sources!.reference!.minSources,2);assert.equal(merged.output!.minimumTokens,1000);assert.equal(merged.output!.preferredTokens,3000);
  for(const policy of [{version:2},{version:1,sources:{reference:{coverage:'full',maxCharacters:100}}},{version:1,output:{minimumTokens:9000}},{version:1,execute:'script'}])assert.equal(isAssistantContextPolicy(policy),false);
});

test('source measurements describe only the admitted revision and range without reading an omitted tail',async t=>{
  const h=await fixture(t),source=await h.node('节选测量','甲乙😀 ABC 未发送尾部'),selected=await h.skill('measured-range',{version:1,sources:{reference:{coverage:'excerpt',maxCharacters:2}},output:{minimumTokens:512,preferredTokens:1024}},undefined,true);
  const [card]=await h.plan([{...role('范围核对'),inputNodeIds:[source.id],agentOptions:{version:1,mode:'auto',skillIds:[selected.id]}}]);
  const preview=await h.preview(card!.id);assert.equal(preview.status,'ready');assert.equal(h.calls.length,0);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  const message=h.calls[0]!.messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'))!.content;
  const data=JSON.parse(message.split('\n').slice(1).join('\n')) as Array<{source:{id:string;revision:number};text:string;range:{start:number;length:number};measurements:unknown}>;
  assert.equal(data.length,1);assert.equal(data[0]!.source.revision,1);assert.equal(data[0]!.text,'甲乙');assert.deepEqual(data[0]!.range,{start:0,length:2});
  assert.deepEqual(data[0]!.measurements,{version:1,utf16Units:2,unicodeCodePoints:2,nonWhitespaceCodePoints:2,hanCodePoints:2});
  assert(!message.includes('未发送尾部'));assert.equal((await h.view(card!.id)).actual!.budget.inputTokens,preview.budget.inputTokens);
  const stored=JSON.stringify((await h.save()).document);assert(!stored.includes('hanCodePoints'),'measurements remain request metadata, not another document store');
});

test('an unknown requested measurement version is preserved but blocks before model admission',async t=>{
  const h=await fixture(t),bundle=createSkillBundle('future-measurements','未来测量','保留未知声明。'),parsed=parseStandardSkill(bundle.markdown);
  bundle.markdown=serializeStandardSkill({...parsed,name:'未来测量',metadata:{...parsed.metadata,'echo8-source-measurements':'99'}});
  const skill=await h.dispatch<{id:string;revision:number}>('ai.skills.saveBundle@1',{version:1,...bundle}),[card]=await h.plan([{...role('未来版本'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);
  const preview=await h.preview(card!.id);assert.equal(preview.status,'blocked');assert.match(JSON.stringify(preview.issues),/未知来源测量版本/u);assert.equal(h.calls.length,0);
  const exported=await h.dispatch<{markdown:string}>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:skill.revision});assert.equal(parseStandardSkill(exported.markdown).metadata!['echo8-source-measurements'],'99');
});

test('21 to 22 pauses old work without changing candidates, unknown records or original inputs',()=>{
  const before={aiCollaboration:{'run:old':{version:1,state:'running',paused:false,engine:{version:99},inputs:['keep']},'candidate:old':'原文','context:unknown':{version:99,opaque:true}},foreign:{keep:true}};
  const migrated=migrateAssistantContext(before);assert.equal((migrated.aiCollaboration!['run:old'] as {paused:boolean}).paused,true);assert.equal(before.aiCollaboration['run:old'].paused,false);assert.deepEqual(migrated.aiCollaboration!['context:unknown'],before.aiCollaboration['context:unknown']);assert.equal(migrated.aiCollaboration!['candidate:old'],'原文');assert.deepEqual(migrated.foreign,before.foreign);assert.deepEqual(migrateAssistantContext(migrated),migrated);
});

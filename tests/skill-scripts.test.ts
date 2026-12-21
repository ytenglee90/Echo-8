import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { AIAgentContext } from '../src/plugins/ai-assistant/agent-context.ts';
import { readAgentToolCalls } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { executeReadSkillResource,prepareAgentSkills } from '../src/plugins/ai-assistant/agent-skills.ts';
import { runReadOnlyAgent } from '../src/plugins/ai-assistant/agent-utility-tools.ts';
import { runWorkflowTool,workflowTool } from '../src/plugins/ai-assistant/agent-workflow-tools.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createStandardSkillBundle } from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { PROFESSIONAL_LIBRARY_REVISION } from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import { parseStandardSkill,serializeStandardSkill } from '../src/plugins/ai-assistant/skill-package-format.ts';
import { executeSkillScript } from '../src/plugins/ai-assistant/skill-scripts.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationPlan,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AISkillDescriptor,AISkillExport } from '../src/protocols/ai-skills.ts';
import type { AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { estimateAITokens } from '../src/services/ai-token-estimate.ts';
const signal=()=>new AbortController().signal;
const skillId='builtin/chapter-fact-extractor';
const empty=JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]});

test('different same-length drafts provide new evidence while identical computations keep the stall guard',async t=>{
 const h=await host(t);const a=JSON.parse((await h.execute({id:skillId,script:'inspect-text',text:'甲乙'})).content),b=JSON.parse((await h.execute({id:skillId,script:'inspect-text',text:'丙丁'})).content),again=JSON.parse((await h.execute({id:skillId,script:'inspect-text',text:'甲乙'})).content);
 assert.deepEqual(a.result,b.result);assert.notEqual(a.inputSha256,b.inputSha256);assert.equal(a.inputSha256,again.inputSha256);assert.equal(a.version,2);
 let count=0;const live=await host(t,()=>{count++;return count<=4?{text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'draft-'+count,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:['甲乙','丙丁','戊己','庚辛'][count-1]})}]}:{text:'完整终稿',provider:'fixture',model:'fixture',finishReason:'stop'};},true);
 await live.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'r',name:'真实修订',instruction:'检查不同稿件后提交',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await live.dispatch('ai.collaboration.start@1');await live.wait();assert.equal(count,5);
});

test('rejected text projection preserves atomic edits for correction instead of consuming the batch',async t=>{
 const h=await host(t),base={id:skillId,script:'edit-text'};
 const diagnostic=await h.execute({id:skillId,script:'inspect-text',text:'甲乙',outputFormat:'json'});assert.equal(diagnostic.finalText,undefined);assert.equal(JSON.parse(diagnostic.content).result.measurements.hanCodePoints,2);
 const begin=JSON.parse((await h.execute({...base,text:'甲乙',parameters:{minimum:4,maximum:4,edits:[]},batch:{version:1,action:'begin'}})).content),id=begin.batch.id;
 await h.execute({...base,batch:{version:1,action:'append',id,partId:'p1'},parameters:{edits:[{find:'乙',replace:'乙丙'}]}});
 const rejected=await h.execute({...base,batch:{version:1,action:'finish',id},outputPath:[],outputFormat:'text'});assert.equal(rejected.finalText,undefined);assert.equal(JSON.parse(rejected.content).projection.accepted,false);assert.equal(JSON.parse(rejected.content).result.measurements.hanCodePoints,3);
 await h.execute({...base,batch:{version:1,action:'append',id,partId:'p2'},parameters:{edits:[{find:'丙',replace:'丙丁'}]}});
 const counted=await h.execute({...base,batch:{version:1,action:'finish',id},outputFormat:'json'});assert.equal(counted.finalText,undefined);assert.equal(JSON.parse(counted.content).result.measurements.hanCodePoints,4);
 const accepted=await h.execute({...base,batch:{version:1,action:'finish',id},outputPath:[],outputFormat:'text'});assert.equal(accepted.finalText,'甲乙丙丁');assert.equal(JSON.parse(accepted.content).projection.accepted,true);
 await assert.rejects(h.execute({...base,batch:{version:1,action:'finish',id},outputPath:[],outputFormat:'text'}),/分批/u);
 assert.equal(h.calls.length,0);
});

test('v3 text contract corrects direct candidate before publication and survives native save/reopen',async t=>{
 let calls=0;const h=await host(t,r=>{calls++;if(calls===2)assert(r.messages.some(m=>m.content.includes('实测 1')&&m.content.includes('增加 1')));return {text:calls===1?'甲':'甲𠮷，😀',provider:'fixture',model:'fixture',finishReason:'stop'};},true);
 const bundle=createStandardSkillBundle('exact-text-test','精确文字测试','通用文字契约');const parsed=parseStandardSkill(bundle.markdown);bundle.files.push({path:'format.json',text:JSON.stringify({version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:2,maximum:2}]})});bundle.markdown=serializeStandardSkill({...parsed,name:'精确文字测试',metadata:{...parsed.metadata,'echo8-output-contract':'format.json'}});const installed=await h.dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'r',name:'精确契约',instruction:'仅交付文字',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[installed.id]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait();assert.equal(calls,2);const output=Object.values(done.run!.tasks)[0]!.outputs[0]!;assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:99})).text,'甲𠮷，😀');
 const saved=await serializeProject(await h.ask<ProjectSource>('system.project.source'));await h.dispatch('system.document.replace',await parseProject(saved));assert.equal(calls,2);assert.equal(Object.values((await h.state()).run!.tasks)[0]!.status,'published');
});

test('v3 text constraints also hold a manually edited candidate before publication and downstream handoff',async t=>{
 const h=await host(t,()=>({text:'甲乙',provider:'fixture',model:'fixture',finishReason:'stop'}),true),bundle=createStandardSkillBundle('manual-exact-test','人工篇幅验收','通用精确篇幅');const parsed=parseStandardSkill(bundle.markdown);bundle.files.push({path:'format.json',text:JSON.stringify({version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:2,maximum:2}]})});bundle.markdown=serializeStandardSkill({...parsed,name:'人工篇幅验收',metadata:{...parsed.metadata,'echo8-output-contract':'format.json'}});const skill=await h.dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});
 const base={inputNodeIds:[],memorySourceIds:[],agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[skill.id]}};await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'draft',name:'人工检查点',instruction:'交付',outputTitles:['正文'],upstreamRefs:[],autoPublish:false},{...base,ref:'next',name:'下游',instruction:'消费原文',outputTitles:['后续'],upstreamRefs:['draft'],autoPublish:true}]});await h.dispatch('ai.collaboration.start@1');
 let s=await h.state();for(let i=0;i<100&&s.run!.tasks[s.graph.cards[0]!.id]!.status!=='review';i++){await new Promise(r=>setTimeout(r,10));s=await h.state();}const task=s.run!.tasks[s.graph.cards[0]!.id]!,out=task.outputs[0]!,key={runId:s.run!.id,cardId:task.cardId,attempt:task.attempt};assert.equal(task.status,'review');
 await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:'甲乙丙。😀',expectedRevision:out.revision});await assert.rejects(h.dispatch('ai.collaboration.publish@1',key),/实测 3/u);assert.equal((await h.state()).run!.tasks[s.graph.cards[1]!.id]!.status,'waiting');assert.equal(h.calls.length,1);
 const current=(await h.kernel.capabilities.request<Array<{id:string;revision:number;length:number}>>('content.summaries@1')).find(n=>n.id===out.id)!;await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:current.length,insert:'甲𠮷。😀',expectedRevision:current.revision});await h.dispatch('ai.collaboration.publish@1',key);await h.wait();assert.equal(h.calls.length,2);
});

test('batch argument diagnostics distinguish begin identity and later-source mistakes before any execution',async t=>{
 const h=await host(t),base={id:skillId,script:'propose-state'};
 for(const [input,code]of [[{...base,text:empty,parameters:{expectedRevision:0,operationId:'test',changes:[]},batch:{version:1,action:'begin',id:skillId}},'skill-batch-shape'],[{...base,text:empty,parameters:{changes:[]},batch:{version:1,action:'append',id:'batch',partId:'p1'}},'skill-batch-input']] as const){
  await assert.rejects(h.execute(input),(error:unknown)=>error instanceof Error&&'failure'in error&&(error.failure as {code:string;recovery:string}).code===code&&(error.failure as {recovery:string}).recovery==='correct-arguments');
 }
 assert.equal(h.calls.length,0);
});
test('mixed tool envelopes cannot be silently accepted as prose or executed by extraction',()=>{
 const tool={agent_tool:{name:'run_skill_script',arguments:{id:skillId,script:'inspect-text',text:'甲'}}};
 for(const text of ['先读资料。\n'+JSON.stringify(tool),JSON.stringify(tool)+'\n'+JSON.stringify(tool),JSON.stringify({...tool,answer:'伪成果'}),'说明\n```json\n'+JSON.stringify(tool)+'\n```','{"agent_tool":null}','{"canvas_tool":"later"}'])assert.throws(()=>readAgentToolCalls({text,provider:'fixture',model:'fixture'},0),/工具信封/u);
 assert.equal(readAgentToolCalls({text:'正文中的“agent_tool”只是一个术语。',provider:'fixture',model:'fixture'},0),undefined);
 assert.equal(readAgentToolCalls({text:JSON.stringify({result:{agent_tool:'作为资料的字段'}}),provider:'fixture',model:'fixture'},0),undefined);
 assert.equal(readAgentToolCalls({text:JSON.stringify(tool),provider:'fixture',model:'fixture'},0)![0]!.name,'run_skill_script');
});
async function host(t:{after(fn:()=>Promise<void>):void},generate?:(r:AIGenerateRequest)=>AIGenerateResult,nativeCanvas=false){
 const calls:AIGenerateRequest[]=[];
 const model={manifest:defineManifest('script-model','fixture',{providesCapabilities:['ai.generate@1','ai.provider.catalog@1']}),start(c:PluginContext){
 c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:r=>{calls.push(r);return generate?.(r)??{text:'完成',provider:'fixture',model:'fixture',finishReason:'stop'};}});
 c.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture',options:[{id:'fixture',label:'fixture',model:'fixture',platform:'openai-compatible',contextWindowTokens:32768,configured:true,canvasToolCallingSupported:nativeCanvas}]})});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),model,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const context={capabilities:testCapabilities(kernel.capabilities),store:kernel.store,signals:{emit:()=>undefined}} as unknown as PluginContext;
 const dispatch=async<T=unknown>(type:string,payload?:unknown):Promise<T>=>{if(type==='ai.collaboration.plan@1'){const plan=structuredClone(payload) as CollaborationPlan;for(const card of plan.tasks)if(!card.inputNodeIds.length&&card.agentOptions.skillIds.some(id=>['builtin/chapter-fact-extractor','builtin/natural-expression'].includes(id))){const source=await kernel.router.dispatch<{id:string}>('node.create',{title:'脚本测试当前原件',body:empty},'core.test');card.inputNodeIds=[source.id];}payload=plan;}return kernel.router.dispatch<T>(type,payload,'core.test');},ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
 await dispatch('ai.skills.persistPersonal@1');const installed=(await kernel.capabilities.requestAll<{skills:AISkillDescriptor[]}>('ai.skills.catalog@2')).flatMap(r=>r.skills).find(s=>s.id===skillId)!;if(installed.installed)await dispatch('ai.skills.remove@2',{version:1,id:skillId,expectedRevision:installed.revision});
 const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const wait=async()=>{for(let i=0;i<500;i++){const s=await state();if(s.run?.state==='completed')return s;assert(!Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'),JSON.stringify(s.run));await new Promise(r=>setTimeout(r,10));}assert.fail('timeout');};
 const prepared={prompt:'本次任务',sources:[],operation:'chat',agentOptions:{version:1,mode:'deep',skillIds:[skillId]}} as unknown as AIPreparedContext;
 const request:AIGenerateRequest={messages:[{role:'user',content:'本次任务'}],temperature:0,maxOutputTokens:512};
 await prepareAgentSkills(context,prepared,request,false,signal(),true,true);
 const execute=(input:unknown)=>executeSkillScript(context,prepared,{id:'call-1',name:'run_skill_script',arguments:JSON.stringify(input)},signal());
 return {kernel,context,prepared,request,dispatch,ask,state,wait,calls,execute};
}
test('script tool computes only admitted ranges, labels candidate text and cannot read another node or omitted tail',async t=>{
 const h=await host(t);turnAssembly(h.prepared).skillScriptSources=[{id:'source-1',revision:4,start:80,text:'已读甲乙'}];
 const before=h.kernel.store.snapshot().document;
 const r=JSON.parse((await h.execute({id:skillId,script:'inspect-text',sourceIds:[{id:'source-1',revision:4}]})).content);
 assert.equal(r.result.measurements.hanCodePoints,4);assert.deepEqual(r.sources,[{id:'source-1',revision:4,start:80,length:4}]);assert.equal(r.inputKind,'admitted-source');assert.equal(r.saved,false);
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',sourceIds:[{id:'source-1',revision:3}]}),/已装配/u);
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',sourceIds:[{id:'private',revision:1}]}),/已装配/u);
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',sourceIds:[{id:'source-1',revision:4}],text:'混入正文'}),/其中一种/u);
 await assert.rejects(h.execute({id:'builtin/fiction-longform',script:'inspect-text',text:'扩大技能'}),/已加载/u);
 await assert.rejects(h.execute({id:skillId,script:'terminal',text:'eval()'}),/已加载/u);
 const direct=JSON.parse((await h.execute({id:skillId,script:'inspect-text',text:'明确提交'})).content);assert.equal(direct.inputKind,'submitted-text');assert.equal(direct.sources,undefined);
 const selected=await h.execute({id:skillId,script:'inspect-text',text:'甲乙',outputPath:['measurements']});assert.equal(JSON.parse(selected.finalText!).hanCodePoints,2);
 for(const outputPath of [['missing'],['constructor'],['measurements','__proto__']])await assert.rejects(h.execute({id:skillId,script:'inspect-text',text:'甲',outputPath}),/路径/u);
 assert.deepEqual(h.kernel.store.snapshot().document,before);assert.equal(h.calls.length,0);
});
test('loaded script cannot silently move to a new personal skill revision',async t=>{
 const h=await host(t),descriptor=turnAssembly(h.prepared).skills!.catalog[0]!;
 const bundle=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skillId,expectedRevision:descriptor.revision});
 bundle.files.find(f=>f.path==='scripts/inspect-text.json')!.text=JSON.stringify({version:1,operation:'audit-text',rules:[]});
 await h.dispatch('ai.skills.saveBundle@1',{version:1,id:skillId,expectedRevision:descriptor.revision,markdown:bundle.markdown,files:bundle.files});
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',text:'旧修订'}),/修订/u);assert.equal(h.calls.length,0);
});
test('text projection preserves exact CRLF, punctuation and Unicode, blocks length errors and refuses undeclared formats',async t=>{
 const h=await host(t),body='甲😀\r\n“乙<丙>”。';
 const result=await h.execute({id:skillId,script:'inspect-text',text:body,parameters:{minimum:3,maximum:3},outputPath:[],outputFormat:'text'});assert.equal(result.finalText,body);assert(JSON.parse(result.content).projection.accepted);assert(!result.content.includes(body),'receipt does not duplicate the original text');
 const blocked=await h.execute({id:skillId,script:'inspect-text',text:'甲',parameters:{minimum:3,maximum:3},outputPath:[],outputFormat:'text'});assert.equal(blocked.finalText,undefined);assert.equal(JSON.parse(blocked.content).projection.accepted,false);assert.equal(JSON.parse(blocked.content).result.errorCount,1);
 await assert.rejects(h.execute({id:skillId,script:'validate-state',text:empty,outputPath:[],outputFormat:'text'}),/未声明/u);
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',text:'甲',outputPath:['candidate'],outputFormat:'text'}),/路径/u);
 await assert.rejects(h.execute({id:skillId,script:'inspect-text',text:'甲',outputFormat:'text'}),/参数/u);
});
test('locked-line text projection uses the new revision verbatim and refuses a lost lock',async t=>{
 const h=await host(t);turnAssembly(h.prepared).skillScriptSources=[{id:'old',revision:1,start:0,text:'保留这句。旧。'},{id:'new',revision:2,start:0,text:'保留这句。新。'}];
 const params={id:skillId,script:'compare-revisions',sourceIds:[{id:'old',revision:1},{id:'new',revision:2}],parameters:{locked:['保留这句。']},outputPath:[],outputFormat:'text'};
 assert.equal((await h.execute(params)).finalText,'保留这句。新。');turnAssembly(h.prepared).skillScriptSources![1]!.text='换掉了。';const blocked=await h.execute(params);assert.equal(blocked.finalText,undefined);assert.equal(JSON.parse(blocked.content).result.errorCount,1);
});
test('a card retries an unsuccessful text check and publishes exactly the final checked text once',async t=>{
 let rounds=0;const h=await host(t,()=>{const text=++rounds===1?'甲':'甲乙丙';return {text:'本段模型附带说明不应成为成果',provider:'fixture',model:'fixture',toolCalls:[{id:'text-check-'+rounds,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text,parameters:{minimum:3,maximum:3},outputPath:[],outputFormat:'text'})}]};},true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'text',name:'文字交付',instruction:'交付文字',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),out=done.run!.tasks[done.graph.cards[0]!.id]!.outputs[0]!;assert.equal(rounds,2);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'甲乙丙');
});
test('ordinary chat pays no script schema overhead until a relevant skill is loaded, then gains one native definition',async t=>{
 const h=await host(t),prepared={...h.prepared,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[]}};
 const request=await prepareAgentSkills(h.context,prepared,h.request,true,signal());assert(!request.tools?.some(t=>t.function.name==='run_skill_script'));
 // The ordinary generation-request route admits the bounded skill utility family; each call still requires an actually loaded descriptor.
 turnAssembly(prepared).agentToolNames=['load_skill','read_skill_resource','run_skill_script'];
 let rounds=0;const done=await runReadOnlyAgent(h.context,prepared,request,undefined,async r=>{
  rounds++;if(rounds===1)return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'load-lazy',name:'load_skill',arguments:JSON.stringify({id:skillId})}]};
  assert.equal(r.tools?.filter(t=>t.function.name==='run_skill_script').length,1);assert(r.messages.some(m=>m.content.includes('scriptTool')));
  return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'lazy-script',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:'甲乙',outputPath:['measurements']})}]};
 },async()=>assert.fail('no memory permission'),signal());assert.equal(rounds,2);assert.equal(JSON.parse(done.result.text).hanCodePoints,2);
});
test('a supported canvas model uses real native skill calls and causally paired tool receipts',async t=>{
 let rounds=0;const h=await host(t,r=>{
  rounds++;assert.equal(r.agentToolTransport,undefined);assert(r.tools?.some(t=>t.function.name==='run_skill_script'));assert(!r.tools?.some(t=>t.function.name==='search_memory'),'native script support does not grant memory permission');
  if(rounds===1)return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'native-script-1',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:'甲乙'})}]};
  const receipt=r.messages.find(m=>m.role==='tool'&&m.toolCallId==='native-script-1');assert(receipt);assert.equal(JSON.parse(receipt.content).result.measurements.hanCodePoints,2);
  return {text:'实际原生工具成果',provider:'fixture',model:'fixture',finishReason:'stop'};
 },true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'a',name:'工具计算',instruction:'检查文字后交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});
 await h.dispatch('ai.collaboration.start@1');const done=await h.wait();assert.equal(rounds,2);assert.equal(done.run!.tasks[done.graph.cards[0]!.id]!.status,'published');
});
test('a script can submit its exact computed JSON through the existing executor without model transcription or lost idempotency fields',async t=>{
 let rounds=0;const h=await host(t,()=>{rounds++;return {text:'不应成为成果的模型说明',provider:'fixture',model:'fixture',toolCalls:[{id:'exact-final',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'propose-state',text:empty,parameters:{expectedRevision:0,operationId:'exact-1',changes:[{id:'fact-1',kind:'fact',expectedRevision:0,fields:{summary:'只保留真实候选',basis:'原文事实',sources:['chapter@1']}}]},outputPath:['candidate']})}]};},true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'a',name:'状态保存',instruction:'交付状态',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});
 await h.dispatch('ai.collaboration.start@1');const done=await h.wait();assert.equal(rounds,1);const out=done.run!.tasks[done.graph.cards[0]!.id]!.outputs[0]!;
 const value=JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.equal(value.revision,1);assert.equal(value.operations[0].id,'exact-1');assert.match(value.operations[0].sha256,/^[a-f0-9]{64}$/u);assert.equal(value.records[0].fields.summary,'只保留真实候选');
 await h.dispatch('system.document.replace',await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source'))));assert.equal(rounds,1);
 assert.deepEqual(JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text),value);
});
for(const native of [false,true])test('scoped workflow stages support actual skill computation before their final submission ('+(native?'native':'JSON')+')',async t=>{
 const h=await host(t);let calls=0;
 const result=await runWorkflowTool(h.context,h.prepared,h.request,async r=>{
  calls++;if(calls===1)return native?{text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'script-1',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:'甲乙'})}]}:{text:JSON.stringify({agent_tool:{name:'run_skill_script',arguments:{id:skillId,script:'inspect-text',text:'甲乙'}}}),provider:'fixture',model:'fixture'};
  assert(r.messages.some(m=>m.role===(native?'tool':'user')&&m.content.includes('hanCodePoints')));
  return native?{text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'submit-1',name:'submit_stage',arguments:JSON.stringify({value:2})}]}:{text:JSON.stringify({agent_tool:{name:'submit_stage',arguments:{value:2}}}),provider:'fixture',model:'fixture'};
 },signal(),{skills:true,native,managedGeneration:true,reportStatus:false,tool:workflowTool('submit_stage','测试提交',{type:'object'}),legacy:()=>assert.fail('unexpected legacy'),execute:v=>v});
 assert.deepEqual(result.value,{value:2});assert.equal(calls,2);
});
test('one mixed-envelope correction reaches the real tool once and does not publish the preparation text',async t=>{
 const h=await host(t);let calls=0,submissions=0;
 const script={agent_tool:{name:'run_skill_script',arguments:{id:skillId,script:'inspect-text',text:'甲乙'}}};
 const result=await runWorkflowTool(h.context,h.prepared,h.request,async r=>{
  calls++;if(calls===1)return {text:'我将先检查。\n'+JSON.stringify(script),provider:'fixture',model:'fixture'};
  if(calls===2){assert(r.messages.some(m=>m.content.includes('没有执行任何调用')));return {text:JSON.stringify(script),provider:'fixture',model:'fixture'};}
  assert(r.messages.some(m=>m.content.includes('hanCodePoints')));return {text:JSON.stringify({agent_tool:{name:'submit_stage',arguments:{value:'实际成果'}}}),provider:'fixture',model:'fixture'};
 },signal(),{skills:true,native:false,managedGeneration:true,reportStatus:false,tool:workflowTool('submit_stage','提交',{type:'object'}),legacy:()=>assert.fail('mixed transport must not be a final artifact'),execute:v=>{submissions++;return v;}});
 assert.equal(calls,3);assert.equal(submissions,1);assert.deepEqual(result.value,{value:'实际成果'});
});
test('native canvas state handoff survives manual replacement and save/reopen without duplicating the unaffected upstream task',async t=>{
 let stateId='',upstreamRuns=0,consumerRuns=0;
 const h=await host(t,r=>{
  const own=r.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;
  const tool=r.messages.map(m=>{try{return JSON.parse(m.content);}catch{const at=m.content.indexOf('{"version":2,"inputSha256":');try{return JSON.parse(m.content.slice(at));}catch{return {};}}}).find(m=>m.script);
  const call=(script:string,parameters?:unknown):AIGenerateResult=>({text:JSON.stringify({agent_tool:{name:'run_skill_script',arguments:{id:skillId,script,sourceIds:[{id:stateId,revision:1}],parameters}}}),provider:'fixture',model:'fixture',finishReason:'stop'});
  if(own.includes('EXTRACT')){if(!tool){upstreamRuns++;return call('propose-state',{expectedRevision:0,operationId:'chapter-1',changes:[{id:'thread-1',kind:'thread',expectedRevision:0,fields:{summary:'门后是谁',status:'提出',sources:['chapter@1']}}]});}assert.equal(tool.saved,false);return {text:JSON.stringify(tool.result.candidate),provider:'fixture',model:'fixture',finishReason:'stop'};}
  consumerRuns++;assert(JSON.stringify(r.messages).includes('门后是谁'));return {text:JSON.stringify(r.messages).includes('人工改稿保留')?'已保留人工改稿保留':'已采用提出状态',provider:'fixture',model:'fixture',finishReason:'stop'};
 });
 stateId=(await h.dispatch<{id:string}>('node.create',{title:'当前状态',body:empty})).id;
 const base={inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 const tasks:CollaborationPlan['tasks']=[{...base,ref:'extract',name:'状态提取',instruction:'EXTRACT',upstreamRefs:[],inputNodeIds:[stateId],outputTitles:['新状态']},{...base,ref:'next',name:'消费状态',instruction:'READ_STATE',upstreamRefs:['extract'],outputTitles:['续写交接']}];
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});await h.dispatch('ai.collaboration.start@1');const first=await h.wait();assert.equal(upstreamRuns,1);assert.equal(consumerRuns,1);
 const card=first.graph.cards.find(c=>c.name==='消费状态')!,source=first.graph.cards.find(c=>c.name==='状态提取')!,out=first.run!.tasks[source.id]!.outputs[0]!;
 const text=(await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text;assert.equal(JSON.parse(text).revision,1);
 await h.dispatch('ai.workflow.takeover@1',{runId:first.run!.id,cardId:source.id,mode:'edit',targetId:out.id});
 const next=JSON.parse(text);next.records[0].fields.summary+='，人工改稿保留';
 await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:JSON.stringify(next),expectedRevision:out.revision});
 const bytes=await serializeProject(await h.ask<ProjectSource>('system.project.source')),requests=h.calls.length;
 await h.dispatch('system.document.replace',await parseProject(bytes));assert.equal(h.calls.length,requests);
 const revision=await h.ask<{identity:{epoch:number}}>('system.document.revision');await h.dispatch('ai.collaboration.recover@2',{epoch:revision.identity.epoch});
 // Publish the current adopted state as the manual upstream result, then resume its consumer.
 await h.dispatch('ai.workflow.continue@1',{runId:first.run!.id,cardId:source.id,adopt:true});const done=await h.wait();
 assert.equal(upstreamRuns,1);assert.equal(consumerRuns,2);assert.equal(h.calls.length-requests,1);
 const final=done.run!.tasks[card.id]!.outputs[0]!;assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:final.id,start:0,length:100})).text,'已保留人工改稿保留');
});
test('projecting a complete JSON loop envelope still passes through the existing verdict parser and publication owner',async t=>{
 const envelope=JSON.stringify({outputs:[{body:'已核对当前稿，要求满足。'}],loopVerdict:{version:1,passed:true,feedback:''}});let calls=0;
 const h=await host(t,r=>{calls++;if(r.messages.some(m=>m.content.startsWith('任务要求：\nWRITE_CHECKED')))return {text:'当前成果',provider:'fixture',model:'fixture',finishReason:'stop'};
  return {text:'不应进入成果的前言',provider:'fixture',model:'fixture',toolCalls:[{id:'report-projection',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:envelope,outputPath:[],outputFormat:'text'})}]};
 },true);
 const base={inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'write',name:'产出',instruction:'WRITE_CHECKED',upstreamRefs:[],outputTitles:['成果']},{...base,ref:'review',name:'复核',instruction:'投影完整验收信封',upstreamRefs:['write'],outputTitles:['报告'],loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:2}}]});
 await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),review=done.graph.cards.find(c=>c.name==='复核')!,out=done.run!.tasks[review.id]!.outputs[0]!;
 assert.equal(calls,2);assert.equal(done.run!.loops![review.id]!.history[0]!.verdict.passed,true);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'已核对当前稿，要求满足。');
});

test('optional skill resource fragments fit their receipt budget and expose an exact continuation without treating the tail as read',async t=>{
 const h=await host(t),call=(start=0)=>({id:'bounded-read',name:'read_skill_resource',arguments:JSON.stringify({id:skillId,path:'references/quality-method.md',start,length:4096})});
 await assert.rejects(executeReadSkillResource(h.context,h.prepared,call(),signal(),{tokens:0}),/预算不足/u);
 const first=await executeReadSkillResource(h.context,h.prepared,call(),signal(),{tokens:450}),a=JSON.parse(first.content);assert.equal(a.budgetLimited,true);assert(a.text.length>0);assert.equal(a.nextStart,a.text.length);assert(estimateAITokens(first.content)<=450);assert(a.nextStart<a.totalCharacters);
 const second=await executeReadSkillResource(h.context,h.prepared,call(a.nextStart),signal(),{tokens:450}),b=JSON.parse(second.content);assert.equal(b.start,a.nextStart);assert.equal(b.unchanged,undefined);
 const full=JSON.parse((await executeReadSkillResource(h.context,h.prepared,call(),signal())).content);assert.equal(full.text.slice(0,a.text.length+b.text.length),a.text+b.text);assert.equal(full.unchanged,undefined);assert.equal(full.budgetLimited,undefined);
});

test('one native batch budgets each optional resource against earlier receipts and can still finish its answer',async t=>{
 const h=await host(t),base=await prepareAgentSkills(h.context,h.prepared,{...h.request,maxOutputTokens:1024},true,signal(),true,true),probe=new AIAgentContext(base,undefined,true),window=probe.inputTokens()+1024+512+1500;
 h.prepared.contextBudget={...h.prepared.contextBudget,modelContextWindowTokens:window} as NonNullable<AIPreparedContext['contextBudget']>;let calls=0;
 const done=await runReadOnlyAgent(h.context,h.prepared,base,undefined,async request=>{
  calls++;if(calls===1)return {text:'补读本轮所需资料。',provider:'fixture',model:'fixture',toolCalls:['references/specialist-handbook.md','references/script-operations.md','references/quality-method.md'].map((path,i)=>({id:'resource-'+i,name:'read_skill_resource',arguments:JSON.stringify({id:skillId,path})}))};
  const receipts=request.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));assert.equal(receipts.length,3);assert(receipts.some(r=>r.budgetLimited===true));assert(receipts.every(r=>typeof r.text==="string"||r.error));assert(estimateAITokens(JSON.stringify(request.messages))+estimateAITokens(JSON.stringify(request.tools??[]))+request.maxOutputTokens+512<=window);
  return {text:'依据已读片段完成，未读范围不作判断。',provider:'fixture',model:'fixture',finishReason:'stop'};
 },async()=>assert.fail('no memory permission'),signal());assert.equal(calls,2);assert.equal(done.result.text,'依据已读片段完成，未读范围不作判断。');
});

test('a truncated native batch cannot publish even a syntactically complete checked projection',async t=>{
 const h=await host(t,()=>({text:'',provider:'fixture',model:'fixture',finishReason:'length',toolCalls:[{id:'cut-projection',name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:'不应发布的前半段',outputPath:[],outputFormat:'text'})}]}),true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'a',name:'截断防护',instruction:'检查后交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');
 let s=await h.state();for(let i=0;i<100&&!Object.values(s.run!.tasks).some(t=>t.status==='failed');i++){await new Promise(r=>setTimeout(r,10));s=await h.state();}const task=Object.values(s.run!.tasks)[0]!;assert.equal(h.calls.length,1);assert.equal(task.status,'failed');assert.match(task.error!,/整批未执行/u);assert.deepEqual(task.outputs,[]);assert(!task.execution?.steps.some(step=>step.kind==='tool'));
});

test('one correctable utility argument error gets its bounded correction after a no-progress receipt',async t=>{
 let calls=0;const h=await host(t,()=>{calls++;const args=calls<=2?{id:skillId,script:'inspect-text',text:'甲'}:calls===3?{id:skillId,script:'inspect-text',text:'甲乙',parameters:{hanRange:[2,3]}}:{id:skillId,script:'inspect-text',text:'甲乙',parameters:{minimum:2,maximum:3},outputPath:[],outputFormat:'text'};return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'correct-'+calls,name:'run_skill_script',arguments:JSON.stringify(args)}]};},true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'a',name:'有界参数修正',instruction:'核对后交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),out=Object.values(done.run!.tasks)[0]!.outputs[0]!;
 assert.equal(calls,4);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'甲乙');
});

test('native result submission drives rejection and rework through the existing loop without publishing model commentary',async t=>{
 let writers=0,reviews=0;const h=await host(t,r=>{if(r.messages.some(m=>m.content.startsWith('任务要求：\nWRITE_NATIVE'))){writers++;return {text:'正文版本'+writers,provider:'fixture',model:'fixture',finishReason:'stop'};}
  reviews++;assert(r.tools?.some(t=>t.function.name==='submit_assistant_result'));return {text:'不应保存的交付前言',provider:'fixture',model:'fixture',toolCalls:[{id:'submit-'+reviews,name:'submit_assistant_result',arguments:JSON.stringify({version:1,outputs:[{body:reviews===1?'必须返工':'本轮合格'}],loopVerdict:{version:1,passed:reviews>1,feedback:reviews===1?'修复指定缺项':''}})}]};
 },true);const base={inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'write',name:'产出',instruction:'WRITE_NATIVE',upstreamRefs:[],outputTitles:['正文']},{...base,ref:'review',name:'审查',instruction:'核对后提交结构',upstreamRefs:['write'],outputTitles:['报告'],loopEnabled:true,loop:{version:2,entryId:'write',criteriaSource:'skills',maxRounds:3}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),card=done.graph.cards.find(c=>c.name==='审查')!,out=done.run!.tasks[card.id]!.outputs[0]!;
 assert.equal(writers,2);assert.equal(reviews,2);assert.deepEqual(done.run!.loops![card.id]!.history.map(r=>r.verdict.passed),[false,true]);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'本轮合格');
});

test('native result submission rejects a misplaced verdict and accepts one bounded argument correction',async t=>{
 let reviews=0;const h=await host(t,r=>{if(r.messages.some(m=>m.content.startsWith('任务要求：\nWRITE_CORRECT')))return {text:'当前稿',provider:'fixture',model:'fixture',finishReason:'stop'};reviews++;if(reviews===2)assert(r.messages.some(m=>m.role==='tool'&&m.content.includes('提交参数无效')));
  const verdict={version:1,passed:true,feedback:''};return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'submit-correct-'+reviews,name:'submit_assistant_result',arguments:JSON.stringify(reviews===1?{version:1,outputs:[{body:'坏结构不能交付',loopVerdict:verdict}]}:{version:1,outputs:[{body:'实际有效报告'}],loopVerdict:verdict})}]};
 },true);const base={inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'w',name:'产出',instruction:'WRITE_CORRECT',upstreamRefs:[],outputTitles:['正文']},{...base,ref:'r',name:'复核',instruction:'提交',upstreamRefs:['w'],outputTitles:['报告'],loopEnabled:true,loop:{version:2,entryId:'w',criteriaSource:'skills',maxRounds:2}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),card=done.graph.cards.find(c=>c.name==='复核')!,out=done.run!.tasks[card.id]!.outputs[0]!;assert.equal(reviews,2);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'实际有效报告');
});

test('native multi-result submission cannot bypass the skill contract or partially save its valid first result',async t=>{
 const h=await host(t,()=>({text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'submit-contract',name:'submit_assistant_result',arguments:JSON.stringify({version:1,outputs:[{body:'{"accepted":true}'},{body:'{"accepted":"错误类型"}'}]})}]}),true),bundle=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skillId,expectedRevision:PROFESSIONAL_LIBRARY_REVISION});
 bundle.files.find(f=>f.path==='references/format.json')!.text=JSON.stringify({version:1,kind:'json',schema:{type:'object',required:['accepted'],properties:{accepted:{type:'boolean'}},additionalProperties:false}});await h.dispatch('ai.skills.saveBundle@1',{version:1,id:skillId,expectedRevision:PROFESSIONAL_LIBRARY_REVISION,markdown:bundle.markdown,files:bundle.files});
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'m',name:'两份成果',instruction:'提交两份JSON',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['第一份','第二份'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');let s=await h.state();for(let i=0;i<100&&!Object.values(s.run!.tasks).some(t=>t.status==='failed');i++){await new Promise(r=>setTimeout(r,10));s=await h.state();}const task=Object.values(s.run!.tasks)[0]!;assert.equal(task.status,'failed');assert.match(task.error!,/boolean/u);assert.deepEqual(task.outputs,[]);assert.equal(h.calls.length,2);
});

test('a malformed legacy result receives one format-only resubmission inside the current native stage',async t=>{
 let reviews=0;const h=await host(t,r=>{if(r.messages.some(m=>m.content.startsWith('任务要求：\nWRITE_LEGACY_RETRY')))return {text:'当前稿',provider:'fixture',model:'fixture',finishReason:'stop'};reviews++;
  if(reviews===1)return {text:'不应发布的前言\n'+JSON.stringify({outputs:[{body:'报告'}],loopVerdict:{version:1,passed:true,feedback:''}}),provider:'fixture',model:'fixture',finishReason:'stop'};
  assert(r.messages.some(m=>m.content.includes('这份成果结构未被接受，没有保存或放行')));return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'legacy-native-submit',name:'submit_assistant_result',arguments:JSON.stringify({version:1,outputs:[{body:'格式修正后的实际报告'}],loopVerdict:{version:1,passed:true,feedback:''}})}]};
 },true);const base={inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'w',name:'产出',instruction:'WRITE_LEGACY_RETRY',upstreamRefs:[],outputTitles:['正文']},{...base,ref:'r',name:'复核',instruction:'验收',upstreamRefs:['w'],outputTitles:['报告'],loopEnabled:true,loop:{version:2,entryId:'w',criteriaSource:'skills',maxRounds:2}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),card=done.graph.cards.find(c=>c.name==='复核')!,out=done.run!.tasks[card.id]!.outputs[0]!;assert.equal(reviews,2);assert.equal(done.run!.loops![card.id]!.history.length,1);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'格式修正后的实际报告');
});

test('two unsaved drafts can be compared and projected without falsely claiming admitted source revisions',async t=>{
 const h=await host(t),draft='锁定原句。\r\n新稿😀';const result=await h.execute({id:skillId,script:'compare-revisions',texts:['锁定原句。\r\n旧稿',draft],parameters:{locked:['锁定原句。']},outputPath:[],outputFormat:'text'}),receipt=JSON.parse(result.content);assert.equal(result.finalText,draft);assert.equal(receipt.inputKind,'submitted-texts');assert.equal(receipt.inputCount,2);assert.equal(receipt.sources,undefined);assert.equal(receipt.saved,false);
 const lost=await h.execute({id:skillId,script:'compare-revisions',texts:['锁定原句。','丢了锁定句'],parameters:{locked:['锁定原句。']},outputPath:[],outputFormat:'text'});assert.equal(lost.finalText,undefined);assert.equal(JSON.parse(lost.content).projection.accepted,false);
 const before=h.kernel.store.snapshot().document;for(const args of [{texts:[]},{texts:['甲'],text:'乙'},{texts:['甲'],sourceIds:[{id:'private',revision:1}]},{texts:['甲',2]},{texts:Array(9).fill('甲')},{texts:['甲'.repeat(12001),'乙'.repeat(12000)]}])await assert.rejects(h.execute({id:skillId,script:'compare-revisions',...args}),/参数无效/u);assert.deepEqual(h.kernel.store.snapshot().document,before);
});

test('manual edits to a failed loop draft and its author reference recompile affected tasks after save and reopen',async t=>{
 let writers=0,reviews=0;const h=await host(t,r=>{if(r.messages.some(m=>m.content.startsWith('任务要求：\nWRITE_FAILED_EDIT'))){writers++;if(writers===2)throw new Error('模拟失败，保留上一轮稿');if(writers===3){const wire=JSON.stringify(r.messages);assert(wire.includes('人工稿保留句'));assert(wire.includes('新增作者要求'));}return {text:writers===3?'人工稿保留句，按新增作者要求完成。':'原来的第一稿',provider:'fixture',model:'fixture',finishReason:'stop'};}reviews++;return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'failed-edit-review-'+reviews,name:'submit_assistant_result',arguments:JSON.stringify({version:1,outputs:[{body:reviews===1?'需修复':'完成'}],loopVerdict:{version:1,passed:reviews>1,feedback:reviews===1?'局部修订':''}})}]};},true);
 const source=(await h.dispatch<{id:string}>('node.create',{title:'作者要求',body:'原要求'})).id,base={inputNodeIds:[source],memorySourceIds:[],autoPublish:true,agentOptions:{version:1 as const,mode:'deep' as const,skillIds:[skillId]}};
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{...base,ref:'w',name:'产出',instruction:'WRITE_FAILED_EDIT',upstreamRefs:[],outputTitles:['正文']},{...base,ref:'r',name:'复核',instruction:'验收',upstreamRefs:['w'],outputTitles:['报告'],loopEnabled:true,loop:{version:2,entryId:'w',criteriaSource:'skills',maxRounds:3}}]});await h.dispatch('ai.collaboration.start@1');let s=await h.state();for(let i=0;i<200&&!Object.values(s.run!.tasks).some(t=>t.status==='failed');i++){await new Promise(r=>setTimeout(r,10));s=await h.state();}const writer=s.graph.cards.find(c=>c.name==='产出')!,failed=s.run!.tasks[writer.id]!,draft=failed.previousOutputs!.sources[0]!;assert.equal(failed.status,'failed');
 await h.dispatch('ai.workflow.takeover@1',{runId:s.run!.id,cardId:writer.id,mode:'discuss'});await h.dispatch('content.applyDelta',{nodeId:draft.id,start:0,deleteCount:draft.length,insert:'人工稿保留句',expectedRevision:draft.revision});await h.dispatch('content.applyDelta',{nodeId:source,start:0,deleteCount:3,insert:'新增作者要求',expectedRevision:1});
 const bytes=await serializeProject(await h.ask<ProjectSource>('system.project.source')),count=h.calls.length;await h.dispatch('system.document.replace',await parseProject(bytes));const revision=await h.ask<{identity:{epoch:number}}>('system.document.revision');await h.dispatch('ai.collaboration.recover@2',{epoch:revision.identity.epoch});assert.equal(h.calls.length,count);const view=await h.ask<{action:string}>('ai.workflow.workbench@1',{cardId:writer.id});assert.equal(view.action,'rerun');await h.dispatch('ai.workflow.continue@1',{runId:s.run!.id,cardId:writer.id});const done=await h.wait();assert.equal(done.run!.paused,false);assert.equal(writers,3);assert.equal(reviews,2);assert.equal(h.calls.length-count,2);
});

test('staged parameters compute one atomic candidate, preserve untouched records and deduplicate append retries',async t=>{
 const original={version:1,schemaId:'story-state-v1',revision:3,records:[{id:'unchanged',kind:'fact',revision:2,fields:{summary:'上一批已确认记录',basis:'原文事实',sources:['old@1']}}]},h=await host(t),before=h.kernel.store.snapshot().document,begin=JSON.parse((await h.execute({id:skillId,script:'propose-state',text:JSON.stringify(original),parameters:{expectedRevision:3,operationId:'batch-atomic',changes:[]},batch:{version:1,action:'begin'}})).content),batchId=begin.batch.id;
 const append=(partId:string,changes:unknown[],action='append')=>h.execute({id:skillId,script:'propose-state',parameters:{changes},batch:{version:1,action,id:batchId,partId}}),change=(id:string,summary=id)=>({id,kind:'fact',expectedRevision:0,fields:{summary,basis:'原文事实',sources:['node:approved@1:0-10']}});
 const first=await append('p1',[change('a')]),again=await append('p1',[change('a')]);assert.equal(JSON.parse(first.content).batch.items,1);assert.equal(JSON.parse(again.content).unchanged,true);await assert.rejects(append('p1',[change('a','不同内容')]),/冲突/u);await append('p2',[change('b')]);assert.deepEqual(h.kernel.store.snapshot().document,before);
 const result=await h.execute({id:skillId,script:'propose-state',batch:{version:1,action:'finish',id:batchId},outputPath:['candidate']}),candidate=JSON.parse(result.finalText!);assert.equal(candidate.revision,4);assert.equal(candidate.operations.length,1);assert.deepEqual(candidate.records.map((r:{id:string})=>r.id),['unchanged','a','b']);assert.deepEqual(candidate.records[0],original.records[0]);assert.equal(JSON.parse(result.content).result.projected,true);assert(result.content.length<1000);assert.deepEqual(h.kernel.store.snapshot().document,before);
 await assert.rejects(h.execute({id:skillId,script:'propose-state',batch:{version:1,action:'finish',id:batchId},outputPath:['candidate']}),/不属于/u);
});

test('a bad last staged record cannot create a partial candidate and explicit replacement repairs only that part',async t=>{
 const h=await host(t),start=JSON.parse((await h.execute({id:skillId,script:'propose-state',text:empty,parameters:{expectedRevision:0,operationId:'batch-repair',changes:[]},batch:{version:1,action:'begin'}})).content),id=start.batch.id,call=(action:string,partId?:string,parameters?:unknown)=>h.execute({id:skillId,script:'propose-state',batch:{version:1,action,id,...partId?{partId}:{}},...parameters?{parameters}:{},...action==='finish'?{outputPath:['candidate']}:{}}),record={id:'a',kind:'fact',expectedRevision:0,fields:{summary:'真实记录',basis:'原文事实',sources:['ref@1']}};
 await call('append','p1',{changes:[record]});const p2=JSON.parse((await call('append','p2',{changes:[{...record,id:'b',fields:{...record.fields,basis:'错误枚举'}}]})).content);const before=h.kernel.store.snapshot().document;await assert.rejects(call('finish'),/枚举.*b.basis/u);assert.deepEqual(h.kernel.store.snapshot().document,before);const replaced=JSON.parse((await call('replace','p2',{changes:[{...record,id:'b'}]})).content);assert.equal(replaced.batch.items,p2.batch.items);assert.equal(replaced.batch.revision,p2.batch.revision+1);const duplicate=JSON.parse((await call('replace','p2',{changes:[{...record,id:'b'}]})).content);assert.equal(duplicate.unchanged,true);assert.equal(duplicate.batch.revision,replaced.batch.revision);const done=await call('finish');assert.equal(JSON.parse(done.finalText!).records.length,2);assert.equal(JSON.parse(done.finalText!).revision,1);
});

test('batch identifiers are attempt-local, version-pinned, cancel-aware and cannot widen admitted sources',async t=>{
 const h=await host(t);turnAssembly(h.prepared).skillScriptSources=[{id:'source-1',revision:1,start:0,text:empty}];const base={id:skillId,script:'propose-state'},begin=await h.execute({...base,sourceIds:[{id:'source-1',revision:1}],parameters:{expectedRevision:0,operationId:'batch-scope',changes:[]},batch:{version:1,action:'begin'}}),id=JSON.parse(begin.content).batch.id,next={...base,batch:{version:1,action:'append',id,partId:'p1'},parameters:{changes:[{id:'a',kind:'fact',expectedRevision:0,fields:{summary:'记录',basis:'原文事实',sources:['ref@1']}}]}};
 const other=await host(t);await assert.rejects(other.execute(next),/不属于/u);await assert.rejects(h.execute({...next,sourceIds:[{id:'private',revision:1}]}),/参数无效/u);const cancelled=new AbortController();cancelled.abort();await assert.rejects(executeSkillScript(h.context,h.prepared,{id:'cancelled',name:'run_skill_script',arguments:JSON.stringify(next)},cancelled.signal));
 turnAssembly(h.prepared).skillScriptSources![0]!.revision=2;await assert.rejects(h.execute(next),/修订已变化/u);turnAssembly(h.prepared).skillScriptSources![0]!.revision=1;await h.execute(next);
 const loaded=turnAssembly(h.prepared).skills!.catalog[0]!,bundle=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skillId,expectedRevision:loaded.revision});bundle.files.find(f=>f.path==='scripts/propose-state.json')!.text+='\n';await h.dispatch('ai.skills.saveBundle@1',{version:1,id:skillId,expectedRevision:loaded.revision,markdown:bundle.markdown,files:bundle.files});await assert.rejects(h.execute({...base,batch:{version:1,action:'finish',id},outputPath:['candidate']}),/修订|资料/u);
});

test('staging rejects unknown versions, mixed inputs, oversized fragments, undeclared scripts and array overflow',async t=>{
 const h=await host(t),base={id:skillId,script:'propose-state'},parameters={expectedRevision:0,operationId:'limits',changes:[]};await assert.rejects(h.execute({...base,text:empty,parameters,batch:{version:2,action:'begin'}}),/参数无效/u);await assert.rejects(h.execute({...base,text:empty,parameters,batch:{version:1,action:'begin'},outputPath:['candidate']}),/不能提交/u);await assert.rejects(h.execute({...base,script:'inspect-text',text:'甲',parameters,batch:{version:1,action:'begin'}}),/未声明/u);
 const id=JSON.parse((await h.execute({...base,text:empty,parameters,batch:{version:1,action:'begin'}})).content).batch.id,append=(changes:unknown[],partId='p1')=>h.execute({...base,batch:{version:1,action:'append',id,partId},parameters:{changes}});await assert.rejects(append([{text:'甲'.repeat(8200)}]),/8192/u);await assert.rejects(append(Array(33).fill({x:1})),/条数/u);await assert.rejects(h.execute({...base,batch:{version:1,action:'finish',id}}),/省略全部/u);await h.execute({...base,batch:{version:1,action:'discard',id}});await assert.rejects(append([{x:1}]),/不属于/u);
});

test('native batched script calls save only the final candidate once and reopen does not repeat any staged operation',async t=>{
 let calls=0,batchId='';const h=await host(t,r=>{calls++;const messages=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content)),receipt=messages.find(m=>m.batch?.id);if(receipt)batchId=receipt.batch.id;const change=(id:string)=>({id,kind:'fact',expectedRevision:0,fields:{summary:'实际记录 '+id,basis:'原文事实',sources:['ref@1']}}),args=calls===1?{text:empty,parameters:{expectedRevision:0,operationId:'native-batch',changes:[]},batch:{version:1,action:'begin'}}:calls<=3?{batch:{version:1,action:'append',id:batchId,partId:'p'+calls},parameters:{changes:[change('f'+calls)]}}:{batch:{version:1,action:'finish',id:batchId},outputPath:['candidate']};return {text:'不应保存的临时说明',provider:'fixture',model:'fixture',toolCalls:[{id:'batch-'+calls,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'propose-state',...args})}]};},true);
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'b',name:'分批计算',instruction:'分片准备，最终提交',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),out=Object.values(done.run!.tasks)[0]!.outputs[0]!;assert.equal(calls,4);const candidate=JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.equal(candidate.revision,1);assert.equal(candidate.records.length,2);assert.equal(candidate.operations.length,1);
 const saved=await serializeProject(await h.ask<ProjectSource>('system.project.source'));await h.dispatch('system.document.replace',await parseProject(saved));assert.equal(calls,4);assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
});

test('native batch replacement with an unchanged item count makes progress while duplicate content remains idempotent',async t=>{
 let calls=0,id='';const h=await host(t,r=>{calls++;const receipts=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));id=receipts.find(v=>v.batch?.id)?.batch.id??id;
  if(calls===4)assert(receipts.some(v=>String(v.error).includes('枚举')));
  if(calls===7){const batches=receipts.filter(v=>v.batch);assert(batches.some(v=>v.batch.revision===3));assert(batches.some(v=>v.unchanged===true));}
  const record={id:'fact',kind:'fact',expectedRevision:0,fields:{summary:calls<5?'待修正':'已修正',basis:calls===2?'无效枚举':'原文事实',sources:['ref@1']}};
  const args=calls===1?{text:empty,parameters:{expectedRevision:0,operationId:'native-replace',changes:[]},batch:{version:1,action:'begin'}}:calls===3||calls===7?{batch:{version:1,action:'finish',id},outputPath:['candidate']}:{batch:{version:1,action:calls===2?'append':'replace',id,partId:'p1'},parameters:{changes:[record]}};
  return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'replace-'+calls,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'propose-state',...args})}]};
 },true);await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'r',name:'修正后交付',instruction:'完整参数修正后原子交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),out=Object.values(done.run!.tasks)[0]!.outputs[0]!,candidate=JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.equal(calls,7);assert.equal(candidate.records[0].fields.summary,'已修正');assert.equal(candidate.revision,1);assert.equal(candidate.operations.length,1);
});

test('new verified progress renews one bounded parameter correction without disabling the continuous-stall guard',async t=>{
 let calls=0,id='';const h=await host(t,r=>{calls++;id=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content)).find(v=>v.batch?.id)?.batch.id??id;const record={id:'fresh',kind:'fact',expectedRevision:calls<6?1:0,fields:{summary:'修正后完整事实',basis:'原文事实',sources:['ref@1']}};
  const args:Record<string,unknown>={id:skillId,script:'propose-state',...calls===1?{text:empty,parameters:{expectedRevision:0,operationId:'renew-correction',changes:[]},batch:{version:1,action:'begin'}}:calls===4||calls===8?{batch:{version:1,action:'finish',id},outputPath:['candidate']}:{batch:{version:1,action:calls<=3?'append':'replace',id,partId:'p1'},parameters:{changes:[record]}}};if(calls===2||calls===5)delete args.script;
  return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'renew-'+calls,name:'run_skill_script',arguments:JSON.stringify(args)}]};
 },true);await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'r',name:'多阶段纠错',instruction:'完整参数修正后交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait();assert.equal(calls,8);assert.equal(Object.values(done.run!.tasks)[0]!.status,'published');
 let stalledCalls=0;const stalled=await host(t,()=>({text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'stalled-'+ ++stalledCalls,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'inspect-text',text:'same'})}]}),true);await stalled.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'s',name:'重复仍停止',instruction:'测试',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await stalled.dispatch('ai.collaboration.start@1');let s=await stalled.state();for(let i=0;i<100&&!Object.values(s.run!.tasks).some(t=>t.status==='failed');i++){await new Promise(r=>setTimeout(r,10));s=await stalled.state();}assert.equal(stalledCalls,3);assert.match(Object.values(s.run!.tasks)[0]!.error!,/连续两轮/u);assert.deepEqual(Object.values(s.run!.tasks)[0]!.outputs,[]);
});

test('rechecking a batch after a real replacement reports the next invalid record instead of replaying the earlier failure guard',async t=>{
 let calls=0,id='';const h=await host(t,r=>{calls++;const receipts=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));id=receipts.find(v=>v.batch?.id)?.batch.id??id;if(calls===4)assert(receipts.some(v=>String(v.error).includes('记录修订冲突：a')));if(calls===6)assert(receipts.some(v=>String(v.error).includes('记录修订冲突：b')));
  const record=(key:string,revision:number)=>({id:key,kind:'fact',expectedRevision:revision,fields:{summary:'实际记录 '+key,basis:'原文事实',sources:['ref@1']}}),args=calls===1?{text:empty,parameters:{expectedRevision:0,operationId:'multi-repair',changes:[]},batch:{version:1,action:'begin'}}:calls===3||calls===5||calls===7?{batch:{version:1,action:'finish',id},outputPath:['candidate']}:{batch:{version:1,action:calls===2?'append':'replace',id,partId:'p1'},parameters:{changes:[record('a',calls===2?1:0),record('b',calls<6?1:0)]}};
  return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'multi-repair-'+calls,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'propose-state',...args})}]};
 },true);await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'r',name:'连续逐项修正',instruction:'逐项修正后交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');const done=await h.wait(),out=Object.values(done.run!.tasks)[0]!.outputs[0]!,candidate=JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.equal(calls,7);assert.equal(candidate.records.length,2);assert.equal(candidate.revision,1);assert.equal(candidate.operations.length,1);
});

test('a truncated append is never staged or saved, and explicit retry after reopen starts with a different batch identity',async t=>{
 let calls=0,oldId='',newId='';const h=await host(t,r=>{calls++;const receipts=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));const id=receipts.find(v=>v.batch?.id)?.batch.id;
  let args:unknown;if(calls===1||calls===3)args={text:empty,parameters:{expectedRevision:0,operationId:'restart-batch',changes:[]},batch:{version:1,action:'begin'}};
  else if(calls===2){oldId=id;args={batch:{version:1,action:'append',id,partId:'p1'},parameters:{changes:[{id:'truncated',kind:'fact',expectedRevision:0,fields:{summary:'TRUNCATED_BATCH_CANARY',basis:'原文事实',sources:['ref@1']}}]}};}
  else if(calls===4){newId=id;assert.notEqual(newId,oldId);args={batch:{version:1,action:'append',id,partId:'p1'},parameters:{changes:[{id:'real',kind:'fact',expectedRevision:0,fields:{summary:'真实恢复记录',basis:'原文事实',sources:['ref@1']}}]}};}
  else args={batch:{version:1,action:'finish',id:newId},outputPath:['candidate']};
  return {text:'',provider:'fixture',model:'fixture',finishReason:calls===2?'length':'tool-calls',toolCalls:[{id:'cut-batch-'+calls,name:'run_skill_script',arguments:JSON.stringify({id:skillId,script:'propose-state',...args as object})}]};
 },true);await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'b',name:'中断后恢复',instruction:'分批交付',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['状态'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:[skillId]}}]});await h.dispatch('ai.collaboration.start@1');let s=await h.state();for(let i=0;i<100&&!Object.values(s.run!.tasks).some(t=>t.status==='failed');i++){await new Promise(r=>setTimeout(r,10));s=await h.state();}const card=s.graph.cards[0]!,task=s.run!.tasks[card.id]!;assert.equal(calls,2);assert.deepEqual(task.outputs,[]);assert.match(task.error!,/整批未执行/u);const source=await h.ask<ProjectSource>('system.project.source');assert(!JSON.stringify(source).includes('TRUNCATED_BATCH_CANARY'));assert(!JSON.stringify(source).includes(oldId));
 await h.dispatch('system.document.replace',await parseProject(await serializeProject(source)));assert.equal(calls,2);const revision=await h.ask<{identity:{epoch:number}}>('system.document.revision');await h.dispatch('ai.collaboration.recover@2',{epoch:revision.identity.epoch});await h.dispatch('ai.collaboration.retry@1',{runId:s.run!.id,cardId:card.id});const done=await h.wait(),out=done.run!.tasks[card.id]!.outputs[0]!,body=(await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text;assert.equal(calls,5);assert(!body.includes('TRUNCATED_BATCH_CANARY'));assert.equal(JSON.parse(body).records.length,1);assert.equal(JSON.parse(body).revision,1);
});

test('malformed declared scripts are diagnosed by zero-request preflight rather than evaluated',async t=>{
 const h=await host(t),base=turnAssembly(h.prepared).skills!.catalog[0]!,bundle=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skillId,expectedRevision:base.revision});
 bundle.files.find(f=>f.path==='scripts/propose-state.json')!.text='{"version":1,"operation":"eval","code":"globalThis.fetch()"}';
 await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,id:skillId,expectedRevision:base.revision,markdown:bundle.markdown,files:bundle.files});
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'a',name:'测试',instruction:'检查',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['结果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[skillId]}}]});
 const card=(await h.state()).graph.cards[0]!;await h.dispatch('ai.context.preview@1',{version:1,cardId:card.id});const view=await h.ask<{preview:{status:string;issues:unknown[]}}>('ai.context.state@1',{cardId:card.id});assert.equal(view.preview.status,'blocked');assert.equal(h.calls.length,0);
});

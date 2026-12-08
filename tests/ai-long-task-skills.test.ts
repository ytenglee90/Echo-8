import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import type { PluginContext } from '../src/core/contracts.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { AIAgentContext, switchAgentToJSON } from '../src/plugins/ai-assistant/agent-context.ts';
import { parseStandardSkill, validateSkillFiles } from '../src/plugins/ai-assistant/skill-package-format.ts';
import { prepareAgentSkills, executeLoadSkill, executeReadSkillResource } from '../src/plugins/ai-assistant/agent-skills.ts';
import { readAISkillCatalog } from '../src/plugins/ai-assistant/skills-runtime.ts';
import { runCanvasAgentLoop, CANVAS_AGENT_TOOLS } from '../src/plugins/ai-assistant/canvas-agent-tools.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import type { AIGenerateRequest, AIGenerateResult, AIPreparedContext } from '../src/protocols/ai.ts';
import type { AISkillDescriptor } from '../src/protocols/ai-skills.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { CanvasControlState } from '../src/protocols/canvas-control.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { classifyAITurn } from '../src/plugins/ai-assistant/turn-route.ts';
import { agentToolFailure } from '../src/plugins/ai-assistant/agent-failures.ts';
import { parsePersonalSkillPackages } from '../src/plugins/ai-assistant/skill-package-persistence.ts';

const result=(text=''):AIGenerateResult=>({text,provider:'fixture',model:'fixture'});
const call=(name:string,args:unknown,id=name)=>({id,name,arguments:JSON.stringify(args)});
const prepared=(prompt='核对原文，不修改'):AIPreparedContext=>({id:'long-task',sessionId:'long-session',prompt,operation:'general',sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60_000,
  agentOptions:{version:1,mode:'deep',skillIds:[]},contextBudget:{modelContextWindowTokens:8000,evidenceCharacterLimit:8000,evidenceTokenLimit:4000}});
const request:AIGenerateRequest={messages:[{role:'system',content:'原有应用规则。'},{role:'user',content:'保留原始目标和限制。'}],tools:CANVAS_AGENT_TOOLS,maxOutputTokens:500,temperature:0};
test('current follow-up requirements retain action tools, contextual operands and explicit read-only constraints',()=>{
  for(const prompt of ['从入口岗连一条实线到复核岗，标签为“待复核”。','把北站铜片编号从Q7K29改为Q7K30，保留其他字符。','在北站正文末尾只追加上一轮查到的凭证编号本身，保留原文和南站。'])assert.equal(classifyAITurn(prompt).operation,'canvas-control');
  const contextual=classifyAITurn('把刚改过编号的那张卡改名为“核对完成”，别改南站。');assert.equal(contextual.operation,'canvas-control');assert.equal(contextual.local,undefined);
  const literal=classifyAITurn('把“刚改过编号的那张卡”改名为“核对完成”。');assert.equal(literal.local?.kind,'rename');
  assert.equal(classifyAITurn('上个连线设想取消。现在只回答已有卡名称，不要修改。').category,'chat');
  assert.equal(classifyAITurn('把这张卡改为文本框。').local?.kind,'presentation');
});

test('Agent output reservation adapts to remaining context and tiny tool exchanges compact before the provider message limit',()=>{
  const initial={...request,maxOutputTokens:8192};const transcript=new AIAgentContext(initial,undefined,true);
  const first=transcript.assemble(new AbortController().signal,5000);assert.ok(first.maxOutputTokens>=1024&&first.maxOutputTokens<8192);
  assert.equal(first.messages.find(item=>item.role==='user')?.content,'保留原始目标和限制。');
  for(let i=0;i<45;i++){
    const c=call('read_canvas',{id:'sample'},'tiny-'+i);transcript.recordTools({...result(),toolCalls:[c]},[c],[{role:'tool',toolCallId:c.id,content:'原文结果'+i}]);
    const current=transcript.assemble(new AbortController().signal,16000);assert.ok(current.messages.length<=64);
    for(const message of current.messages.filter(item=>item.toolCalls))for(const call of message.toolCalls!)assert.equal(current.messages.filter(item=>item.toolCallId===call.id).length,1);
  }
  assert.ok(transcript.compactions>0);assert.equal(transcript.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1'})).progress,true);
});
async function harness(t:{after(fn:()=>Promise<void>):void}) {
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createGroupsPlugin(),createConnectionsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
  await kernel.start();t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
  const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
  const context={capabilities:kernel.capabilities,signals:{emit(){}},diagnostics:{warn(){}},commands:{dispatch},queries:{ask:(type:string,payload:unknown)=>kernel.router.ask(type,payload,'core.test')}} as unknown as PluginContext;
  return {kernel,context,dispatch};
}

for(const native of [true,false])test(`long ${native?'native':'JSON'} exchanges compact complete pairs and recover exact original receipts`,()=>{
  const initial={...request,tools:native?request.tools:undefined,agentToolTransport:native?undefined:'json' as const};
  const context=new AIAgentContext(initial,undefined,true);
  context.executeTaskTool(call('update_task_plan',{steps:[{description:'核对首条原始证据后完成修改',status:'in_progress'}]}));
  for(let i=0;i<12;i++){
    const tool=call('read_canvas',{id:'node-'+i},'read-'+i);const text='编号 '+i+'：'+('查证原文😀。'.repeat(260));
    context.recordTools(native?{...result(),toolCalls:[tool]}:result(JSON.stringify({agent_tool:{name:tool.name,arguments:{id:'node-'+i}}})),[tool],[{role:'tool',toolCallId:tool.id,content:text}]);
    const next=context.assemble(new AbortController().signal,8000);
    assert.ok(context.inputTokens()+next.maxOutputTokens+512<=8000);
    for(const message of next.messages.filter(m=>m.toolCalls?.length))for(const c of message.toolCalls!)assert.equal(next.messages.filter(m=>m.role==='tool'&&m.toolCallId===c.id).length,1);
  }
  assert.ok(context.compactions>0);const next=context.assemble(new AbortController().signal,8000);
  assert.ok(next.messages.some(m=>m.content==='保留原始目标和限制。'));
  assert.match(JSON.stringify(next.messages),/核对首条原始证据后完成修改/u);
  const restored=context.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1',length:8192}));
  assert.equal(JSON.parse(restored.message.content).content,'编号 0：'+('查证原文😀。'.repeat(260)));
  assert.equal(restored.progress,true);assert.equal(context.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1',length:8192})).progress,false);
  assert.match(context.executeTaskTool(call('read_tool_result',{receiptId:'foreign'})).message.content,/不属于本次执行/u);
  const fresh=new AIAgentContext(initial,undefined,true);assert.match(fresh.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1'})).message.content,/不属于本次执行/u);
  const cancelled=new AbortController();cancelled.abort();assert.throws(()=>context.assemble(cancelled.signal),{name:'AbortError'});
  if(native){switchAgentToJSON(next);context.adoptTransport(next);assert.equal(context.assemble(new AbortController().signal).messages.some(m=>m.role==='tool'),false);}
});

test('a long canvas Agent reads more than 32000 characters, recalls an old receipt, then submits one reversible owner plan',async t=>{
  const h=await harness(t);const ids:string[]=[];
  for(let i=0;i<8;i++)ids.push((await h.dispatch<{id:string}>('node.create',{title:'长任务来源'+i,body:'证据'+i+'。'+('巡查记录。'.repeat(1000))})).id);
  const p=prepared('读取所有长任务来源，核对编号后将第一张改名为“查证完成”，正文全部保留。');p.operation='canvas-control';p.contextBudget!.modelContextWindowTokens=10_000;
  let round=0;const snapshots:AIGenerateRequest[]=[];
  const generate=async(next:AIGenerateRequest)=>{
    assert.doesNotMatch(next.messages.at(-1)!.content,/"error"/u);
    snapshots.push(next);let c;
    if(round===0)c=call('update_task_plan',{steps:[{description:'逐个读取八份来源，再核对原始编号',status:'in_progress'},{description:'改名并保留原文',status:'pending'}]});
    else if(round===1)c=call('query_canvas',{mode:'search',query:'长任务来源'});
    else if(round<=9)c=call('read_canvas',{id:ids[round-2],length:8192},'source-'+(round-2));
    else if(round===10)c=call('read_tool_result',{receiptId:'receipt-3',length:8192});
    else c=call('propose_canvas_plan',{plan:{version:1,actions:[{type:'update-node',id:ids[0],title:'查证完成'}]}});
    round++;return {...result(),toolCalls:[c]};
  };
  const done=await runCanvasAgentLoop(h.context,p,request,undefined,generate,async()=>{throw new Error('不读取用户记忆');},new AbortController().signal);
  assert.equal(done.canvasPlan,true);assert.ok(turnAssembly(p).agentRun!.contextCompactions!>0);
  assert.ok(snapshots.some(s=>JSON.stringify(s.messages).includes('agent-tool-checkpoint')));
  await assert.rejects(()=>h.kernel.capabilities.request('canvasControl.agentRead@1',{preparationId:p.id,sessionId:p.sessionId,prompt:p.prompt,id:ids[0]!,length:1}),/16000/u);
  await h.dispatch('canvasControl.offer@1',{preparationId:p.id,sessionId:p.sessionId,prompt:p.prompt,text:done.result.text,complete:true});
  const state=await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test');
  for(const review of state.reviews.filter(r=>r.status==='pending'))await h.dispatch('canvasControl.apply@1',{id:review.id});
  const summaries=await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1');assert.equal(summaries.find(n=>n.id===ids[0])?.title,'查证完成');
  const source=await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');assert.equal((await parseProject(new Blob([await serializeProject(source)]))).document.revision,source.document.revision);
  await h.dispatch('history.undo');assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.id===ids[0])?.title,'长任务来源0');
  await h.dispatch('history.redo');assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.id===ids[0])?.title,'查证完成');
});

const markdown='---\nname: source-audit\ndescription: >-\n  读取需要的附属资料，\n  核对当前原文。\nlicense: MIT\nmetadata:\n  author: test-author\n  version: "1.0"\nallowed-tools: Read\n---\n按需阅读 [检查表](references/check.md)，其他资料无需加载。';
test('standard Skill YAML supports optional version, folded descriptions and bounded metadata',()=>{
  assert.equal(parseStandardSkill(markdown).packageVersion,'1.0');
  assert.equal(parseStandardSkill(markdown.replace('  version: "1.0"\n','')).packageVersion,undefined);
  assert.match(parseStandardSkill(markdown).description,/读取需要的附属资料/u);
  for(const bad of [markdown.replace('name: source-audit','name: x\nname: y'),markdown.replace('license: MIT','license: &x MIT\ncompatibility: *x'),markdown.replace('license: MIT','license: !evil MIT'),markdown.replace('name: source-audit','name: source--audit')])assert.throws(()=>parseStandardSkill(bad));
  for(const path of ['../secret.txt','/absolute','C:/secret','references/../../secret','references/%2e%2e/x','references\\secret','https://bad/x'])assert.throws(()=>validateSkillFiles([{path,text:'secret'}]));
  assert.throws(()=>validateSkillFiles([{path:'a.txt',text:'a'},{path:'A.txt',text:'b'}]));
});

test('compacted historical evidence cannot bypass a current canvas revision or survive a changed user task',async t=>{
  const h=await harness(t);const node=await h.dispatch<{id:string}>('node.create',{title:'当前记录',body:'原文 VC-184。'});
  const admission={preparationId:'revision-case',sessionId:'session-revision',prompt:'核对后修改当前记录'};
  await h.kernel.capabilities.request('canvasControl.agentQuery@1',{...admission,query:{mode:'all'}});
  const source=await h.kernel.capabilities.request<{text:string}>('canvasControl.agentRead@1',{...admission,id:node.id,length:100});
  const context=new AIAgentContext(request,undefined,true);
  for(let i=0;i<12;i++){const c=call('read_canvas',{id:node.id},'read-'+i);context.recordTools({...result(),toolCalls:[c]},[c],[{role:'tool',toolCallId:c.id,content:JSON.stringify({text:source.text,padding:'证据。'.repeat(800)})}]);context.assemble(new AbortController().signal,8000);}
  assert.ok(context.compactions>0);
  await h.dispatch('node.rename',{id:node.id,title:'用户已改为新记录'});
  assert.match(context.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1'})).message.content,/VC-184/u);
  await assert.rejects(()=>h.kernel.capabilities.request('canvasControl.agentPlan@1',{...admission,plan:{version:1,actions:[{type:'update-node',id:node.id,title:'不应覆盖'}]}}),/变化|修订/u);
  assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.id===node.id)?.title,'用户已改为新记录');
  const next=new AIAgentContext({...request,messages:[{role:'user',content:'改为只讨论，不要操作。'}]},undefined,true);
  assert.match(next.executeTaskTool(call('read_tool_result',{receiptId:'receipt-1'})).message.content,/不属于本次执行/u);
  assert.equal((await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.length,0);
});

test('standard packages disclose metadata, instructions and revision-bound resources separately through owner capabilities',async t=>{
  const h=await harness(t);const before=h.kernel.store.snapshot().document;const undo=h.kernel.history.getState().undoCount;
  const installed=await h.dispatch<AISkillDescriptor>('ai.skills.import@2',{version:2,markdown,files:[{path:'references/check.md',text:'规则 CZ-871：逐字核对😀。'},{path:'scripts/example.py',text:'raise RuntimeError("仅供阅读，不执行")'}]});
  assert.equal(installed.installed,true);assert.doesNotMatch(JSON.stringify(await readAISkillCatalog(h.context)),/CZ-871|raise RuntimeError/u);
  const p=prepared();const initial=await prepareAgentSkills(h.context,p,request,true,new AbortController().signal);
  assert.doesNotMatch(JSON.stringify(initial),/CZ-871/u);
  await assert.rejects(()=>executeReadSkillResource(h.context,p,call('read_skill_resource',{id:installed.id,path:'references/check.md'}),new AbortController().signal),/须先加载/u);
  const loaded=await executeLoadSkill(h.context,p,call('load_skill',{id:installed.id}),new AbortController().signal);
  assert.match(loaded.content,/references\/check.md/u);assert.doesNotMatch(loaded.content,/CZ-871/u);
  const read=await executeReadSkillResource(h.context,p,call('read_skill_resource',{id:installed.id,path:'references/check.md',start:3,length:12}),new AbortController().signal);
  assert.equal(JSON.parse(read.content).text,'规则 CZ-871：逐字核对😀。'.slice(3,15));
  const changed=await h.dispatch<AISkillDescriptor>('ai.skills.import@2',{version:2,markdown,expectedRevision:installed.revision,files:[{path:'references/check.md',text:'新版规则。'}]});
  assert.equal(changed.revision,installed.revision+1);
  await assert.rejects(()=>executeReadSkillResource(h.context,p,call('read_skill_resource',{id:installed.id,path:'references/check.md'}),new AbortController().signal),/修订已变化/u);
  await assert.rejects(()=>h.dispatch('ai.skills.import@2',{version:2,markdown,expectedRevision:installed.revision,files:[]}),/修订/u);
  await h.kernel.plugins.stop('ai-assistant');await h.kernel.plugins.start('ai-assistant');
  assert.ok((await readAISkillCatalog(h.context)).some(s=>s.id===installed.id&&s.revision===changed.revision));
  await h.dispatch('ai.skills.remove@1',{version:1,id:changed.id,expectedRevision:changed.revision});
  assert.ok(!(await readAISkillCatalog(h.context)).some(s=>s.id===changed.id));
  assert.deepEqual(h.kernel.store.snapshot().document,before);assert.equal(h.kernel.history.getState().undoCount,undo);
});

test('a skill changed during the same task can be explicitly reloaded without expanding the admitted directory',async t=>{
  const h=await harness(t);const installed=await h.dispatch<AISkillDescriptor>('ai.skills.import@2',{version:2,markdown,files:[{path:'references/check.md',text:'OLD-731'}]});
  const p=prepared();await prepareAgentSkills(h.context,p,request,true,new AbortController().signal);
  await executeLoadSkill(h.context,p,call('load_skill',{id:installed.id}),new AbortController().signal);
  await h.dispatch('ai.skills.import@2',{version:2,markdown,expectedRevision:installed.revision,files:[{path:'references/check.md',text:'NEW-582'}]});
  let stale:unknown;try{await executeReadSkillResource(h.context,p,call('read_skill_resource',{id:installed.id,path:'references/check.md'}),new AbortController().signal);}catch(error){stale=error;}
  assert.equal(agentToolFailure(stale,'read_skill_resource').failure.recovery,'reobserve');
  const reloaded=await executeLoadSkill(h.context,p,call('load_skill',{id:installed.id}),new AbortController().signal);assert.equal(JSON.parse(reloaded.content).revision,2);
  const read=await executeReadSkillResource(h.context,p,call('read_skill_resource',{id:installed.id,path:'references/check.md'}),new AbortController().signal);assert.equal(JSON.parse(read.content).text,'NEW-582');
  await h.dispatch('ai.skills.import@2',{version:2,markdown:markdown.replace('source-audit','new-after-admission'),files:[]});
  await assert.rejects(()=>executeLoadSkill(h.context,p,call('load_skill',{id:'new-after-admission'}),new AbortController().signal),/准入/u);
});

test('personal skill assets restore into a fresh workspace and survive formal hot restart, including removal revisions',async t=>{
  const h=await harness(t);const skill=await h.dispatch<AISkillDescriptor>('ai.skills.import@2',{version:2,markdown,files:[{path:'references/check.md',text:'PERSIST-693'}]});
  await h.dispatch('ai.skills.persistPersonal@1');
  const key='ai-assistant:installed-skill-packages@1';const asset=(await h.kernel.persistence.readPersonalTextAsset(key))!;assert.match(asset.text,/PERSIST-693/u);
  assert.equal(Object.values(parsePersonalSkillPackages(asset.text)).length,1);
  const legacy=JSON.parse(asset.text);legacy.version=1;for(const item of Object.values(legacy.records) as Array<Record<string,unknown>>)delete item.frontmatter;
  const oldRecords=parsePersonalSkillPackages(JSON.stringify(legacy)),newRecords=parsePersonalSkillPackages(asset.text);for(const records of [oldRecords,newRecords])for(const item of Object.values(records) as Array<Record<string,unknown>>)delete item.frontmatter;
  assert.deepEqual(newRecords,oldRecords);
  const fresh=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createGroupsPlugin(),createConnectionsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
  await fresh.persistence.writePersonalTextAsset(key,asset);await fresh.start();t.after(async()=>{for(const plugin of fresh.plugins.list().reverse())if(plugin.status==='active')await fresh.plugins.stop(plugin.id);});
  await fresh.router.dispatch('ai.skills.persistPersonal@1',undefined,'core.test');
  const catalog=await fresh.capabilities.requestAll<{skills:AISkillDescriptor[]}>('ai.skills.catalog@1');assert.ok(catalog.flatMap(item=>item.skills).some(item=>item.id===skill.id&&item.revision===skill.revision));
  const read=await fresh.capabilities.request<{text:string}>('ai.skills.resourceRead@1',{version:1,id:skill.id,path:'references/check.md',expectedRevision:skill.revision});assert.equal(read.text,'PERSIST-693');
  const before=fresh.store.snapshot().document;const undo=fresh.history.getState().undoCount;
  await fresh.router.dispatch('plugin.stop',{id:'ai-assistant'},'core.test');await fresh.router.dispatch('plugin.start',{id:'ai-assistant'},'core.test');await fresh.router.dispatch('ai.skills.persistPersonal@1',undefined,'core.test');
  assert.deepEqual(fresh.store.snapshot().document,before);assert.equal(fresh.history.getState().undoCount,undo);
  await fresh.router.dispatch('ai.skills.remove@1',{version:1,id:skill.id,expectedRevision:skill.revision},'core.test');await fresh.router.dispatch('ai.skills.persistPersonal@1',undefined,'core.test');
  const removed=await fresh.persistence.readPersonalTextAsset(key);assert.equal((parsePersonalSkillPackages(removed!.text)[skill.id] as {removed:boolean}).removed,true);
  assert.throws(()=>parsePersonalSkillPackages(JSON.stringify({version:99,records:{}})),/格式未知/u);
  assert.throws(()=>parsePersonalSkillPackages(asset.text.replaceAll('references/check.md','../secret')),/目录/u);
});

test('editing imported skill rules preserves bundled files and metadata through personal persistence',async t=>{
  const h=await harness(t),skill=await h.dispatch<AISkillDescriptor>('ai.skills.import@2',{version:2,markdown,files:[{path:'references/check.md',text:'KEEP-RESOURCE-482'}]});
  const changed=await h.dispatch<AISkillDescriptor>('ai.skills.update@1',{version:1,id:skill.id,expectedRevision:skill.revision,name:'编辑后的查证',description:skill.description,instructions:'修改后的规则：始终核对原文。'});
  const read=await h.kernel.capabilities.request<{text:string}>('ai.skills.resourceRead@1',{version:1,id:skill.id,path:'references/check.md',expectedRevision:changed.revision});assert.equal(read.text,'KEEP-RESOURCE-482');
  await h.dispatch('ai.skills.persistPersonal@1');const asset=(await h.kernel.persistence.readPersonalTextAsset('ai-assistant:installed-skill-packages@1'))!;
  const saved=parsePersonalSkillPackages(asset.text)[skill.id] as {instructions:string;files:Array<{text:string}>;packageVersion?:string};
  assert(saved.files.some(file=>file.text==='修改后的规则：始终核对原文。'));assert.equal(saved.files[0]!.text,'KEEP-RESOURCE-482');assert.equal(saved.packageVersion,skill.packageVersion);
});

test('a rejected group submission gets concrete field feedback and the corrected plan creates one reversible group',async t=>{
  const h=await harness(t);const ids:string[]=[];
  for(const title of ['验收总账','复核卡'])ids.push((await h.dispatch<{id:string}>('node.create',{title,body:'原文不可改。'})).id);
  const p=prepared('将验收总账和复核卡放入验收工作组，保留两张卡。');p.operation='canvas-control';let round=0;
  const done=await runCanvasAgentLoop(h.context,p,request,undefined,async current=>{
    let c;
    if(round===0)c=call('query_canvas',{mode:'all'});
    else if(round===1)c=call('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-group',ref:'group:验收工作组',title:'验收工作组',children:ids}]}});
    else {const feedback=JSON.parse(current.messages.at(-1)!.content);assert.equal(feedback.failure.category,'invalid-arguments');assert.match(feedback.error,/members|不能用中文标题/u);c=call('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-group',ref:'inspection_group',title:'验收工作组',members:ids}]}});}
    round++;return {...result(),toolCalls:[c]};
  },async()=>{throw new Error('不读取记忆');},new AbortController().signal);
  assert.equal(round,3);assert.equal(done.canvasPlan,true);
  await h.dispatch('canvasControl.offer@1',{preparationId:p.id,sessionId:p.sessionId,prompt:p.prompt,text:done.result.text,complete:true});
  const pending=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.filter(review=>review.status==='pending');assert.equal(pending.length,1);
  await h.dispatch('canvasControl.apply@1',{id:pending[0]!.id});
  const groups=Object.values(h.kernel.store.snapshot().document.namespaces.groups) as Array<{memberIds:string[]}>;
  assert.equal(groups.length,1);assert.deepEqual(new Set(groups[0]!.memberIds),new Set(ids));
  await h.dispatch('history.undo');assert.equal(Object.keys(h.kernel.store.snapshot().document.namespaces.groups).length,0);
});

test('relevant skill metadata survives a tight catalog budget and active instructions survive repeated tool compaction',async t=>{
  const h=await harness(t);
  for(let i=0;i<18;i++)await h.dispatch('ai.skills.import@2',{version:2,markdown:`---\nname: sample-${i}\ndescription: 菜谱烹饪和食材说明${'。'.repeat(150)}\n---\n不要加载无关资料。`,files:[]});
  await h.dispatch('ai.skills.import@2',{version:2,markdown:'---\nname: zz-inspection\ndescription: 桥梁验收编号核验与桥梁检查记录。\n---\n检查记录编号必须保留前缀QA，资料只按需要读取。',files:[{path:'references/code.md',text:'PRIVATE-RESOURCE-NOT-PRELOADED'}]});
  const p=prepared('请按桥梁验收流程核验桥梁检查记录。');p.contextBudget!.modelContextWindowTokens=6000;
  const built=await prepareAgentSkills(h.context,p,{...request,maxOutputTokens:128},true,new AbortController().signal);
  assert.match(JSON.stringify(built),/zz-inspection/u);assert.doesNotMatch(JSON.stringify(built),/PRIVATE-RESOURCE-NOT-PRELOADED/u);
  await executeLoadSkill(h.context,p,call('load_skill',{id:'zz-inspection'}),new AbortController().signal);
  const transcript=new AIAgentContext({...request,maxOutputTokens:128},undefined,true);
  for(let i=0;i<30;i++){
    transcript.syncSkills(turnAssembly(p).skills!.loaded);const c=call('read_canvas',{id:'node'},'range-'+i);
    transcript.recordTools({...result(),toolCalls:[c]},[c],[{role:'tool',toolCallId:c.id,content:'历史查证'.repeat(450)}]);
    const next=transcript.assemble(new AbortController().signal,8000);
    assert.match(JSON.stringify(next.messages),/检查记录编号必须保留前缀QA/u);
    assert.doesNotMatch(JSON.stringify(next.messages),/PRIVATE-RESOURCE-NOT-PRELOADED/u);
  }
  assert.ok(transcript.compactions>20);
  turnAssembly(p).skills!.loaded.clear();transcript.syncSkills(turnAssembly(p).skills!.loaded);
  assert.match(JSON.stringify(transcript.assemble(new AbortController().signal).messages),/旧技能说明和资料不能继续使用/u);
  assert.doesNotMatch(transcript.assemble(new AbortController().signal).messages.find(item=>item.content.includes('已不可用'))!.content,/检查记录编号必须保留前缀QA/u);
});

import {assistantTools} from './fixtures/assistant-tools.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {ApplicationKernel} from '../src/core/kernel.ts';
import type {PluginContext} from '../src/core/contracts.ts';
import {defineManifest} from '../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {createPalettePlugin} from '../src/plugins/palette/model.ts';
import {executeRoleCanvasTool} from '../src/plugins/ai-assistant/role-canvas-tools.ts';
import {prepareAgentSkills} from '../src/plugins/ai-assistant/agent-skills.ts';
import {parsePersonalSkillPackages} from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import {parseStandardSkill,serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {skillExportArtifact,readSkillImport} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {AUTOMATION_CHOICES,visibleAutomationCapabilities} from '../src/plugins/ai-assistant/automation-capabilities.ts';
import {executeCollaborationTool} from '../src/plugins/ai-assistant/collaboration-tools.ts';
import {collaborationOutputTitle} from '../src/plugins/ai-assistant/collaboration-title.ts';
import {collaborationTextSources,assertCollaborationSources} from '../src/plugins/ai-assistant/collaboration-generation.ts';
import {agentUtilityTools} from '../src/plugins/ai-assistant/agent-utility-tools.ts';
import {contrastTextColor} from '../src/ui/color-contrast.ts';
import {serializeProject,parseProject} from '../src/plugins/import-export/codec.ts';
import type {AIGenerateRequest,AIGenerateResult,AIPreparedContext} from '../src/protocols/ai.ts';
import type {AIAgentOptionsView,AIAssistantSettingsUpdate,AIAssistantConnections,AIToolsAccess,AIAutomationResult} from '../src/protocols/ai-agent.ts';
import type {AISkillDescriptor,AISkillExport} from '../src/protocols/ai-skills.ts';
import {AI_COLLABORATION_NAMESPACE,type CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {ContentSummary} from '../src/protocols/content.ts';
import type {GroupRecord} from '../src/protocols/groups.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import {isTitleConnection,type ConnectionGraphSnapshot} from '../src/protocols/connections.ts';
import {turnAssembly} from '../src/plugins/ai-assistant/turn-route.ts';
import {executeListSkills,executeLoadTools,stepToolDefinitions,compactToolDefinition} from '../src/plugins/ai-assistant/agent-discovery.ts';
import {executeReadSkillResource,executeLoadSkill} from '../src/plugins/ai-assistant/agent-skills.ts';
import {AIAgentContext} from '../src/plugins/ai-assistant/agent-context.ts';
import {RUN_SKILL_SCRIPT_TOOL} from '../src/plugins/ai-assistant/skill-scripts.ts';

async function harness(t:{after(fn:()=>Promise<void>):void},generate?:(request:AIGenerateRequest)=>string|Pick<AIGenerateResult,'text'|'toolCalls'>|Promise<string|Pick<AIGenerateResult,'text'|'toolCalls'>>){
  const requests:AIGenerateRequest[]=[];
  const fixture={manifest:defineManifest('settings-fixture','Fixture',{providesCapabilities:['ai.generate@1']}),start(context:PluginContext){context.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async request=>{
    requests.push(request);let generated=await generate?.(request)??(request.messages.some(message=>message.content.includes('资料整合成果'))?'下游已读取资料整合成果中的 BLUE-SWORD-456，保持人物与物品一致。':'BLUE-SWORD-456：白舟保管蓝剑，与既定资料保持一致。');
    const outputList=request.messages.find(message=>message.content.startsWith('任务要求：\n'))?.content.split('\n成果标题（按顺序）：')[1];
    const titles=outputList?JSON.parse(outputList) as string[]:[];
    if(typeof generated==='string'&&titles.length>1){const body=generated;generated=JSON.stringify({outputs:titles.map((_,i)=>({body:body+' · '+(i+1)}))});}
    return {provider:'fixture',model:'fixture',finishReason:'stop',...typeof generated==='string'?{text:generated}:generated};
  }});}};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createPalettePlugin(),fixture,createAIAssistantPlugin()]);await kernel.start();t.after(async()=>{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);});
  const dispatch=<T=unknown>(type:string,input?:unknown)=>kernel.router.dispatch<T>(type,input,'core.test'),ask=<T=unknown>(type:string,input?:unknown)=>kernel.router.ask<T>(type,input,'core.test');
  const context={capabilities:kernel.capabilities,commands:{dispatch},queries:{ask}} as unknown as PluginContext;
  const summaries=()=>kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
  const node=async(title:string,body:string,presentation?:'text-box')=>{await dispatch('node.create',{title,body});const node=(await summaries()).find(node=>node.title===title)!;if(presentation)await dispatch('node.presentation.set',{id:node.id,presentation});return (await summaries()).find(item=>item.id===node.id)!;};
  const settings=async(assistantId:string)=>{await dispatch('ai.agent.options.open@1',{assistantId});return (await ask<AIAgentOptionsView>('ai.agent.options@1'))!;};
  const update=(view:AIAgentOptionsView,overrides:Partial<AIAssistantSettingsUpdate>)=>dispatch('ai.agent.options.update@2',{version:2,assistantId:view.assistantId,name:view.name!,mode:view.mode,skillIds:view.skillIds.length?view.skillIds:['builtin/task-execution'],expectedSessionRevision:view.sessionRevision,expectedGraphRevision:view.collaboration!.graph.revision,concurrency:view.collaboration!.graph.concurrency,downstreamIds:[],...overrides});
  return {kernel,dispatch,ask,context,summaries,node,settings,update,requests};
}
const task=(instruction='整理资料',inputNodeIds:string[]=[])=>({instruction,inputNodeIds,upstreamIds:[],outputTitles:['资料整合成果'],autoPublish:true});

test('compact definitions remove annotations while preserving fields named description, data defaults and validation',()=>{
  const definition={type:'function' as const,function:{name:'fixture',description:'工具用途',parameters:{type:'object',description:'根说明',additionalProperties:false,required:['description'],properties:{description:{type:'string',description:'字段说明',maxLength:80},nested:{type:'object',properties:{description:{type:'string'}},default:{description:'默认数据'},enum:[{description:'枚举数据'}]}}}}};
  const compact=compactToolDefinition(definition);assert.equal(compact.function.description,'工具用途');
  assert.deepEqual(compact.function.parameters,{type:'object',additionalProperties:false,required:['description'],properties:{description:{type:'string',maxLength:80},nested:{type:'object',properties:{description:{type:'string'}},default:{description:'默认数据'},enum:[{description:'枚举数据'}]}}});
  assert.equal(definition.function.parameters.description,'根说明');
});

test('step reads activate configuration only after real receipts and retire its definition after a single undoable write',async t=>{
  const h=await harness(t),signal=new AbortController().signal,sessionId=await assistantTools(h.kernel);
  const p:AIPreparedContext={id:'step-owner',sessionId,prompt:'创建整理资料流程，先别运行。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const initial=await prepareAgentSkills(h.context,p,{messages:[{role:'user',content:p.prompt}],maxOutputTokens:1024,temperature:0},true,signal),state=turnAssembly(p).onDemandTools!;
  const utility=agentUtilityTools(h.context,p,initial,async()=>{throw Error('unexpected memory');},signal),context=new AIAgentContext(initial,undefined,true,true);
  const plan={id:'write-once',name:'plan_collaboration',arguments:JSON.stringify({version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'arrange',name:'资料整理',instruction:'整理当前任务要求并交付一份清楚的成果。',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['整理成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}]})};
  await assert.rejects(utility.execute(plan,initial),/当前步骤未加载/u);
  const read={id:'observe',name:'read_collaboration',arguments:'{"version":2}'},observed=await utility.execute(read,initial);assert.equal(state.current!.has('plan_collaboration'),true);
  context.recordTools({text:'',provider:'fixture',model:'fixture',toolCalls:[read]},[read],observed!.messages);context.selectTools(stepToolDefinitions(state));
  const writable=context.assemble(signal),before=h.kernel.history.getState().undoCount;assert(writable.tools!.some(tool=>tool.function.name==='plan_collaboration'));assert(!writable.tools!.some(tool=>tool.function.name==='read_collaboration'));
  const written=await utility.execute(plan,writable);assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards.length,1);assert.equal(h.kernel.history.getState().undoCount,before+1);
  context.recordTools({text:'',provider:'fixture',model:'fixture',toolCalls:[plan]},[plan],written!.messages);context.selectTools(stepToolDefinitions(state));
  const verify=context.assemble(signal);assert(!verify.tools!.some(tool=>tool.function.name==='plan_collaboration'));await assert.rejects(utility.execute(plan,verify),/当前步骤未加载/u);
  await h.dispatch('history.undo');assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards.length,0);
});

test('read_collaboration v2 summarizes eight authorized cards without body text while old reads and v2 detail remain exact',async t=>{
  const h=await harness(t),sessionId=await assistantTools(h.kernel),signal=new AbortController().signal;
  const tasks=Array.from({length:9},(_,i)=>({ref:'task-'+i,name:'任务'+i,instruction:'ONLY_DETAIL_BODY_'+i,upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'+i],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}));
  await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});
  const p:AIPreparedContext={id:'read-summary',sessionId,prompt:'查看流程。',operation:'general',sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const read=async(args:unknown)=>JSON.parse((await executeCollaborationTool(h.context,p,{id:'read',name:'read_collaboration',arguments:JSON.stringify(args)},signal)).content).result;
  const summary=await read({version:2});assert.equal(summary.graph.cards.length,8);assert.equal(summary.nextCursor,8);assert(!JSON.stringify(summary).includes('ONLY_DETAIL_BODY_'));assert.equal((await read({version:2,cursor:8})).graph.cards.length,1);
  for(const args of [{},{version:2,view:'detail'}]){const detail=await read(args);assert.equal(detail.graph.cards.length,2);assert.equal(detail.graph.cards[0].instruction,'ONLY_DETAIL_BODY_0');assert.equal(detail.nextCursor,2);}
  await assert.rejects(read({version:3}),/分页参数无效/u);
});

for(const native of [true,false])test(`workflow creation sends a small ${native?'native':'JSON'} foundation and loads only requested definitions and specialist rules`,async t=>{
  const h=await harness(t),sessionId=await assistantTools(h.kernel),signal=new AbortController().signal;
  const prepared:AIPreparedContext={id:'on-demand-'+native,sessionId,prompt:'创建一个1万字的小说流程，大纲，卷纲，章纲，正文，人物设计，物品设计。先别运行。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const initial=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:'用户要求（原文）：\n'+prepared.prompt}],temperature:0,maxOutputTokens:1024},native,signal);
  const state=turnAssembly(prepared),names=native?initial.tools!.map(tool=>tool.function.name):state.automationToolNames!;
  assert.deepEqual([...names].sort(),['load_tools','read_collaboration']);
  assert(!initial.messages.some(m=>m.content.startsWith('可用技能目录')));assert(state.skills!.catalog.length>8);
  const rules=state.skills!.loaded.get('collaboration-manager')!;assert(rules.instructions.length<800);
  assert(!JSON.stringify(initial).includes('# 长成果流程配置'));assert(!JSON.stringify(initial).includes('# 运行与恢复'));
  const transcript=new AIAgentContext(initial,undefined,true,true);transcript.syncSkills(state.skills!.loaded);transcript.selectTools(stepToolDefinitions(state.onDemandTools!));
  const before=JSON.stringify(transcript.assemble(signal));assert(before.length<3500);
  const load={id:'load-defs',name:'load_tools',arguments:JSON.stringify({version:2,names:['update_collaboration_task']})};
  const receipt=await executeLoadTools(h.context,prepared,load,signal);assert.equal(JSON.parse(receipt.content).unchanged,false);
  transcript.recordTools({provider:'fixture',model:'fixture',text:'',toolCalls:native?[load]:undefined},[load],[receipt]);
  transcript.selectTools(stepToolDefinitions(state.onDemandTools!));const after=transcript.assemble(signal);
  assert(native?after.tools!.some(tool=>tool.function.name==='update_collaboration_task'):after.messages.some(m=>m.content.startsWith('协作工具协议')&&m.content.includes('update_collaboration_task')));
  if(native)assert(!after.tools!.some(tool=>tool.function.name==='read_collaboration'));
  assert(!JSON.stringify(after).includes('执行恢复的占位正文'));
  const resource=await executeReadSkillResource(h.context,prepared,{id:'longform',name:'read_skill_resource',arguments:JSON.stringify({id:'collaboration-manager',path:'references/longform-planning.md',start:0,length:8192})},signal);
  const planning=JSON.parse(resource.content).text;assert.match(planning,/章节数×每章硬下限/u);assert.match(planning,/sequence/u);assert.match(planning,/loopVerdict/u);assert(!planning.includes('# 运行与恢复'));
  await executeLoadTools(h.context,prepared,{id:'back',name:'load_tools',arguments:'{"version":2,"names":["read_collaboration"]}'},signal);transcript.selectTools(stepToolDefinitions(state.onDemandTools!));
  const returned=transcript.assemble(signal);if(native)assert(!returned.tools!.some(tool=>tool.function.name==='update_collaboration_task'));
  t.diagnostic(JSON.stringify({native,initialCharacters:before.length,initialTools:names.length,catalogVisible:0,catalogTotal:state.skills!.catalog.length,requiredRuleCharacters:rules.instructions.length,optionalPlanningCharacters:planning.length}));
});

test('on-demand discovery stays inside its original catalog, retains personal rules and rejects revoked or unknown tools atomically',async t=>{
  const h=await harness(t),sessionId=await assistantTools(h.kernel),signal=new AbortController().signal;
  const prepared:AIPreparedContext={id:'discovery-scope',sessionId,prompt:'创建一个资料整理流程，先别运行。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const request=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:prepared.prompt}],temperature:0,maxOutputTokens:1024},true,signal),state=turnAssembly(prepared);
  const query={id:'tool-directory',name:'load_tools',arguments:'{"version":2,"query":"读取画布文字"}'};
  const toolDirectory=JSON.parse((await executeLoadTools(h.context,prepared,query,signal)).content);assert(toolDirectory.tools.some((tool:{name:string})=>tool.name==='read_canvas_text'));assert.equal(state.onDemandTools!.loaded.size,0);assert.deepEqual([...state.onDemandTools!.current!],['read_collaboration']);
  assert.equal(JSON.parse((await executeLoadTools(h.context,prepared,query,signal)).content).unchanged,true);
  const resourceDirectory=JSON.parse((await executeLoadSkill(h.context,prepared,{id:'skill-directory',name:'load_skill',arguments:'{"id":"collaboration-manager"}'},signal)).content);assert(resourceDirectory.resources.some((resource:{path:string})=>resource.path==='references/configuration.md'));assert.equal(resourceDirectory.instructions,undefined);
  await executeLoadSkill(h.context,prepared,{id:'script-skill',name:'load_skill',arguments:'{"id":"builtin/novel-chapter-length"}'},signal);
  assert.deepEqual(state.onDemandTools!.available.find(tool=>tool.function.name==='run_skill_script'),RUN_SKILL_SCRIPT_TOOL);
  const fullScript={id:'script-definition',name:'load_tools',arguments:'{"version":2,"names":["run_skill_script"],"profile":"full"}'};
  assert.equal(JSON.parse((await executeLoadTools(h.context,prepared,fullScript,signal)).content).unchanged,false);assert.deepEqual(state.onDemandTools!.loaded.get('run_skill_script'),RUN_SKILL_SCRIPT_TOOL);
  assert.equal(JSON.parse((await executeLoadTools(h.context,prepared,fullScript,signal)).content).unchanged,true);
  const queried=JSON.parse(executeListSkills(prepared,{id:'list',name:'list_skills',arguments:'{"query":"资料研究员"}'},signal).content);assert.equal(queried.skills[0].name,'资料研究员');assert(queried.skills.length<=8);
  const all=new Set<string>();for(let cursor=0;cursor<state.skills!.catalog.length;cursor+=8){const page=JSON.parse(executeListSkills(prepared,{id:'page-'+cursor,name:'list_skills',arguments:JSON.stringify({cursor})},signal).content);for(const skill of page.skills)all.add(skill.id);}assert.equal(all.size,state.skills!.catalog.length);
  const later=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'稍后安装',description:'不能混进旧目录',instructions:'PERSONAL_AFTER_PREPARATION',automation:{version:3,capabilities:[]}});
  await assert.rejects(executeLoadSkill(h.context,prepared,{id:'new-skill',name:'load_skill',arguments:JSON.stringify({id:later.id})},signal),/本轮已准入/u);
  const load=(names:string[])=>executeLoadTools(h.context,prepared,{id:'load',name:'load_tools',arguments:JSON.stringify({names})},signal);
  const priorDefinitions=[...state.onDemandTools!.loaded];await assert.rejects(load(['update_collaboration_task','control_canvas_history']),/本轮已准入/u);assert.deepEqual([...state.onDemandTools!.loaded],priorDefinitions);
  const utility=agentUtilityTools(h.context,prepared,request,async()=>{throw Error('unexpected memory');},signal);
  await utility.execute({id:'load-control',name:'load_tools',arguments:'{"version":2,"names":["control_collaboration"]}'},request);
  const active=new AIAgentContext(request,undefined,true,true);active.selectTools(stepToolDefinitions(state.onDemandTools!));
  await assert.rejects(utility.execute({id:'start',name:'control_collaboration',arguments:'{"action":"start"}'},active.assemble(signal)),/不运行|不能启动/u);
  await assistantTools(h.kernel,sessionId,false);await assert.rejects(load(['update_collaboration_task']),/权限已撤销/u);assert(!state.onDemandTools!.loaded.has('update_collaboration_task'));
  const revokedDirectory=JSON.parse((await executeLoadTools(h.context,prepared,{...query,arguments:'{"version":2,"query":"配置流程"}'},signal)).content);assert(!revokedDirectory.tools.some((tool:{name:string})=>tool.name==='plan_collaboration'));
});

test('unified settings atomically bind real canvas objects, synchronize names and reject stale or cyclic saves',async t=>{
  const h=await harness(t),input=await h.node('人物资料','白舟保管蓝剑。'),output=await h.node('目标文本框','旧稿','text-box'),opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew'),view=await h.settings(opened.assistantId),before=h.kernel.history.getState().undoCount;
  await h.update(view,{name:'协作经理',skillIds:['collaboration-manager'],task:{...task('整理人物与武器',[input.id]),outputNodeIds:[output.id],insertion:{version:1,nodeIds:[input.id],upstreamIds:[],outputs:[]}}});
  const state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.equal(state.graph.cards[0]!.name,'协作经理');assert.deepEqual(state.graph.cards[0]!.outputTitles,['目标文本框']);assert.equal(h.kernel.history.getState().undoCount,before+1);
  const edges=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert.equal(edges.connections.length,2);assert(isTitleConnection(edges.connections.find(edge=>edge.from.nodeId===input.id)!));
  await assert.rejects(h.update(view,{name:'旧设置覆盖',task:task()}),/已变化/u);
  const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));assert.equal(saved.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion,28);
  await h.dispatch('history.undo');assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards.length,0);assert.equal((await h.kernel.capabilities.request<{connections:unknown[]}>('connections.graph@1')).connections.length,0);
  await h.dispatch('history.redo');const current=await h.settings(opened.assistantId);assert.equal(current.name,'协作经理');assert.equal(current.collaboration!.graph.cards.length,1);
  const page=await h.ask<{objects:Array<{id:string;kind:string}>}>('ai.agent.objects@1',{query:'目标',ids:[]});assert.equal(page.objects[0]!.id,output.id);assert.equal(page.objects[0]!.kind,'text-box');
  const parent=current.collaboration!.graph.cards[0]!,child=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(child.assistantId),{task:{...task(),upstreamIds:[parent.id]}});const next=await h.settings(opened.assistantId),childCard=next.collaboration!.graph.cards.find(card=>card.id!==parent.id)!,revision=next.collaboration!.graph.revision;
  await assert.rejects(h.update(next,{task:{...task(),upstreamIds:[childCard.id]},downstreamIds:[childCard.id]}),/循环|闭环/u);assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.revision,revision);
  await h.dispatch('ai.agent.options.applyWorkspace@1',{assistantId:opened.assistantId,sessionId:next.sessionId,expectedSessionRevision:next.sessionRevision!-1,mode:'deep',skillIds:[]});assert.equal((await h.settings(opened.assistantId)).mode,next.mode);assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.revision,revision);
});

test('group inputs use current member text and output groups write existing nodes before downstream reads them',async t=>{
  const h=await harness(t),a=await h.node('人物设定','白舟保管蓝剑。'),b=await h.node('武器设定','BLUE-SWORD-456，不可易主。'),c=await h.node('成果组占位一','旧内容'),d=await h.node('成果组占位二','旧内容');
  await h.dispatch('selection.set',{ids:[a.id,b.id]});await h.dispatch('group.create',{title:'设定组'});await h.dispatch('selection.set',{ids:[c.id,d.id]});await h.dispatch('group.create',{title:'成果组'});
  const groups=await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1'),input=groups.find(group=>group.title==='设定组')!,output=groups.find(group=>group.title==='成果组')!;
  const first=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(first.assistantId),{name:'整理角色',task:{...task(),objectBindings:{version:1,inputGroupIds:[input.id],insertionGroupIds:[input.id],outputGroupId:output.id}}});
  let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const parent=state.graph.cards[0]!;
  const second=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(second.assistantId),{name:'衔接角色',task:{...task('读取上游资料整合成果，延续事实'),upstreamIds:[parent.id],outputTitles:['下游正文']}});
  await h.dispatch('ai.collaboration.start@1');for(let i=0;i<200;i++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.state==='completed')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state.run?.state,'completed',JSON.stringify(state.run?.tasks));const parentTask=state.run!.tasks[parent.id]!;assert.deepEqual(new Set(parentTask.inputs.map(source=>source.id)),new Set([a.id,b.id]));assert(parentTask.inputs.every(source=>source.relation==='insert'));
  const result=parentTask.outputs[0]!,child=state.graph.cards.find(card=>card.id!==parent.id)!;assert(state.run!.tasks[child.id]!.inputs.some(source=>source.id===result.id));
  assert.deepEqual(parentTask.outputs.map(source=>source.id),[c.id,d.id]);assert.deepEqual((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(group=>group.id===output.id),output);assert(h.requests[1]!.messages.some(message=>message.content.includes('BLUE-SWORD-456')));
  const log=await h.ask<{entries:Array<{kind:string;owner:string;code:string}>}>('system.operationLog@1');assert(log.entries.filter(entry=>entry.kind==='transaction'&&entry.owner==='canvas-control'&&entry.code==='canvasControl.execute@1').length>=4);
});

test('palette plans color assistant cards, preserve saved color and undo, with shared inverse ink',async t=>{
  const h=await harness(t),opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:task()});
  let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const id=state.graph.cards[0]!.id;
  const targets=(await h.kernel.capabilities.requestAll<{targets:Array<{kind:string;entities:unknown[]}>}>('appearance.read@1',{mode:'selection',selectedIds:[id],selectedItems:[{id,kind:'assistant'}]})).flatMap(item=>item.targets);const target=targets.find(target=>target.kind==='assistant-fill')!;assert(target);
  await h.dispatch('palette.applyAppearance',{kind:'assistant-fill',color:'#111111',entities:target.entities});state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.equal(state.graph.cards[0]!.color,'#111111');assert.equal(contrastTextColor('#111111'),'#ffffff');assert.equal(contrastTextColor('#ffffff'),'#111111');await h.dispatch('history.undo');assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards[0]!.color,undefined);
});

test('foreign SKILL frontmatter, Markdown, scripts and binary attachments export and restore without granting tools',async t=>{
  const h=await harness(t),markdown='---\nname: foreign-skill\ndescription: External skill\nallowed-tools: Bash Read\nmodel: vendor-model\ndisable-model-invocation: true\ncustom:\n  values: [one, two]\n---\n\n# Rules\nRead references/guide.md.\n';
  const skill=await h.dispatch<AISkillDescriptor>('ai.skills.import@3',{version:3,markdown,files:[{path:'references/guide.md',text:'保留事实'},{path:'scripts/run.py',text:'print("not executed")'},{path:'assets/icon.bin',text:'AAECAw==',encoding:'base64'}]});
  const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:skill.id,expectedRevision:skill.revision}),parsed=parseStandardSkill(exported.markdown);assert.equal(parsed.frontmatter.model,'vendor-model');assert.equal(parsed.frontmatter['disable-model-invocation'],true);assert.deepEqual(parsed.frontmatter.custom,{values:['one','two']});assert(exported.files.some(file=>file.text==='# Rules\nRead references/guide.md.'));
  const vendor=parseStandardSkill(markdown.replace('allowed-tools: Bash Read','allowed-tools: [Bash, Read]\nversion: 1.0'));const roundTrip=parseStandardSkill(serializeStandardSkill({...vendor,name:vendor.id}));assert.deepEqual(roundTrip.frontmatter['allowed-tools'],['Bash','Read']);assert.equal(roundTrip.frontmatter.version,1);assert.equal(roundTrip.packageVersion,'1');
  assert.throws(()=>parseStandardSkill(markdown.replace('model: vendor-model','vendor-value: .nan')),/文件头/u);
  const artifact=skillExportArtifact([exported]),again=await readSkillImport([new File([artifact.blob],artifact.filename)],false);assert.deepEqual(again.files,exported.files);assert.deepEqual(parseStandardSkill(again.markdown).frontmatter,parsed.frontmatter);
  const copy=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'外部技能副本',description:skill.description,instructions:parsed.instructions,automation:{version:2,capabilities:[]},copyFrom:{id:skill.id,expectedRevision:skill.revision}}),copied=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:copy.id,expectedRevision:copy.revision});for(const file of exported.files.filter(f=>!f.path.startsWith('references/workflow')))assert(copied.files.some(f=>f.path===file.path&&f.text===file.text));assert.equal(parseStandardSkill(copied.markdown).frontmatter.model,'vendor-model');assert.equal(parseStandardSkill(copied.markdown).id,copy.id);
  await assert.rejects(h.dispatch('ai.skills.import@2',{version:2,markdown:markdown.replaceAll('foreign-skill','old-import'),files:exported.files}),/Invalid command payload/u);
  await h.dispatch('ai.skills.persistPersonal@1');const asset=(await h.kernel.persistence.readPersonalTextAsset('ai-assistant:installed-skill-packages@1'))!;assert.equal(JSON.parse(asset.text).version,9);assert.deepEqual((parsePersonalSkillPackages(asset.text)[skill.id] as {files:unknown}).files,exported.files);
  assert.deepEqual((await h.kernel.capabilities.request<{capabilities:string[]}>('ai.skills.automation@1',{version:1,skillIds:[skill.id]})).capabilities,[]);
  const manager=(await h.kernel.capabilities.request<{skills:AISkillDescriptor[]}>('ai.skills.catalog@1')).skills.find(skill=>skill.id==='collaboration-manager')!;
  await h.dispatch('ai.skills.remove@2',{version:1,id:manager.id,expectedRevision:manager.revision});assert(!(await h.kernel.capabilities.request<{skills:AISkillDescriptor[]}>('ai.skills.catalog@1')).skills.some(skill=>skill.id==='collaboration-manager'));assert.deepEqual((await h.kernel.capabilities.request<{capabilities:string[]}>('ai.skills.automation@1',{version:1,skillIds:['collaboration-manager']})).capabilities,[]);await h.dispatch('ai.skills.restoreDefaults@1');assert((await h.kernel.capabilities.request<{skills:AISkillDescriptor[]}>('ai.skills.catalog@1')).skills.some(skill=>skill.id==='collaboration-manager'));
});

test('expanded canvas role tools enforce action capabilities, read-only requests and immediate revocation',async t=>{
  const h=await harness(t),skill=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'资料助手',description:'管理画布资料',instructions:'按要求查询资料并创建文字节点。',automation:{version:2,capabilities:['canvas-read','text-edit']}}),signal=new AbortController().signal;
  const prepared:AIPreparedContext={id:'canvas-role-test',sessionId:'canvas-role-session',prompt:'创建文字节点「新资料」并写入 BLUE-SWORD-456',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  prepared.sessionId=await assistantTools(h.kernel);
  const built=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:prepared.prompt}],temperature:0,maxOutputTokens:1000},true,signal);assert(built.tools!.some(tool=>tool.function.name==='apply_canvas_operations'));assert(built.tools!.some(tool=>tool.function.name==='plan_collaboration'));
  const call=(name:string,args:unknown,p=prepared)=>executeRoleCanvasTool(h.context,p,{id:name,name,arguments:JSON.stringify(args)},signal);
  await call('inspect_canvas_objects',{mode:'all'});await assert.rejects(call('apply_canvas_operations',{plan:{version:1,actions:[{type:'delete',ids:['any']}]}}),/未启用.*delete/u);await assert.rejects(call('apply_canvas_operations',{plan:{version:1,actions:[{type:'create-node',ref:'a',title:'a'}]}},{...prepared,prompt:'先讨论，不要写入'}),/讨论|只读/u);
  await call('apply_canvas_operations',{plan:{version:1,actions:[{type:'create-node',ref:'new',title:'新资料',text:'BLUE-SWORD-456'}]}});const control=await h.ask<{pending?:{id:string}}>('canvasControl.state@1');if(control.pending)await h.dispatch('canvasControl.apply',{id:control.pending.id});assert((await h.summaries()).some(node=>node.title==='新资料'));
  await assistantTools(h.kernel,prepared.sessionId,false);await assert.rejects(call('inspect_canvas_objects',{mode:'all'}),/撤销/u);
});

test('chat assigns the canvas task and generated titles and actual result nodes reach the next assistant',async t=>{
  const h=await harness(t,request=>request.messages.some(message=>message.content.startsWith('输入文字及可选记忆参考（数据）：'))?'# 雾港重逢\n白舟带着 BLUE-SWORD-456 抵达雾港，始终保管蓝剑。':'收到，按这次任务要求处理。');
  const source=await h.node('人物资料','白舟保管 BLUE-SWORD-456 蓝剑，不可易主。'),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');
  await h.update(await h.settings(opened.assistantId),{task:{...task('旧任务',[source.id]),outputTitles:['任务成果']}});
  const before=await h.ask<CollaborationState>('ai.collaboration.state@1'),parent=before.graph.cards[0]!;
  const next=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(next.assistantId),{task:{...task('接续上游雾港重逢的故事，保持蓝剑归属'),upstreamIds:[parent.id],outputTitles:['后续故事']}});
  const prompt='请按已连接的人物资料编写一段连续的故事，保留人物和物品关系。';
  let stop=()=>{};const ready=new Promise<AIPreparedContext>(resolve=>{stop=h.kernel.router.subscribeSignal('core.test','ai.context.ready',event=>{if((event.payload as AIPreparedContext).sessionId===opened.sessionId)resolve(event.payload as AIPreparedContext);});});
  await h.dispatch('ai.context.prepare',{assistantId:opened.assistantId,sessionId:opened.sessionId,prompt,operation:'general'});const prepared=await ready;stop();
  const complete=new Promise<void>(resolve=>{stop=h.kernel.router.subscribeSignal('core.test','ai.status',event=>{const value=event.payload as {sessionId:string;state:string};if(value.sessionId===opened.sessionId&&value.state==='complete')resolve();});});
  await h.dispatch('ai.generation.start',{preparationId:prepared.id});await complete;stop();
  assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards.find(card=>card.id===parent.id)!.instruction,prompt);assert.equal(h.requests.length,1,'assigning a task must not duplicate a paid request');
  await h.dispatch('ai.collaboration.start@1');let state:CollaborationState;
  for(let attempt=0;attempt<200;attempt++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.state==='completed')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state!.run?.state,'completed');const result=state!.run!.tasks[parent.id]!.outputs[0]!,child=state!.graph.cards.find(card=>card.id!==parent.id)!;
  assert.equal(result.title,'雾港重逢');assert(state!.run!.tasks[child.id]!.inputs.some(input=>input.id===result.id));assert.equal(h.requests.length,3);
  assert(h.requests[1]!.messages.some(message=>message.content.includes(prompt)));assert(h.requests[2]!.messages.some(message=>message.content.includes('雾港重逢')&&message.content.includes('BLUE-SWORD-456')));
  const lines=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert(lines.connections.some(line=>line.from.nodeId===parent.id&&line.to.nodeId===result.id));assert(lines.connections.some(line=>line.from.nodeId===result.id&&line.to.nodeId===child.id));
  assert.equal(collaborationOutputTitle('既定章名','# 模型另起的名称\n正文','正文助手'),'既定章名');
});

test('legacy granular profiles cannot authorize canvas actions without the local switch',async t=>{
  const h=await harness(t),signal=new AbortController().signal;
  const skill=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'旧权限',description:'兼容旧文件',instructions:'用户明确要求',automation:{version:3,capabilities:AUTOMATION_CHOICES.map(c=>c.id)}});
  const sessionId=await assistantTools(h.kernel,undefined,false);
  const prepared:AIPreparedContext={id:'legacy-no-grant',sessionId,prompt:'读取资料',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  await assert.rejects(executeRoleCanvasTool(h.context,prepared,{id:'query',name:'inspect_canvas_objects',arguments:'{"mode":"all"}'},signal),/未启用|撤销/u);
  const request=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:prepared.prompt}],temperature:0,maxOutputTokens:1000},true,signal);
  assert(!request.tools?.some(t=>t.function.name==='apply_canvas_operations'));
});

test('granular profiles round-trip in version-five personal assets and older schemas keep exactly their original grants',async t=>{
  const h=await harness(t),capabilities=AUTOMATION_CHOICES.map(choice=>choice.id),skill=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'完整能力',description:'测试本机能力格式',instructions:'只执行授权操作',automation:{version:3,capabilities}});
  const profile=await h.kernel.capabilities.request<{version:number;capabilities:string[]}>('ai.skills.automation@2',{version:2,skillIds:[skill.id]});assert.equal(profile.version,3);assert.deepEqual(new Set(profile.capabilities),new Set(capabilities));
  const legacy=await h.kernel.capabilities.request<{version:number;capabilities:string[]}>('ai.skills.automation@1',{version:1,skillIds:[skill.id]});assert.deepEqual(new Set(legacy.capabilities),new Set(['read','inputs','plan']));
  await h.dispatch('ai.skills.persistPersonal@1');const saved=JSON.parse((await h.kernel.persistence.readPersonalTextAsset('ai-assistant:installed-skill-packages@1'))!.text);assert.equal(saved.version,9);assert.deepEqual((parsePersonalSkillPackages(JSON.stringify(saved))[skill.id] as AISkillDescriptor).automation,{version:3,capabilities});
  assert.throws(()=>parsePersonalSkillPackages(JSON.stringify({...saved,version:4})),/版本未知/u);
  for(const version of [1,2,3,4]){
    const record=structuredClone(saved.records[skill.id]);delete record.automation;delete record.frontmatter;delete record.role;
    if(version===3)record.automation={version:1,capabilities:['read','plan']};if(version===4)record.automation={version:2,capabilities:['canvas-read','text-edit','run']};
    const restored=parsePersonalSkillPackages(JSON.stringify({version,records:{[skill.id]:record}}))[skill.id] as AISkillDescriptor;assert.deepEqual(restored.automation,record.automation);
    if(version===4){const expanded=visibleAutomationCapabilities(restored.automation!.capabilities);assert(expanded.includes('text-append'));assert(expanded.includes('run-publish'));assert(!expanded.includes('node-delete'));assert(!expanded.includes('history-undo'));}
  }
});

test('workflow roles expose selected writing but reject appearance and history from legacy checkpoints',async t=>{
  const h=await harness(t),skill=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'旧角色',description:'兼容旧能力',instructions:'按任务处理流程',automation:{version:3,capabilities:['node-create','text-append','history-undo','history-redo','canvas-query','text-read']}});
  const prepared:AIPreparedContext={id:'workflow-admission',sessionId:'workflow-session',prompt:'请按所选角色处理流程资料。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  prepared.sessionId=await assistantTools(h.kernel);
  const request=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:prepared.prompt}],temperature:0,maxOutputTokens:1000},true,new AbortController().signal);
  assert(request.tools?.some(tool=>tool.function.name==='inspect_canvas_objects'));assert(request.tools?.some(tool=>tool.function.name==='read_canvas_text'));assert(request.tools?.some(tool=>tool.function.name==='apply_canvas_operations'));assert(!request.tools?.some(tool=>tool.function.name==='control_canvas_history'));
  const oldRequest={...request,tools:['apply_canvas_operations','control_canvas_history'].map(name=>({type:'function' as const,function:{name,description:'旧检查点工具',parameters:{type:'object',properties:{}}}}))},utility=agentUtilityTools(h.context,prepared,oldRequest,async()=>{throw new Error('unexpected');},new AbortController().signal);
  const revision=h.kernel.history.getState().undoCount;await assert.rejects(utility.execute({id:'history',name:'control_canvas_history',arguments:'{}'},oldRequest),/流程角色不提供/u);await assert.rejects(utility.execute({id:'appearance',name:'apply_canvas_operations',arguments:JSON.stringify({plan:{version:1,actions:[]},setting:{kind:'theme',theme:'dark'}})},oldRequest),/未启用.*theme/u);assert.equal(h.kernel.history.getState().undoCount,revision);
});

test('connected inputs and outputs read real routed edges, distinguish inserted material and paginate without bodies',async t=>{
  const h=await harness(t),a=await h.node('人物','不得返回的正文'),b=await h.node('资料框','参考正文','text-box'),output=await h.node('目标正文','旧正文');
  await h.dispatch('selection.set',{ids:[a.id,b.id]});await h.dispatch('group.create',{title:'资料组'});const group=(await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0]!;
  const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:{...task('整理',[a.id,b.id]),outputNodeIds:[output.id],insertion:{version:1,nodeIds:[b.id],upstreamIds:[],outputs:[]},objectBindings:{version:1,inputGroupIds:[group.id],insertionGroupIds:[group.id]}}});
  const state=await h.ask<CollaborationState>('ai.collaboration.state@1'),card=state.graph.cards[0]!,next=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(next.assistantId),{name:'下游助手',task:{...task(),upstreamIds:[card.id]}});
  const read=(inputOffset=0)=>h.ask<AIAssistantConnections>('ai.agent.connections@1',{assistantId:opened.assistantId,inputOffset});
  let view=await read();assert.equal(view.inputs.total,3);assert.deepEqual(view.inputs.items.map(item=>[item.title,item.kind,item.relation]),[['资料组','group','insert'],['人物','text','insert'],['资料框','text-box','insert']]);assert(view.outputs.items.some(item=>item.id===output.id));assert(view.outputs.items.some(item=>item.title==='下游助手'&&item.kind==='assistant'));assert(!JSON.stringify(view).includes('不得返回的正文'));
  const lines=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),edge=lines.connections.find(item=>item.from.nodeId===a.id&&item.to.nodeId===card.id)!;
  await h.dispatch('connection.addJunction',{connections:[{id:edge.id,revision:edge.revision}],x:300,y:120});view=await read();assert(view.inputs.items.some(item=>item.id===a.id));
  await h.dispatch('node.rename',{id:a.id,title:'改名人物'});assert((await read()).inputs.items.some(item=>item.title==='改名人物'));
  for(let index=0;index<24;index++){const node=await h.node('更多资料'+index,'不返回正文');await h.dispatch('connection.create',{from:{nodeId:node.id,side:'right'},to:{nodeId:card.id,kind:'assistant',side:'left'},titleRoute:true});}
  const history=h.kernel.history.getState().undoCount;view=await read();assert.equal(view.inputs.total,27);assert.equal(view.inputs.items.length,20);assert.equal((await read(20)).inputs.items.length,7);assert.equal(h.kernel.history.getState().undoCount,history);
  await assert.rejects(h.ask('ai.agent.connections@1',{assistantId:opened.assistantId,inputOffset:-1}),/无效|校验|Invalid query payload/u);
});

test('memory-card rename owns assistant titles and skill changes preserve names and restore the general role',async t=>{
  const h=await harness(t),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:task()});
  await h.dispatch('ai.collaboration.start@1');let state:CollaborationState;
  for(let attempt=0;attempt<200;attempt++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.state==='completed')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state!.run?.state,'completed');const runId=state!.run!.id;await h.dispatch('ai.session.save',{sessionId:opened.sessionId});let sourceId:string|undefined;
  for(let attempt=0;attempt<200;attempt++){const memories=await h.ask<{entries:Array<{memory:{sessionId:string;sourceId:string}}>}>('ai.memoryCatalog');sourceId=memories.entries.find(entry=>entry.memory.sessionId===opened.sessionId)?.memory.sourceId;if(sourceId)break;await new Promise(resolve=>setTimeout(resolve,10));}assert(sourceId);
  await h.dispatch('ai.memory.rename',{sourceId,title:'雾港写作'});assert.equal((await h.settings(opened.assistantId)).name,'雾港写作');state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.equal(state.graph.cards[0]!.name,'雾港写作');assert.equal(state.run?.id,runId);
  const rename=h.kernel.history.export().undo.findLast(entry=>entry.label==='修改 AI 记忆标题')!;assert(rename.forward.some(patch=>patch.namespace===AI_COLLABORATION_NAMESPACE));

  await h.dispatch('ai.assistant.setPromptTemplate',{assistantId:opened.assistantId,resourceId:'legacy-role'});
  for(const skillIds of [['collaboration-manager'],['builtin/prose-writing'],[]]){const settings=await h.settings(opened.assistantId);assert(skillIds.every(id=>settings.skills.some(skill=>skill.id===id)));await h.update(settings,{skillIds});assert.equal((await h.settings(opened.assistantId)).name,'雾港写作');const state=await h.ask<{assistants:Array<{id:string;promptTemplateId?:string}>}>('ai.state');assert.equal(state.assistants.find(assistant=>assistant.id===opened.assistantId)!.promptTemplateId,undefined);}
  const prepared:AIPreparedContext={id:'general-role',sessionId:opened.sessionId,prompt:'请介绍一下如何整理资料。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  prepared.sessionId=await assistantTools(h.kernel);
  const request=await prepareAgentSkills(h.context,prepared,{messages:[{role:'user',content:prepared.prompt}],temperature:0,maxOutputTokens:1000},true,new AbortController().signal);assert(!request.messages.some(message=>message.content.includes('<skill-instructions>')));assert(request.tools?.some(tool=>tool.function.name==='control_collaboration'));
});

test('visible textbox text is read, written through canvas title commands and inherited after a current book reload',async t=>{
  const h=await harness(t,request=>request.messages.some(message=>message.content.includes('接续方法'))?'下游已经读取可见方法：核对编号后执行下一步。':'核对编号后执行下一步。');
  const input=await h.node('方法资料 BLUE-FLOW-27：先核对编号','', 'text-box'),target=await h.node('方法','', 'text-box'),opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');
  await h.update(await h.settings(opened.assistantId),{task:{...task('读取方法资料并输出简短方法',[input.id]),outputNodeIds:[target.id]}});const first=(await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards[0]!;
  const child=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(child.assistantId),{task:{...task('接续方法，保持编号一致'),upstreamIds:[first.id],outputTitles:['后续步骤']}});
  const reader=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'流程资料读取',description:'读取流程资料',instructions:'按范围读取资料',automation:{version:3,capabilities:['read','canvas-query','text-read']}}),prepared:AIPreparedContext={id:'box-read',sessionId:'box-reader',prompt:'读取已绑定的方法资料。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[reader.id]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000},signal=new AbortController().signal;
  prepared.sessionId=await assistantTools(h.kernel);
  const read=JSON.parse((await executeCollaborationTool(h.context,prepared,{id:'box-content',name:'read_collaboration_content',arguments:JSON.stringify({sourceId:input.id,expectedRevision:input.nodeRevision??input.revision,start:2,length:12})},signal)).content).result;assert.equal(read.text,input.title.slice(2,14));
  const inspected=JSON.parse((await executeRoleCanvasTool(h.context,prepared,{id:'find-box',name:'inspect_canvas_objects',arguments:'{"mode":"all"}'},signal)).content).result,visible=inspected.nodes.find((node:{id:string})=>node.id===input.id);assert.equal(visible.length,input.title.length);assert.equal(visible.revision,input.nodeRevision);const range=JSON.parse((await executeRoleCanvasTool(h.context,prepared,{id:'read-box',name:'read_canvas_text',arguments:JSON.stringify({id:input.id,start:2,length:12})},signal)).content).result;assert.equal(range.text,input.title.slice(2,14));assert.equal(range.field,'title');
  const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));await h.dispatch('system.document.replace',saved);
  await h.dispatch('ai.collaboration.start@1');let state:CollaborationState;for(let attempt=0;attempt<200;attempt++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.state==='completed')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state!.run?.state,'completed',JSON.stringify(state!.run?.tasks));assert.equal((await h.summaries()).find(node=>node.id===target.id)!.title,'核对编号后执行下一步。');assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target.id,start:0,length:100})).text,'');
  assert(h.requests[0]!.messages.some(message=>message.content.includes('BLUE-FLOW-27')));assert(h.requests[1]!.messages.some(message=>message.content.includes('核对编号后执行下一步。')));assert.equal(state!.run!.tasks[first.id]!.outputs[0]!.content?.field,'title');
  const before=await collaborationTextSources(h.context,[input.id]);await h.dispatch('node.rename',{id:input.id,title:'用户已改写的方法'});await assert.rejects(assertCollaborationSources(h.context,before),/修订已变化/u);
});

test('long textbox results use the native visible text field and retain undo without an AI-only title cap',async t=>{
  const h=await harness(t,()=>'可见文字'.repeat(300)),target=await h.node('保留方法','', 'text-box'),opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:{...task('生成方法'),outputNodeIds:[target.id]}});
  await h.dispatch('ai.collaboration.start@1');let state:CollaborationState;for(let attempt=0;attempt<200;attempt++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.state==='completed'||Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'))break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state!.run!.state,'completed',JSON.stringify(state!.run!.tasks));assert.equal((await h.summaries()).find(node=>node.id===target.id)!.title,'可见文字'.repeat(300));await h.dispatch('history.undo');assert.equal((await h.summaries()).find(node=>node.id===target.id)!.title,'保留方法');await h.dispatch('history.redo');assert.equal((await h.summaries()).find(node=>node.id===target.id)!.title,'可见文字'.repeat(300));assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target.id,start:0,length:100})).text,'');
});

async function waitForRun(h:Awaited<ReturnType<typeof harness>>){
  let state=await h.ask<CollaborationState>('ai.collaboration.state@1');
  for(let count=0;count<300&&state.run?.state!=='completed'&&!Object.values(state.run?.tasks??{}).some(task=>task.status==='failed');count++){await new Promise(resolve=>setTimeout(resolve,10));state=await h.ask<CollaborationState>('ai.collaboration.state@1');}
  assert.equal(state.run?.state,'completed',JSON.stringify(state.run?.tasks));return state;
}
async function groupOf(h:Awaited<ReturnType<typeof harness>>,title:string,ids:string[]){await h.dispatch('selection.set',{ids});await h.dispatch('group.create',{title});return (await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(group=>group.title===title)!;}
async function connect(h:Awaited<ReturnType<typeof harness>>,from:string,to:string,fromKind:'group'|'assistant',toKind:'group'|'assistant',insert=false){return h.dispatch('connection.create',{from:{nodeId:from,kind:fromKind,side:'right'},to:{nodeId:to,kind:toKind,side:'left'},...insert?{titleRoute:true}:{}});}

test('native group edges bind settings and explicit task links wait for all existing group outputs',async t=>{
  const h=await harness(t,request=>request.messages.some(message=>message.content.includes('任务要求：\n汇总组内成果'))?'下游读取 GROUP-PIPELINE-843 后继续。':'GROUP-PIPELINE-843：白舟保存蓝剑。');
  const a=await h.node('组内人物','白舟，持有蓝剑。'),b=await h.node('组内武器','蓝剑不可易主','text-box'),c=await h.node('待汇总甲','原稿甲'),d=await h.node('待汇总乙','原稿乙');
  const input=await groupOf(h,'输入资料组',[a.id,b.id]),output=await groupOf(h,'输出成果组',[c.id,d.id]);
  const assistants=[];for(const instruction of ['依据组内设定生成','汇总组内成果']){const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:task(instruction)});assistants.push(opened);}
  let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const [parent,child]=state.graph.cards;
  await connect(h,input.id,parent!.id,'group','assistant',true);await connect(h,parent!.id,output.id,'assistant','group');await connect(h,output.id,child!.id,'group','assistant');
  state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.deepEqual(state.graph.cards[1]!.upstreamIds,[]);assert.deepEqual(state.graph.cards[1]!.objectBindings!.inputGroupIds,[output.id]);
  const view=await h.ask<AIAssistantConnections>('ai.agent.connections@1',{assistantId:assistants[0]!.assistantId});assert(view.inputs.items.some(item=>item.id===input.id&&item.kind==='group'&&item.relation==='insert'));assert(view.outputs.items.some(item=>item.id===output.id&&item.kind==='group'&&item.relation==='insert'));
  const edges=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert(isTitleConnection(edges.connections.find(edge=>edge.from.nodeId===input.id)!));assert(isTitleConnection(edges.connections.find(edge=>edge.from.nodeId===parent!.id)!));
  // Material groups do not schedule tasks. A real assistant task link is required.
  await connect(h,parent!.id,child!.id,'assistant','assistant',true);
  await assert.rejects(h.dispatch('ai.collaboration.connect@1',{from:child!.id,to:parent!.id}),/循环/u);assert.equal((await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.length,4);
  const prepared:AIPreparedContext={id:'group-bound-read',sessionId:'group-manager',prompt:'查看组内资料',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  prepared.sessionId=await assistantTools(h.kernel);
  const read=JSON.parse((await executeCollaborationTool(h.context,prepared,{id:'read-group-member',name:'read_collaboration_content',arguments:JSON.stringify({sourceId:a.id,expectedRevision:a.revision,start:0,length:100})},new AbortController().signal)).content);assert(JSON.stringify(read).includes('持有蓝剑'));
  await h.dispatch('ai.collaboration.startFrom@1',{cardId:parent!.id});state=await waitForRun(h);assert.equal(h.requests.length,2);const result=state.run!.tasks[parent!.id]!.outputs[0]!;assert(state.run!.tasks[child!.id]!.inputs.some(source=>source.id===result.id));assert(state.run!.tasks[parent!.id]!.inputs.every(source=>source.relation==='insert'));assert(h.requests[1]!.messages.some(message=>message.content.includes('GROUP-PIPELINE-843')));
  const finalGroup=(await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(group=>group.id===output.id)!;assert.deepEqual(finalGroup,output);assert.deepEqual(state.run!.tasks[parent!.id]!.outputs.map(source=>source.id),[c.id,d.id]);
  const commit=h.kernel.history.export().undo.find(entry=>entry.label==='生成并登记协作文字成果'&&entry.forward.some(patch=>patch.key===c.id))!;assert(commit.forward.some(patch=>patch.namespace===AI_COLLABORATION_NAMESPACE));assert(!commit.forward.some(patch=>patch.namespace==='groups'));
  const saved=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));assert((saved.document.namespaces.groups![output.id] as GroupRecord).memberIds.includes(result.id));
  await h.dispatch('history.undo');await h.dispatch('history.undo');assert.deepEqual((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(group=>group.id===output.id),output);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:c.id,start:0,length:100})).text,'原稿甲');await h.dispatch('history.redo');assert((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:c.id,start:0,length:100})).text.includes('GROUP-PIPELINE-843'));
});

test('concurrent producers write separate output groups and the consumer waits for all published contributions',async t=>{
  const h=await harness(t,request=>request.messages.some(message=>message.content.includes('任务要求：\n生产甲'))?'GROUP-PRODUCER-A':request.messages.some(message=>message.content.includes('任务要求：\n生产乙'))?'GROUP-PRODUCER-B':'已汇总两份成果');const a=await h.node('容器甲','甲'),b=await h.node('容器乙','乙'),c=await h.node('容器丙','丙'),d=await h.node('容器丁','丁'),group=await groupOf(h,'甲成果组',[a.id,b.id]),other=await groupOf(h,'乙成果组',[c.id,d.id]);
  for(const instruction of ['生产甲','生产乙','汇总']){const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:task(instruction)});}
  let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const [first,second,consumer]=state.graph.cards;await connect(h,first!.id,group.id,'assistant','group');await connect(h,second!.id,other.id,'assistant','group');await connect(h,group.id,consumer!.id,'group','assistant');await connect(h,other.id,consumer!.id,'group','assistant');const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openSession',{sessionId:consumer!.sessionId});await h.update(await h.settings(opened.assistantId),{task:{...consumer!,upstreamIds:[first!.id,second!.id]}});await h.dispatch('ai.collaboration.startFrom@1',{cardId:consumer!.id});state=await waitForRun(h);
  assert.equal(h.requests.length,3);for(const marker of ['GROUP-PRODUCER-A','GROUP-PRODUCER-B'])assert(h.requests[2]!.messages.some(message=>message.content.includes(marker)));const inputs=state.run!.tasks[consumer!.id]!.inputs;for(const parent of [first,second])assert(inputs.some(source=>source.id===state.run!.tasks[parent!.id]!.outputs[0]!.id));for(const expected of [group,other])assert.deepEqual((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(item=>item.id===expected.id),expected);
});

test('large input groups retain batched complete reads and preserve all existing members',async t=>{
  const h=await harness(t),ids=[];for(let index=0;index<101;index++)ids.push((await h.node('群组资料'+index,'事实'+index)).id);const group=await groupOf(h,'大型输入群组',ids);const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:{...task('处理大型群组'),objectBindings:{version:1,inputGroupIds:[group.id],insertionGroupIds:[]}}});await h.dispatch('ai.collaboration.start@1');const state=await waitForRun(h);assert.equal(Object.values(state.run!.tasks)[0]!.inputs.length,101);assert.deepEqual((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(item=>item.id===group.id),group);const signal=AbortSignal.abort();await assert.rejects(collaborationTextSources(h.context,ids,signal),/abort/u);
});

test('workflow role group creation and membership edits use native canvas plans and remain undoable',async t=>{
  const h=await harness(t),a=await h.node('分组资料甲','原文甲'),b=await h.node('分组资料乙','原文乙'),c=await h.node('分组资料丙','原文丙'),skill=await h.dispatch<AISkillDescriptor>('ai.skills.create@3',{version:3,name:'资料编排',description:'组织流程资料',instructions:'按用户要求分组和修改文字',automation:{version:3,capabilities:['canvas-query','group-create','group-edit','text-replace']}}),signal=new AbortController().signal;
  let prepared:AIPreparedContext={id:'role-group-create',sessionId:'role-group-session',prompt:'请把分组资料甲和分组资料乙创建为一个资料群组。',operation:'general',sources:[],agentOptions:{version:1,mode:'auto',skillIds:[skill.id]},totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  prepared.sessionId=await assistantTools(h.kernel);
  const call=async(name:string,args:unknown)=>{const response=await executeRoleCanvasTool(h.context,prepared,{id:name,name,arguments:JSON.stringify(args)},signal);const state=await h.ask<{reviews:Array<{id:string;status:string}>}>('canvasControl.state@1');const pending=state.reviews.find(review=>review.status==='pending');if(pending)await h.dispatch('canvasControl.apply@1',{id:pending.id});return response;};
  await call('inspect_canvas_objects',{mode:'all'});await call('apply_canvas_operations',{plan:{version:2,actions:[{type:'create-group',ref:'materials',title:'流程资料群组',members:[a.id,b.id]}]}});const group=(await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1')).find(group=>group.title==='流程资料群组')!;assert(group);
  prepared={...prepared,id:'role-group-edit',prompt:'将群组改名并把分组资料丙加入，修改分组资料甲的首字。'};await call('inspect_canvas_objects',{mode:'all'});await call('apply_canvas_operations',{plan:{version:2,actions:[{type:'update-group',id:group.id,title:'已编排的资料',members:[a.id,b.id,c.id]},{type:'update-node',id:a.id,edit:{start:0,deleteCount:1,insert:'新',expectedRevision:a.revision}}]}});assert.equal((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0]!.memberIds.length,3);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:a.id,start:0,length:20})).text,'新文甲');await h.dispatch('history.undo');assert.deepEqual((await h.kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0]!.memberIds,[a.id,b.id]);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:a.id,start:0,length:20})).text,'原文甲');
});

test('assistant output and input classification follows fixed ports rather than which object starts the drag',async t=>{
  const h=await harness(t),input=await h.node('反向拖线输入','INPUT-FIXED-934'),output=await h.node('反向拖线输出','旧成果'),a=await h.node('群组资料一','设定甲'),b=await h.node('群组资料二','设定乙'),c=await h.node('群组目标一','旧甲'),d=await h.node('群组目标二','旧乙'),inputGroup=await groupOf(h,'固定输入群组',[a.id,b.id]),outputGroup=await groupOf(h,'固定输出群组',[c.id,d.id]);const opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(opened.assistantId),{task:task('使用输入事实，写入指定输出')});let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const card=state.graph.cards[0]!;
  // Dragging out from the input, or into the output, preserves the assistant port's meaning.
  await h.dispatch('connection.create',{from:{nodeId:card.id,kind:'assistant',side:'left'},to:{nodeId:input.id,side:'right'}});
  await h.dispatch('connection.create',{from:{nodeId:output.id,side:'left'},to:{nodeId:card.id,kind:'assistant',side:'right'}});
  await h.dispatch('connection.create',{from:{nodeId:card.id,kind:'assistant',side:'left'},to:{nodeId:inputGroup.id,kind:'group',side:'right'},titleRoute:true});
  await h.dispatch('connection.create',{from:{nodeId:outputGroup.id,kind:'group',side:'left'},to:{nodeId:card.id,kind:'assistant',side:'right'}});
  const read=()=>h.ask<AIAssistantConnections>('ai.agent.connections@1',{assistantId:opened.assistantId});
  const assertBindings=async()=>{const view=await read();assert.deepEqual(new Set(view.inputs.items.map(item=>item.id)),new Set([input.id,inputGroup.id]));assert.deepEqual(new Set(view.outputs.items.map(item=>item.id)),new Set([output.id,outputGroup.id]));state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.deepEqual(state.graph.cards[0]!.inputNodeIds,[input.id]);assert.deepEqual(state.graph.cards[0]!.outputNodeIds,[output.id]);assert.equal(state.graph.cards[0]!.objectBindings!.outputGroupId,outputGroup.id);};
  await assertBindings();const initial=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert(initial.connections.filter(edge=>edge.from.nodeId===card.id).every(edge=>edge.from.side==='right'));assert(initial.connections.filter(edge=>edge.to.nodeId===card.id).every(edge=>edge.to.side==='left'));
  for(const x of [-700,1600]){await h.dispatch('ai.collaboration.move@1',{cardId:card.id,x,y:80});await assertBindings();assert.deepEqual((await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections,initial.connections);}
  const line=initial.connections.find(edge=>edge.to.nodeId===output.id)!;await h.dispatch('connection.addJunction',{connections:[{id:line.id,revision:line.revision}],x:500,y:500});await assertBindings();await h.dispatch('history.undo');await assertBindings();await h.dispatch('history.redo');await assertBindings();
  const other=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(other.assistantId),{task:task('另一位助手')});const another=(await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards.find(item=>item.id!==card.id)!,before=h.kernel.history.getState().undoCount;await assert.rejects(h.dispatch('connection.create',{from:{nodeId:card.id,kind:'assistant',side:'right'},to:{nodeId:another.id,kind:'assistant',side:'right'}}),/输出端口.*输入端口/u);assert.equal(h.kernel.history.getState().undoCount,before);
  const book=await parseProject(await serializeProject(await h.ask<ProjectSource>('system.project.source')));const saved=book.document.namespaces.connections!;assert(Object.values(saved).some(value=>(value as {from:{nodeId:string};to:{nodeId:string}}).from.nodeId===card.id&&(value as {to:{nodeId:string}}).to.nodeId===outputGroup.id));
});


async function automation(h:Awaited<ReturnType<typeof harness>>,sessionId:string,enabled:boolean){
 const access=await h.ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId}),state=await h.ask<CollaborationState>('ai.collaboration.state@1');
 return h.dispatch<AIAutomationResult>('ai.agent.toolsAccess.update@2',{sessionId,enabled,expectedAccessRevision:access.revision,expectedGraphRevision:state.graph.revision});
}
test('one automation command synchronizes grants and handoff, rejects stale saves and preserves local-only authority',async t=>{
 const h=await harness(t),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');
 await h.dispatch('ai.collaboration.add@1',{assistantId:opened.assistantId});
 let state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.equal(state.graph.cards[0]!.autoPublish,false);
 const enabled=await automation(h,opened.sessionId,true);state=await h.ask<CollaborationState>('ai.collaboration.state@1');assert.equal(enabled.access.enabled,true);assert.equal(state.graph.cards[0]!.autoPublish,true);assert.equal(state.graph.revision,enabled.graphRevision);
 const before=JSON.stringify(await h.ask('system.personalAssets.get',{key:'assistant-tools-access@1'}));
 await assert.rejects(h.dispatch('ai.agent.toolsAccess.update@2',{sessionId:opened.sessionId,enabled:false,expectedAccessRevision:enabled.access.revision,expectedGraphRevision:state.graph.revision-1}),/画布任务已变化/u);
 await assert.rejects(h.dispatch('ai.agent.toolsAccess.update@2',{sessionId:opened.sessionId,enabled:false,expectedAccessRevision:0,expectedGraphRevision:state.graph.revision}),/开关已变化/u);
 assert.equal(JSON.stringify(await h.ask('system.personalAssets.get',{key:'assistant-tools-access@1'})),before);assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards[0]!.autoPublish,true);
 const off=await automation(h,opened.sessionId,false);assert.equal(off.access.enabled,false);assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards[0]!.autoPublish,false);
 const source=await h.ask<ProjectSource>('system.project.source');assert(!Object.hasOwn(source.document.namespaces,'aiToolsAccess'));assert(!JSON.stringify(source.document.namespaces.aiCollaboration).includes('"enabled"'));
 await h.kernel.plugins.stop('ai-assistant');await h.kernel.plugins.start('ai-assistant');assert.equal((await h.ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId:opened.sessionId})).enabled,false);
});

test('revoking the unified switch during generation holds delivery and keeps downstream waiting until manual publication',async t=>{
 let release:(value:string)=>void=()=>undefined;const pending=new Promise<string>(resolve=>{release=resolve;});let calls=0;
 const h=await harness(t,()=>++calls===1?pending:'下游成果');
 const first=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');await h.update(await h.settings(first.assistantId),{task:task()});
 let state=await h.ask<CollaborationState>('ai.collaboration.state@1');const card=state.graph.cards[0]!;
 const child=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');await h.update(await h.settings(child.assistantId),{task:{...task(),upstreamIds:[card.id]}});await automation(h,first.sessionId,true);
 await h.dispatch('ai.collaboration.start@1');
 try{
  for(let i=0;i<300&&!calls;i++)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(calls,1);
  const access=await h.ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId:first.sessionId});state=await h.ask<CollaborationState>('ai.collaboration.state@1');
  await assert.rejects(h.dispatch('ai.agent.toolsAccess.update@2',{sessionId:first.sessionId,enabled:true,expectedAccessRevision:access.revision,expectedGraphRevision:state.graph.revision}),/执行期间仅可关闭/u);
  await automation(h,first.sessionId,false);release('已保存的上游成果');
  for(let i=0;i<300;i++){state=await h.ask<CollaborationState>('ai.collaboration.state@1');if(state.run?.tasks[card.id]?.status==='review'||state.run?.tasks[card.id]?.status==='failed')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(state.run!.tasks[card.id]!.status,'review',JSON.stringify(state.run!.tasks));assert.equal(calls,1);assert.equal(state.run!.graph.cards.find(c=>c.id===card.id)!.autoPublish,false);
  await h.dispatch('ai.collaboration.publish@1',{runId:state.run!.id,cardId:card.id,attempt:state.run!.tasks[card.id]!.attempt});await waitForRun(h);assert.equal(calls,2);
 }finally{release('已保存的上游成果');}
});

test('a grant enabled before adding a card gives the new card the same automatic handoff setting',async t=>{
 const h=await harness(t),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');await automation(h,opened.sessionId,true);
 await h.dispatch('ai.collaboration.add@1',{assistantId:opened.assistantId});assert.equal((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph.cards[0]!.autoPublish,true);
});


test('a failed document handoff commit restores the prior personal asset without publishing either setting',async t=>{
 const h=await harness(t),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');await h.dispatch('ai.collaboration.add@1',{assistantId:opened.assistantId});
 const before=await h.ask<CollaborationState>('ai.collaboration.state@1'),commit=h.kernel.transactions.commit.bind(h.kernel.transactions);
 const invoked=t.mock.method(h.kernel.router,'invoke');
 const fault=t.mock.method(h.kernel.transactions,'commit',async(...args:Parameters<typeof commit>)=>{if(args[1].type==='ai.agent.toolsAccess.applyHandoff@1')throw new Error('handoff commit failure');return commit(...args);});
 try{
  await assert.rejects(automation(h,opened.sessionId,true),/handoff commit failure/u);
  assert.deepEqual((await h.ask<CollaborationState>('ai.collaboration.state@1')).graph,before.graph);
  assert.equal((await h.ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId:opened.sessionId})).enabled,false);
  const assets=invoked.mock.calls.filter(call=>call.arguments[0]==='system.personalAssets.set').map(call=>(call.arguments[1] as {asset:{text:string}}).asset.text);assert.equal(assets.length,2);assert.deepEqual(JSON.parse(assets[1]!),{version:1,records:{}});
 }finally{fault.mock.restore();invoked.mock.restore();}
});

import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { readAISkillCatalog,readAISkillDetails } from '../src/plugins/ai-assistant/skills-runtime.ts';
import { parseTranscriptMessages } from '../src/plugins/ai-assistant/transcript-presentation.ts';
import { validateGenerateRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIAssistantState } from '../src/protocols/ai-assistant-requests.ts';
import type { AISkillCatalogContributionV2,AISkillDescriptor } from '../src/protocols/ai-skills.ts';
import type { AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import type { CanvasAgentQueryResultV2 } from '../src/protocols/canvas-agent.ts';
import type { CanvasControlState } from '../src/protocols/canvas-control.ts';
import type { ContentSummary } from '../src/protocols/content.ts';

const tool=(name:string,args:unknown):AIGenerateResult=>({text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'call:'+name,name,arguments:JSON.stringify(args)}]});
async function wait<T>(read:()=>Promise<T|undefined>):Promise<T>{
  for(let i=0;i<150;i++){const value=await read();if(value!==undefined)return value;await pause(10);}throw new Error('Expected production task completion');
}
async function harness(t:{after(fn:()=>Promise<void>):void}, generate:(request:AIGenerateRequest)=>Promise<AIGenerateResult>) {
  const provider={manifest:defineManifest('test-agent-provider','测试模型',{providesCapabilities:['ai.generate@1','ai.provider.info@1','ai.provider.catalog@1']}),
    start(context:Parameters<ReturnType<typeof createAIAssistantPlugin>['start']>[0]){
      context.capabilities.provide({key:'ai.provider.info@1',invoke:()=>({id:'fixture',configured:true,label:'fixture',model:'fixture',contextWindowTokens:16000})});
      context.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture',options:[{id:'fixture',configured:true,label:'fixture',model:'fixture',contextWindowTokens:16000,canvasToolCallingSupported:true}]})});
      context.capabilities.provide({key:'ai.generate@1',invoke:async(request:AIGenerateRequest)=>{validateGenerateRequest(request);if(request.usageContext?.purpose==='goal-verification')return {text:JSON.stringify({status:'unknown',findings:[],nextSteps:[]}),provider:'fixture',model:'fixture'};return generate(request);}});
    }};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createGroupsPlugin(),createConnectionsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
  await kernel.start();t.after(async()=>{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);});
  const dispatch=<T=unknown>(name:string,payload?:unknown)=>kernel.router.dispatch<T>(name,payload,'core.test');
  const send=async(prompt:string)=>{
    await dispatch('ai.open');const sessionId=(await kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test')).activeSessionId!;
    let prepared:AIPreparedContext|undefined;const stop=kernel.router.subscribeSignal('core.test','ai.context.ready',e=>{prepared=e.payload as AIPreparedContext;});
    try{await dispatch('ai.context.prepare',{sessionId,prompt,operation:'general',autoStart:false});await wait(async()=>prepared);}
    finally{stop();}
    await dispatch('ai.generation.start',{preparationId:prepared!.id});
    await wait(async()=>{const state=await kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test');const runtime=state.generationRuntimeBySession[sessionId];if(runtime?.state==='error')throw new Error(runtime.message);return state.generationActionBySession[sessionId]?.kind==='repeat'?true:undefined;});
    return {prepared:prepared!,sessionId};
  };
  return {kernel,dispatch,send};
}

test('a current canvas append retains the prior assistant value instead of substituting a number from the target body',async t=>{
  let sends=0;let target='';
  const h=await harness(t,async request=>{
    sends++;
    if(sends===1)return {text:'本轮凭证：LAST-731。',provider:'fixture',model:'fixture'};
    assert.match(JSON.stringify(request.messages),/LAST-731/u);
    return tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'update-node',id:target,append:'LAST-731'}]}});
  });
  target=(await h.dispatch<{id:string}>('node.create',{title:'北站',body:'原编号 Q7K29。'})).id;
  await h.send('先只回答一个核对凭证编号，不改画布。');
  await h.send('在北站正文末尾只追加上一轮查到的凭证编号本身，保留原文。');
  const state=await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test');
  for(const review of state.reviews.filter(r=>r.status==='pending'))await h.dispatch('canvasControl.apply@1',{id:review.id});
  const body=await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target,start:0,length:100});
  assert.equal(body.text,'原编号 Q7K29。LAST-731');
});

test('an uncompiled creation uses one main Agent decision and the owner commits one undoable creation',async t=>{
  let calls=0;
  const h=await harness(t,async request=>{
    calls++;
    assert.match(request.messages[0]!.content,/主 Agent/u);
    assert.ok(request.tools?.some(t=>t.function.name==='run_workspace'));
    assert.ok(!request.tools?.some(t=>t.function.name==='submit_task_breakdown'));
    return tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-node',ref:'receipt',title:'交接单',text:'凭证 FJ-892；交接人：苏木。'}]}});
  });
  const before=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length;
  await h.send('创建一个标题为“交接单”的节点，正文必须逐字为“凭证 FJ-892；交接人：苏木。”');
  assert.equal(calls,1);
  const state=await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test');
  const creation=state.reviews.at(-1)!;assert.equal(creation.status,'applied');
  assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length,before+1);
  const created=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.title==='交接单')!;
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:created.id,start:0,length:100})).text,'凭证 FJ-892；交接人：苏木。');
  await h.dispatch('history.undo');assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length,before);
});

test('a creation with absolute geometry recovers distinct schema and JSON errors without losing node and source edge',async t=>{
  let calls=0,source='',other='';
  const h=await harness(t,async()=>{
    calls++;
    if(calls===1)return tool('query_canvas',{mode:'all'});
    if(calls===2)return {provider:'fixture',model:'fixture',text:'',toolCalls:[{id:'read-a',name:'read_canvas',arguments:JSON.stringify({id:source})},{id:'read-b',name:'read_canvas',arguments:JSON.stringify({id:other})}]};
    const actions=[{type:'create-node',ref:'handover',title:'交接岚',text:'HX-581',x:1200,y:500},
      {type:'create-connection',ref:'c1',from:'handover',to:source,line:'solid',label:'原始来源'}];
    const result=tool('propose_canvas_plan',{plan:{version:1,actions},...(calls===3?{focusIds:[source],answer:'已读取较小余额来源'}:{})});
    if(calls===4)result.toolCalls![0]!.arguments+='}';
    return result;
  });
  source=(await h.dispatch<{id:string}>('node.create',{title:'东岚',body:'登记凭证 HX-581；余额 41。'})).id;
  other=(await h.dispatch<{id:string}>('node.create',{title:'西岚',body:'登记凭证 PV-426；余额 83。'})).id;
  await h.send('读取两张来源卡，取较小余额的凭证编号，写入新建的“交接岚”，正文只写该编号。新卡位置必须为横坐标1200、纵坐标500；从新卡向较小余额来源卡连一条实线，标签“原始来源”。既有卡片及其位置保持不变。');
  assert.equal(calls,5);
  const review=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.at(-1)!;
  if(review.status==='pending')await h.dispatch('canvasControl.apply@1',{id:review.id});
  const node=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.title==='交接岚')!;
  assert.equal(node.x,1200);assert.equal(node.y,500);
});

test('the extra unexecuted-argument correction is bounded and cannot loop distinct invalid plans into a write',async t=>{
  let calls=0;
  const h=await harness(t,async()=>tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-node',ref:'x',title:'不得创建'}]},answer:'非法顶层字段'+(++calls)}));
  const before=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length;
  await assert.rejects(h.send('创建一个标题为“不得创建”的节点，正文必须逐字为“闭环校验”'),/连续两轮没有提供新证据/u);
  assert.equal(calls,3);assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length,before);
});

test('a real tool validation failure returns to the same Agent and fresh lookup corrects it before any write',async t=>{
  let calls=0;let moving='';let anchor='';
  const h=await harness(t,async request=>{
    calls++;
    if(calls===1)return tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'update-node',id:'guessed',x:1,y:2}]}});
    if(calls===2){assert.match(request.messages.at(-1)!.content,/尚未查询/u);return tool('query_canvas',{mode:'all'});}
    assert.match(JSON.stringify(request.messages),new RegExp(moving));
    return tool('propose_canvas_plan',{plan:{version:1,actions:[]},placements:[{nodeId:moving,anchorId:anchor,side:'below',gap:35}]});
  });
  moving=(await h.dispatch<{id:string}>('node.create',{title:'北站',body:'裂开的铜片',x:0,y:0})).id;
  anchor=(await h.dispatch<{id:string}>('node.create',{title:'南站',body:'守钟人',x:800,y:100})).id;
  await h.send('把写着裂开铜片的卡移到守钟人的卡下方，边缘间距35像素。');
  assert.equal(calls,3);
  const pending=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.find(r=>r.status==='pending')!;
  await h.dispatch('canvasControl.apply@1',{id:pending.id});
  const nodes=await h.kernel.capabilities.request<ContentSummary[]>('content.summariesById@1',{nodeIds:[moving,anchor]});
  const a=nodes.find(n=>n.id===moving)!;const b=nodes.find(n=>n.id===anchor)!;assert.equal(a.y-b.y-b.height,35);
});

test('quoted append instructions never become body text and a line append preserves the exact original',async t=>{
  const h=await harness(t,async()=>{throw new Error('This fully bound literal append needs no model');});
  const {id}=await h.dispatch<{id:string}>('node.create',{title:'北站',body:'原文 G5。'});
  await h.send('在北站卡片正文末尾追加一行“验收号 ZP-621”，保留原文。');
  const pending=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.find(r=>r.status==='pending')!;
  await h.dispatch('canvasControl.apply@1',{id:pending.id});
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start:0,length:100})).text,'原文 G5。\n验收号 ZP-621');
});

test('versioned search locators reach a distant body range without exporting the whole body or changing v1',async t=>{
  const h=await harness(t,async()=>{throw new Error('no model required');});
  const text='普通记录。\n'.repeat(4000)+'漏水阀门 LK-958。\n'+'普通记录。\n'.repeat(4000);
  const {id}=await h.dispatch<{id:string}>('node.create',{title:'巡检长文',body:text});
  const admission={preparationId:'locator-test',sessionId:'synthetic',prompt:'查询漏水阀门',query:{mode:'search' as const,query:'漏水'}};
  const v1=await h.kernel.capabilities.request<CanvasAgentQueryResultV2>('canvasControl.agentQuery@1',admission);
  assert.equal(v1.matches,undefined);
  const v2=await h.kernel.capabilities.request<CanvasAgentQueryResultV2>('canvasControl.agentQuery@2',admission);
  const match=v2.matches?.find(m=>m.id===id);assert.ok(match);assert.ok(match.start>20000);
  assert.ok(JSON.stringify(v2).length<4000);assert.doesNotMatch(JSON.stringify(v2),/LK-958/u);
  const read=await h.kernel.capabilities.request<{text:string}>('canvasControl.agentRead@1',{...admission,id,start:match.start,length:match.length});assert.match(read.text,/LK-958/u);
  const copper=(await h.dispatch<{id:string}>('node.create',{title:'铜片卡',body:'裂开的铜片编号 Q7K29。'})).id;
  const phrase=await h.kernel.capabilities.request<CanvasAgentQueryResultV2>('canvasControl.agentQuery@2',{...admission,query:{mode:'search',query:'裂开铜片'}});
  assert.ok(phrase.matches?.some(hit=>hit.id===copper));
  await h.kernel.plugins.stop('canvas-control');
  await assert.rejects(h.kernel.capabilities.request('canvasControl.agentQuery@2',admission));
});

test('live grader parses assistant messages separately from the random facts in the user question',()=>{
  const messages=parseTranscriptMessages('[用户 · 1]\n识别码 TEST-991，问候一下。\n\n[助手 · 2]\n你好。',2,new Map());
  assert.equal(messages.filter(m=>m.role==='assistant').map(m=>m.text).join('\n'),'你好。');
});

test('a mixed submission is rejected as one batch and anchored replacement corrects a character change without guessed offsets',async t=>{
  let id='';let calls=0;
  const original='标识 🧭：裂开的铜片编号 Q7K29。';
  const h=await harness(t,async request=>{
    calls++;
    if(calls===1)return {...tool('read_canvas',{id}),toolCalls:[...tool('read_canvas',{id}).toolCalls!,...tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'delete',ids:[id]}]}}).toolCalls!]};
    if(calls===2){assert.match(request.messages.at(-1)!.content,/所有调用均未执行/u);return tool('read_canvas',{id});}
    return tool('replace_canvas_text',{id,oldText:'Q7K29',newText:'Q7K30',expectedRevision:1});
  });
  id=(await h.dispatch<{id:string}>('node.create',{title:'北站',body:original})).id;
  await h.send('将北站正文中的Q7K29改为Q7K30，其他文字不变。');
  const pending=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.find(r=>r.status==='pending')!;
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start:0,length:100})).text,original);
  await h.dispatch('canvasControl.apply@1',{id:pending.id});
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start:0,length:100})).text,original.replace('Q7K29','Q7K30'));
  assert.equal(calls,3);await h.dispatch('history.undo');
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start:0,length:100})).text,original);
});

test('imported skill versions are metadata-first, revision-pinned, workspace-only and removable without touching memory or canvas history',async t=>{
  const h=await harness(t,async()=>{throw new Error('Installing a skill makes no model call');});
  const assistant=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');
  const before=h.kernel.store.snapshot().document;const history=h.kernel.history.getState().undoCount;
  const markdown='---\nname: check-ledger\ndescription: 核对账目及差额。\nversion: 1.0.0\n---\n先查证原始账目。SKILL-SENTINEL-871，不猜测金额。';
  const installed=await h.dispatch<AISkillDescriptor>('ai.skills.import@3',{version:3,markdown,files:[]});
  assert.equal(installed.revision,1);
  const catalogs=await h.kernel.capabilities.requestAll<AISkillCatalogContributionV2>('ai.skills.catalog@2');
  assert.ok(catalogs.some(c=>c.skills.some(s=>s.id==='check-ledger')));assert.doesNotMatch(JSON.stringify(catalogs),/SKILL-SENTINEL/u);
  const context={capabilities:testCapabilities(h.kernel.capabilities)} as unknown as PluginContext;const read=await readAISkillDetails(context,(await readAISkillCatalog(context)).find(s=>s.id==='check-ledger')!,new AbortController().signal);assert.match(read.instructions!,/SKILL-SENTINEL/u);
  await assert.rejects(h.dispatch('ai.skills.import@3',{version:3,markdown,files:[]}),/修订/u);
  const updated=await h.dispatch<AISkillDescriptor>('ai.skills.import@3',{version:3,markdown:markdown.replace('1.0.0','1.1.0'),expectedRevision:1,files:[]});assert.equal(updated.revision,2);
  await assert.rejects(h.kernel.capabilities.request('ai.skills.read@1',{version:1,id:'check-ledger',expectedRevision:1}),/修订/u);
  await assert.rejects(h.dispatch('ai.skills.import@3',{version:3,markdown,expectedRevision:1,files:[]}),/修订/u);
  await h.dispatch('ai.agent.options.update@1',{version:1,assistantId:assistant.assistantId,mode:'deep',skillIds:['check-ledger']});
  await h.dispatch('ai.skills.remove@2',{version:1,id:'check-ledger',expectedRevision:2});
  assert.deepEqual((await h.kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test')).assistants.find(a=>a.id===assistant.assistantId)!.agentOptions?.skillIds,[]);
  const reinstalled=await h.dispatch<AISkillDescriptor>('ai.skills.import@3',{version:3,markdown,files:[]});assert.equal(reinstalled.revision,4);
  assert.deepEqual(h.kernel.store.snapshot().document,before);assert.equal(h.kernel.history.getState().undoCount,history);
  await h.kernel.plugins.stop('ai-assistant');await h.kernel.plugins.start('ai-assistant');
  const restored=await readAISkillDetails(context,(await readAISkillCatalog(context)).find(s=>s.id==='check-ledger')!,new AbortController().signal);assert.match(restored.instructions!,/SKILL-SENTINEL/u);
  await assert.rejects(h.dispatch('ai.skills.import@3',{version:3,markdown:markdown.replace('check-ledger','evidence-review'),files:[]}),/内置/u);
  await assert.rejects(h.dispatch('ai.skills.import@3',{version:3,markdown:markdown.replace('version: 1.0.0','danger: !!js/function function() {}'),files:[]}),/YAML|标签/u);
});

test('a malformed JSON tool envelope is corrected in the same task without executing the malformed input',async t=>{
  let calls=0;
  const h=await harness(t,async request=>{
    calls++;
    if(calls===1)return {text:'{"canvas_tool":{"name":17,"arguments":{}}}',provider:'fixture',model:'fixture'};
    assert.match(request.messages.at(-1)!.content,/没有执行任何调用/u);
    return tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-node',ref:'x',title:'交接单',text:'凭证 FJ-892；交接人：苏木。'}]}});
  });
  await h.send('创建一个标题为“交接单”的节点，正文必须逐字为“凭证 FJ-892；交接人：苏木。”');
  assert.equal(calls,2);assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).filter(n=>n.title==='交接单').length,1);
});

test('redundant permission questions return as actionable feedback while the original owner review remains required',async t=>{
  let moving='';let anchor='';let calls=0;
  const h=await harness(t,async request=>{
    calls++;
    if(calls===1)return tool('query_canvas',{mode:'all'});
    if(calls===2)return tool('propose_canvas_plan',{plan:{version:1,actions:[],answer:'请确认是否将北站移到南站下方？'},clarification:true,focusIds:[moving,anchor]});
    assert.match(request.messages.at(-1)!.content,/无需重复询问/u);
    return tool('propose_canvas_plan',{plan:{version:1,actions:[]},placements:[{nodeId:moving,anchorId:anchor,side:'below',gap:35}]});
  });
  moving=(await h.dispatch<{id:string}>('node.create',{title:'北站',body:'铜片',x:0,y:0})).id;
  anchor=(await h.dispatch<{id:string}>('node.create',{title:'南站',body:'守钟人',x:800,y:100})).id;
  await h.send('把写着裂开铜片的卡移到守钟人的卡下方，边缘间距35像素。');
  assert.equal(calls,3);const pending=(await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test')).reviews.find(r=>r.status==='pending')!;assert.ok(pending);
  assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summariesById@1',{nodeIds:[moving]}))[0]!.y,0);
});

test('an unsupported placement of a new ref explains how to repair while preserving the requested connection',async t=>{
  let source='';let calls=0;
  const actions=()=>[{type:'create-node',ref:'summary',title:'汇总卡',text:'已交接 UV-317'},{type:'create-connection',ref:'link',from:source,to:'summary',line:'solid'}];
  const h=await harness(t,async request=>{
    calls++;
    if(calls===1)return tool('query_canvas',{mode:'all'});
    if(calls===2)return tool('propose_canvas_plan',{plan:{version:1,actions:actions()},placements:[{nodeId:'summary',anchorId:source,side:'right',gap:120}]});
    assert.match(request.messages.at(-1)!.content,/不能使用本轮新建 ref/u);
    return tool('propose_canvas_plan',{plan:{version:1,actions:actions()}});
  });
  source=(await h.dispatch<{id:string}>('node.create',{title:'北站',body:'原文'})).id;
  await h.send('创建“汇总卡”，正文为“已交接 UV-317”，并从北站连接到新建的汇总卡。保留原来的北站。');
  const state=await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test');
  assert.equal(calls,3);assert.equal(state.reviews.at(-1)!.actions.length,2);
});

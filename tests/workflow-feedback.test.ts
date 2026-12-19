import { updateCurrentSkill } from './helpers/current-skill-writes.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { AIAgentContext } from '../src/plugins/ai-assistant/agent-context.ts';
import { prepareAgentSkills } from '../src/plugins/ai-assistant/agent-skills.ts';
import { runReadOnlyAgent } from '../src/plugins/ai-assistant/agent-utility-tools.ts';
import { isWorkflowCoordinatorConversation,workflowReceiptRequirements } from '../src/plugins/ai-assistant/collaboration-manager.ts';
import { COLLABORATION_TOOLS,executeCollaborationTool } from '../src/plugins/ai-assistant/collaboration-tools.ts';
import { readAISkillCatalog,readAISkillDetails } from '../src/plugins/ai-assistant/skills-runtime.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import { validateGenerateRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import { assistantTools } from './fixtures/assistant-tools.ts';
import { workflowHarness,workflowTask } from './helpers/workflow-harness.ts';

const signal=new AbortController().signal;
const result=(text:string):AIGenerateResult=>({text,provider:'fixture',model:'fixture',finishReason:'stop',usage:{inputTokens:20,outputTokens:10}});
const tool=(name:string,args:unknown)=>result(JSON.stringify({agent_tool:{name,arguments:args}}));
const prepared=(sessionId:string,prompt:string):AIPreparedContext=>({id:'feedback-fixture',sessionId,prompt,operation:'general',sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000,contextBudget:{modelContextWindowTokens:16000,evidenceCharacterLimit:8000,evidenceTokenLimit:4000}});
const request:AIGenerateRequest={messages:[{role:'system',content:'使用真实工具完成要求。'},{role:'user',content:'保留用户原要求。'}],tools:COLLABORATION_TOOLS,agentToolTransport:'json',maxOutputTokens:2048,temperature:0};
async function harness(t:{after(fn:()=>Promise<void>):void}){
  const h=await workflowHarness();t.after(h.stop);
  const {sessionId}=await h.dispatch<{sessionId:string}>('ai.assistant.openNew');await assistantTools(h.kernel,sessionId);
  const context={capabilities:testCapabilities(h.kernel.capabilities),queries:{ask:h.ask},commands:{dispatch:h.dispatch},signals:{emit(){}},diagnostics:{warn(){}}} as unknown as PluginContext;
  return {...h,sessionId,context};
}
const memory=async()=>{throw new Error('不应读取记忆');};

test('the manager sees the configured execution budget before any run exists',async t=>{
  const h=await harness(t),response=await executeCollaborationTool(h.context,prepared(h.sessionId,'创建流程'),{id:'read-policy',name:'read_collaboration',arguments:'{}'},signal);
  const value=JSON.parse(response.content);
  assert.equal(value.result.executionPolicy.policy.maxTokens,300000);
  assert.equal(value.result.executionPolicy.policy.maxRequests,120);
  assert.equal(value.result.budget,undefined);
});

test('workflow operation requirements distinguish discussion, configure-only and contextual start',()=>{
  assert.deepEqual(workflowReceiptRequirements('创建一本2万字小说的流程'),['plan']);
  assert.deepEqual(workflowReceiptRequirements('启动'),['control:start']);
  assert.deepEqual(workflowReceiptRequirements('创建写作流程并立即启动'),['plan','control:start']);
  assert.deepEqual(workflowReceiptRequirements('创建流程，先不要启动'),['plan']);
  assert.deepEqual(workflowReceiptRequirements('只讨论如何设计小说流程，不要实际操作'),[]);
  assert.deepEqual(workflowReceiptRequirements('只回答：什么是自动流程'),[]);
  assert.deepEqual(workflowReceiptRequirements('只说明已经建立的流程，不要修改或运行'),[]);
  assert.deepEqual(workflowReceiptRequirements('写一段主人公启动飞船的故事'),[]);
  const manager={version:1 as const,mode:'auto' as const,skillIds:['collaboration-manager']};
  assert.equal(isWorkflowCoordinatorConversation(manager,'写一个2万字的小说'),true);
  assert.deepEqual(workflowReceiptRequirements('写一个2万字的小说'),[]);
  assert.equal(isWorkflowCoordinatorConversation({...manager,skillIds:['builtin/prose-writing']},'写一个2万字的小说'),false);
  assert.equal(isWorkflowCoordinatorConversation(manager,'你好'),true);
  assert.equal(isWorkflowCoordinatorConversation(manager,'只讨论小说写作，不要运行'),true);
});

test('native and JSON step requests retain authorized deferred definitions and the original input when reserves shrink',async t=>{
  const h=await harness(t);
  for(const native of [true,false]){
    const p=prepared(h.sessionId,'创建一本2万字小说的流程');
    const initial={...request,tools:undefined,agentToolTransport:native?undefined:'json' as const,maxOutputTokens:8192,messages:[{role:'system' as const,content:'现有规则保持。'},{role:'user' as const,content:'原始任务资料。'.repeat(650)}]};
    const built=await prepareAgentSkills(h.context,p,initial,native,signal);
    if(!native)assert.equal(built.agentToolTransport,'json');
    assert.ok(turnAssembly(p).onDemandTools?.available.some(t=>t.function.name==='plan_collaboration'));
    assert.ok(native?!built.tools?.some(t=>t.function.name==='plan_collaboration'):!JSON.parse(built.messages.find(m=>m.content.startsWith('协作工具协议'))!.content.split('\n').slice(1).join('\n')).tools.some((t:{function:{name:string}})=>t.function.name==='plan_collaboration'));
    assert.ok(built.maxOutputTokens>=1024&&built.maxOutputTokens<=8192);
    const transcript=new AIAgentContext(built,undefined,true,true),first=transcript.assemble(signal,16000);validateGenerateRequest(first);
    assert.ok(transcript.inputTokens()+first.maxOutputTokens+512<=16000);
    assert.ok(first.messages.some(m=>m.content===initial.messages[1]!.content));
  }
});

test('automation that cannot fit fails explicitly rather than silently removing all flow tools',async t=>{
  const h=await harness(t),p=prepared(h.sessionId,'创建小说流程');p.contextBudget!.modelContextWindowTokens=2000;
  await assert.rejects(prepareAgentSkills(h.context,p,{...request,tools:undefined,maxOutputTokens:8192},true,signal),/流程工具.*上下文预算/u);
  assert.equal((await h.state()).graph.cards.length,0);assert.equal(h.requests.length,0);
});

test('a model assurance is corrected into actual configuration, then a separate start runs the saved graph',async t=>{
  const h=await harness(t);let calls=0;
  const p=prepared(h.sessionId,'创建一本2万字小说的流程');
  const configured=await runReadOnlyAgent(h.context,p,request,undefined,async current=>{
    calls++;if(calls===1)return result('已为您规划好了完整写作流程。');
    if(calls===2){assert.match(current.messages.at(-1)!.content,/不是执行回执/u);return tool('read_collaboration',{});}
    if(calls===3)return tool('plan_collaboration',{version:1,expectedRevision:(await h.state()).graph.revision,concurrency:2,tasks:[workflowTask('大纲'),workflowTask('正文',['大纲'])]});
    return result('已配置，尚未启动。');
  },memory,signal);
  assert.match(configured.result.text,/已配置/u);assert.equal((await h.state()).graph.cards.length,2);assert.equal(h.requests.length,0);
  let starts=0;
  const started=await runReadOnlyAgent(h.context,prepared(h.sessionId,'启动'),request,undefined,async()=>++starts===1?result('已提交后台启动指令，正在运行。'):tool('control_collaboration',{action:'start'}),memory,signal);
  assert.match(started.result.text,/已提交后台协作执行/u);
  const final=await h.wait(s=>s.run?.state==='completed');assert.ok(final.run?.automation);assert.equal(h.requests.length,2);
});

test('repeated unsupported success claims stop with an actionable failure and no phantom run',async t=>{
  const h=await harness(t);let calls=0;
  await assert.rejects(runReadOnlyAgent(h.context,prepared(h.sessionId,'创建写小说流程'),request,undefined,async()=>{calls++;return result('已规划完成，请发送启动。');},memory,signal),/没有收到建立或修改流程的真实执行回执/u);
  assert.equal(calls,2);assert.equal((await h.state()).graph.cards.length,0);assert.equal((await h.state()).run,undefined);
});

test('an ungranted workflow request fails before generation and read-only discussion remains a single answer',async t=>{
  const h=await harness(t);let calls=0;
  await assert.rejects(runReadOnlyAgent(h.context,prepared(h.sessionId,'启动'),{...request,tools:undefined},undefined,async()=>{calls++;return result('已启动');},memory,signal),/没有可用的流程工具/u);
  assert.equal(calls,0);
  const answer=await runReadOnlyAgent(h.context,prepared(h.sessionId,'只讨论如何创建小说流程，不要执行'),request,undefined,async()=>{calls++;return result('可以按目标拆分任务。');},memory,signal);
  assert.equal(calls,1);assert.match(answer.result.text,/拆分任务/u);assert.equal((await h.state()).run,undefined);
});

test('create-and-start cannot start an existing graph before the requested new plan has a receipt',async t=>{
  const h=await harness(t);await h.plan([workflowTask('旧任务')]);let calls=0;
  await assert.rejects(runReadOnlyAgent(h.context,prepared(h.sessionId,'创建小说流程并启动'),request,undefined,async()=>{calls++;return calls===1?tool('control_collaboration',{action:'start'}):result('已经启动了。');},memory,signal),/没有收到.*真实执行回执/u);
  assert.equal(h.requests.length,0);assert.equal((await h.state()).run,undefined);
});

test('coordinator operating rules load from its editable skill resources and never become system planning instructions',async t=>{
  const h=await harness(t),manager=(await readAISkillCatalog(h.context)).find(skill=>skill.id==='collaboration-manager')!;
  assert.equal(manager.revision,7);
  await assert.rejects(readAISkillDetails(h.context,{...manager,revision:6},signal),/修订/u);
  const details=await readAISkillDetails(h.context,manager,signal);assert.match(details.instructions!,/configuration.md/u);
  assert(!details.instructions!.includes('# 长成果流程配置'));assert(!details.instructions!.includes('# 运行与恢复'));
  const p=prepared(h.sessionId,'写一个2万字的小说');p.agentOptions={version:1,mode:'auto',skillIds:[manager.id]};
  const built=await prepareAgentSkills(h.context,p,{...request,tools:undefined,maxOutputTokens:8192},false,signal);
  assert.ok(built.messages.some(m=>m.content.includes('<skill-instructions>')&&m.content.includes('按用户交办的总目标')));
  assert.ok(!built.messages.some(m=>m.role==='system'&&m.content.includes('按用户交办的总目标')));
  const active=new AIAgentContext(built,undefined,true);active.syncSkills(turnAssembly(p).skills!.loaded);active.assemble(signal,16000);
  assert.ok(isWorkflowCoordinatorConversation(p.agentOptions,p.prompt));
  const edited='用户自己的经理规则：本次先比较分工，等待用户选定，不自动执行。';
  await updateCurrentSkill(h,{id:manager.id,expectedRevision:manager.revision,name:manager.name,description:manager.description,instructions:edited});
  const refreshed=(await readAISkillCatalog(h.context)).find(skill=>skill.id===manager.id)!;
  assert.match((await readAISkillDetails(h.context,refreshed,signal)).instructions!,/用户自己的经理规则/u);
  const custom=await prepareAgentSkills(h.context,p,{...request,tools:undefined},false,signal);
  assert.ok(JSON.stringify(custom.messages).includes(edited));assert.ok(!JSON.stringify(custom.messages).includes('已有卡优先'));
});

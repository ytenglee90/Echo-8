import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import type { AIChatToolCall, AIGenerateRequest, AIGenerateResult, AIPreparedContext } from '../src/protocols/ai.ts';
import { AIAgentContext, switchAgentToJSON } from '../src/plugins/ai-assistant/agent-context.ts';
import { AGENT_TASK_TOOLS } from '../src/plugins/ai-assistant/agent-task-tools.ts';
import { runAIAgent } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { AIWorkflowBudget } from '../src/plugins/ai-assistant/workflow-budget.ts';
import { validateGenerateRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import {agentInputBudget,cacheAgentInputBudget,inheritAgentInputBudget} from '../src/plugins/ai-assistant/agent-input-budget.ts';

const signal = new AbortController().signal;
const call = (name: string, args: unknown, id = name): AIChatToolCall => ({ id, name, arguments: JSON.stringify(args) });
const response = (c: AIChatToolCall, native = true): AIGenerateResult => ({ provider: 'fixture', model: 'fixture', text: native ? '' : JSON.stringify({ agent_tool: { name: c.name, arguments: JSON.parse(c.arguments) } }), ...native ? { toolCalls: [c] } : {} });
const tools = (count: number) => Array.from({ length: count }, (_, i) => ({ type: 'function' as const, function: { name: 'fixture_' + i, description: '已准入工具' + i, parameters: { type: 'object', properties: {} } } }));
const request = (native = true): AIGenerateRequest => ({ messages: [{ role: 'system', content: '保留全部应用规则。' }, { role: 'user', content: '搭建流程并保留实际执行回执，不重复写入。' }], maxOutputTokens: 2048, temperature: 0, ...native ? { tools: tools(1) } : { agentToolTransport: 'json' } });
const fits = (context: AIAgentContext, window = 8000) => {
  const current = context.assemble(signal, window);
  validateGenerateRequest(current);
  assert.ok(context.inputTokens() + current.maxOutputTokens + 512 <= window);
  assert.ok(current.maxOutputTokens >= 1024);
  for (const message of current.messages) for (const c of message.toolCalls ?? []) assert.equal(current.messages.filter(m => m.toolCallId === c.id).length, 1);
  return current;
};

for(const native of [true,false])test(`stepwise ${native?'native':'JSON'} selection retires old definitions and admits receipt recovery only when actually archived`,()=>{
  const initial=request(native),context=new AIAgentContext(initial,undefined,true,true),firstTool=tools(1)[0]!,nextTool={...firstTool,function:{...firstTool.function,name:'next_step'}};
  context.selectTools([firstTool]);let sent=context.assemble(signal,8000);
  if(native)assert.deepEqual(sent.tools!.map(t=>t.function.name),['fixture_0']);else assert(!JSON.stringify(sent.messages).includes('read_tool_result'));
  const plan=call('update_task_plan',{steps:[{description:'核对实际流程',status:'pending'}]});
  assert.match(JSON.parse(context.executeTaskTool(plan).message.content).error,/当前步骤未加载/u);assert.equal(context.plan,undefined);
  context.selectTools([AGENT_TASK_TOOLS[0]!]);context.assemble(signal,8000);assert.equal(context.executeTaskTool(plan).progress,true);assert.equal(context.plan!.length,1);
  context.selectTools([firstTool]);sent=context.assemble(signal,8000);assert.match(JSON.parse(context.executeTaskTool(plan).message.content).error,/当前步骤未加载/u);
  context.observeUsage(sent,{text:'',provider:'fixture',model:'fixture',usage:{inputTokens:1,outputTokens:1}});assert.equal(context.inputTokens(),1);
  const c=call('fixture_0',{});context.recordTools(response(c,native),[c],[{role:'tool',toolCallId:c.id,content:'LARGE_OWNER_RECEIPT_684'+'甲'.repeat(20000)}]);
  fits(context);assert(context.compactions>0);
  context.selectTools([nextTool]);sent=fits(context);
  const offered=native?sent.tools!:JSON.parse(sent.messages.find(m=>m.content.startsWith('协作工具协议'))!.content.split('\n').slice(1).join('\n')).tools;
  assert(offered.some((t:{function:{name:string}})=>t.function.name==='read_tool_result'));assert(offered.some((t:{function:{name:string}})=>t.function.name==='next_step'));assert(!offered.some((t:{function:{name:string}})=>t.function.name==='fixture_0'));assert(context.inputTokens()>1);
  if(native){switchAgentToJSON(sent);context.adoptTransport(sent);sent=fits(context);assert(!sent.messages.some(m=>m.content.startsWith('当前可用工具参数：')));}
  const read=call('read_tool_result',{receiptId:'receipt-1',start:0,length:30});assert.match(JSON.parse(context.executeTaskTool(read,response(read,false)).message.content).content,/LARGE_OWNER_RECEIPT_684/u);
});

for(const native of [true,false])test(`late ${native?'native':'JSON'} tool discovery retains exact receipts and one pinned definition catalog through later compaction`,()=>{
  const initial={...request(native),...native?{tools:tools(14)}:{}},context=new AIAgentContext(initial,undefined,true);
  const c=call('fixture_0',{}),receipt='ALREADY_APPLIED_ONCE';
  context.recordTools(response(c,native),[c],[{role:'tool',toolCallId:c.id,content:receipt}]);
  const extra=(name:string)=>({type:'function' as const,function:{name,description:'按需加载的参数',parameters:{type:'object',properties:{}}}});
  context.syncTools([extra('late_read')]); // 14 initial + 2 receipt tools + 1 late definition switches native transport safely.
  let current=fits(context);assert.equal(current.tools,undefined);assert.equal(current.agentToolTransport,'json');assert.match(JSON.stringify(current.messages),/late_read/u);assert.match(JSON.stringify(current.messages),/ALREADY_APPLIED_ONCE/u);
  context.syncTools([extra('late_read'),extra('late_update')]);current=fits(context);
  context.syncTools([extra('late_read'),extra('late_update')]);assert.equal(current.messages.filter(m=>m.content.startsWith('本轮按需加载的工具参数')).length,1);
  for(let index=0;index<34;index++){const next=call('late_read',{index},'read-'+index);context.recordTools(response(next,false),[next],[{role:'tool',toolCallId:next.id,content:'有界只读记录'+index}]);}
  current=fits(context);assert.match(JSON.stringify(current.messages),/late_update/u);assert.equal(current.messages.filter(m=>m.content.startsWith('本轮按需加载的工具参数')).length,1);assert(context.compactions>0);
  const read=call('read_tool_result',{receiptId:'receipt-1',start:0,length:1000});assert.equal(JSON.parse(context.executeTaskTool(read,response(read,false)).message.content).content,receipt);
});

test('only explicit host metadata copies inherit exact input evidence; input or source mutations invalidate it',()=>{
  const source=request(false);source.messages.push({role:'user',content:'计量原文'.repeat(500)});cacheAgentInputBudget(source,50);
  const guarded={...source,dispatchGuard:{version:1 as const,beforeSend:async()=>undefined}};
  assert(agentInputBudget(guarded)>50);inheritAgentInputBudget(source,guarded);assert.equal(agentInputBudget(guarded),50);
  const retry={...guarded,usageContext:{taskId:'same-task',sessionId:'same-session',purpose:'retry' as const}};
  inheritAgentInputBudget(guarded,retry);assert.equal(agentInputBudget(retry),50);
  for(const changed of [{...source,providerId:'another-provider'},{...source,messages:[...source.messages,{role:'user' as const,content:'新资料'}]},{...source,webSearch:true}]){
    inheritAgentInputBudget(source,changed);assert(agentInputBudget(changed)>50);
  }
  source.messages.push({role:'user',content:'来源自身已变化'});const stale={...source};inheritAgentInputBudget(source,stale);assert(agentInputBudget(stale)>50);assert(agentInputBudget(guarded)>50);
});

for(const native of [false,true])test(`an oversized executed ${native?'native':'JSON'} plan retires as one exchange and its exact receipt remains readable`,()=>{
  const initial=request(native),context=new AIAgentContext(initial,undefined,true),c=call('fixture_0',{instruction:'真实完整配置与不可截断参数。'.repeat(1500)}),owner='OWNER_PLAN_COMMITTED_391';
  context.recordTools(response(c,native),[c],[{role:'tool',toolCallId:c.id,content:owner}]);
  const next=fits(context);assert.match(JSON.stringify(next.messages),/receipt-1/u);assert.doesNotMatch(JSON.stringify(next.messages),/真实完整配置与不可截断参数/u);assert.equal(next.messages.find(message=>message.content===initial.messages[1]!.content)?.content,initial.messages[1]!.content);
  const read=call('read_tool_result',{receiptId:'receipt-1',start:0,length:1000});const actual=context.executeTaskTool(read,response(read,native));assert.equal(JSON.parse(actual.message.content).content,owner);
});

test('only positive actual input usage calibrates the same provider context and new messages retain conservative charging',()=>{
  const initial={...request(false),providerId:'measured',messages:[{role:'user' as const,content:'真实输入'.repeat(500)}]},context=new AIAgentContext(initial,undefined,true);
  const sent=context.assemble(signal,8000),estimated=context.inputTokens();
  context.observeUsage(sent,{provider:'fixture',model:'fixture',text:'实际回执',usage:{inputTokens:500,outputTokens:20}});
  assert.equal(context.inputTokens(),500);context.appendMessages([{role:'user',content:'新加入的完整真实结果。'.repeat(100)}]);assert(context.inputTokens()>500);
  const before=context.inputTokens();context.observeUsage(context.assemble(signal,8000),{provider:'fixture',model:'fixture',text:'',usage:{inputTokens:1,inputEstimated:true}});assert.equal(context.inputTokens(),before);
  context.observeUsage(context.assemble(signal,8000),{provider:'fixture',model:'fixture',text:'',usage:{inputTokens:0}});assert.equal(context.inputTokens(),before);
  context.adoptTransport({...context.assemble(signal,8000),providerId:'changed-provider'});assert(context.inputTokens()>500);assert(estimated>500);
});

test('calibrated context proof stays local to the exact request and invalidates after content or provider changes',()=>{
  const context=new AIAgentContext({...request(false),providerId:'same'},undefined,true),sent=context.assemble(signal,8000);
  context.observeUsage(sent,{provider:'fixture',model:'fixture',text:'receipt',usage:{inputTokens:50,outputTokens:1}});
  const measured=context.assemble(signal,8000);assert.equal(agentInputBudget(measured),50);
  assert(!JSON.stringify(measured).includes('projection'));assert(!JSON.stringify(measured).includes('reportedInput'));
  assert(agentInputBudget({...measured})>50);
  measured.messages.push({role:'user',content:'未经同一请求计数的新原文。'.repeat(100)});assert(agentInputBudget(measured)>50);
});

for (const count of [15, 16]) test(`${count} admitted tools retain bounded context and exact history recovery within the native tool limit`, () => {
  const context = new AIAgentContext({ ...request(), tools: tools(count) }, undefined, true);
  const first = fits(context);
  assert.equal(first.agentToolTransport, 'json');
  assert.equal(first.tools, undefined);
  assert.match(JSON.stringify(first.messages), /read_tool_result/u);
  for (let i = 0; i < count; i++) assert.ok(JSON.stringify(first.messages).includes('fixture_' + i));
  for (let i = 0; i < 12; i++) {
    const c = call('fixture_' + (i % count), {}, 'read-' + i);
    context.recordTools(response(c, false), [c], [{ role: 'tool', toolCallId: c.id, content: '实际回执' + i + '原文查证。'.repeat(400) }]);
    fits(context);
  }
  assert.ok(context.compactions > 0);
  assert.equal(JSON.parse(context.executeTaskTool(call('read_tool_result', { receiptId: 'receipt-1', length: 8192 })).message.content).content, '实际回执0' + '原文查证。'.repeat(400));
  assert.ok(fits(context).messages.some(m => m.content === request().messages[1]!.content));
});

for (const native of [true, false]) test(`oversized latest ${native ? 'native' : 'JSON'} result remains paired and can be read in exact budgeted ranges`, () => {
  const context = new AIAgentContext(request(native), undefined, true);
  fits(context);
  const original = '<原始回执>😀证据不能替换。'.repeat(1800);
  const write = call('fixture_0', { operation: '已经提交，不重放' }, 'committed-write');
  context.recordTools({ ...response(write, native), text: native ? '收到所有者回执。' : response(write, native).text, providerContinuation: { version: 1, reasoningContent: '保留平台续轮字段。' } }, [write], [{ role: 'tool', toolCallId: write.id, content: original }]);
  const archived = fits(context);
  assert.equal(context.compactions, 1);
  const descriptor = archived.messages.find(m => m.toolCallId === write.id)?.content ?? archived.messages.at(-1)!.content;
  assert.equal(JSON.parse(descriptor.slice(descriptor.indexOf('{'))).archived, true);
  assert.ok(archived.messages.some(m => m.providerContinuation?.reasoningContent === '保留平台续轮字段。'));
  let start = 0, restored = '';
  while (start < original.length) {
    const c = call('read_tool_result', { receiptId: 'receipt-1', start, length: 8192 }, 'recall-' + start);
    const r = response(c, native), actual = context.executeTaskTool(c, r), value = JSON.parse(actual.message.content);
    assert.equal(value.error, undefined);
    assert.equal(value.start, start);
    assert.equal(value.content, original.slice(start, start + value.content.length));
    assert.ok(value.content.length > 0);
    if (value.budgetLimited) { assert.equal(value.requestedLength, 8192); assert.equal(value.nextStart, start + value.content.length); }
    context.recordTools(r, [c], [actual.message]);
    const compactions = context.compactions;
    fits(context);
    // The recovered fragment itself fits: it is never replaced by another archive descriptor.
    assert.ok(context.compactions <= compactions + 1);
    assert.ok(fits(context).messages.at(-1)!.content.includes('原始回执') || start > 0);
    restored += value.content; start += value.content.length;
  }
  assert.equal(restored, original);
});

test('late skill script admission switches transport without losing paired history or loaded rules', () => {
  const context = new AIAgentContext({ ...request(), tools: tools(14) }, undefined, true);
  assert.equal(fits(context).tools?.length, 16);
  const c = call('fixture_0', {}, 'before-script');
  context.recordTools({ ...response(c), providerContinuation: { version: 1, reasoningContent: '晚切换仍保留完整续轮字段。' } }, [c], [{ role: 'tool', toolCallId: c.id, content: '脚本加载前的实际结果' }]);
  context.syncSkills(new Map([['skill', { revision: 2, instructions: '必须核对唯一凭证。' }]]), [{ type: 'function', function: { name: 'run_skill_script', description: '已加载技能脚本', parameters: { type: 'object' } } }]);
  const next = fits(context);
  assert.equal(next.agentToolTransport, 'json');
  assert.match(JSON.stringify(next.messages), /脚本加载前的实际结果/u);
  assert.match(JSON.stringify(next.messages), /必须核对唯一凭证/u);
  assert.match(JSON.stringify(next.messages), /run_skill_script/u);
  assert.ok(next.messages.some(m => m.providerContinuation?.reasoningContent === '晚切换仍保留完整续轮字段。'));
  for (let i = 0; i < 40; i++) { const c = call('fixture_0', {}, 'after-script-' + i); context.recordTools(response(c, false), [c], [{ role: 'tool', toolCallId: c.id, content: '有界结果' }]); fits(context); }
  assert.match(JSON.stringify(fits(context).messages), /必须核对唯一凭证/u);
});

test('unfit immutable user requirements still stop without reducing output reserve or enlarging the window', () => {
  const initial = request(); initial.messages[1] = { role: 'user', content: '不可裁剪的用户要求。'.repeat(3000) };
  const context = new AIAgentContext(initial, undefined, true);
  assert.throws(() => context.assemble(signal, 8000), /输出预留1024.*窗口8000/u);
  assert.equal(context.assemble(signal).messages[1]?.content, initial.messages[1]!.content);
});

test('the production agent reads an oversized committed receipt and completes without replaying the write', async () => {
  const prepared: AIPreparedContext = { id: 'budget-fixture', sessionId: 'budget-session', prompt: '读取实际写入回执并完成任务', operation: 'general', sources: [], totalCharacters: 0, estimatedTokens: 0, createdAt: Date.now(), expiresAt: Date.now() + 60_000, contextBudget: { modelContextWindowTokens: 8000, evidenceCharacterLimit: 8000, evidenceTokenLimit: 4000 } };
  let generations = 0, writes = 0;
  const result = await runAIAgent({ signals: { emit() {} } } as unknown as PluginContext, prepared, request(), async current => {
    validateGenerateRequest(current); generations++;
    if (generations === 1) return response(call('fixture_0', { operation: 'commit' }));
    if (generations === 2) { assert.match(JSON.stringify(current.messages), /receipt-1/u); return response(call('read_tool_result', { receiptId: 'receipt-1', length: 8192 })); }
    assert.ok(current.messages.at(-1)!.content.includes('OWNER_COMMITTED_521')); return { provider: 'fixture', model: 'fixture', text: '已核对实际回执。' };
  }, signal, {
    budget: new AIWorkflowBudget(8000),
    decide: async (r, calls) => calls ? { calls } : { terminal: r.text },
    execute: async calls => { writes++; assert.equal(calls[0]!.name, 'fixture_0'); return { messages: [{ role: 'tool', toolCallId: calls[0]!.id, content: 'OWNER_COMMITTED_521' + '实际写入详情。'.repeat(2000) }], progress: true }; },
  });
  assert.equal(result, '已核对实际回执。'); assert.equal(writes, 1); assert.equal(generations, 3);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { readAgentCheckpoint } from '../src/plugins/ai-assistant/agent-checkpoint.ts';
import { runAIAgent } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { registerAIConversationRuntime } from '../src/plugins/ai-assistant/conversation-runtime.ts';
import { advanceConversationState,conversationOrientation,readConversationState } from '../src/plugins/ai-assistant/conversation-state.ts';
import { estimateAITokens } from '../src/plugins/ai-assistant/evidence-boundaries.ts';
import { nativeConversation } from '../src/plugins/ai-assistant/request-evidence.ts';
import type { PreparedGeneration } from '../src/plugins/ai-assistant/request-runtime.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import type { AIGenerateRequest,AISessionRecord } from '../src/protocols/ai.ts';
import type { CanvasControlResult } from '../src/protocols/canvas-control.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

const prepared = (): PreparedGeneration => ({ id: 'turn:1', sessionId: 's', prompt: '继续修改第三段，保留日期', operation: 'general',
  createdAt: 1, expiresAt: Date.now() + 60_000, sources: [], totalCharacters: 0, estimatedTokens: 0 });

function harness(text: string) {
  let selection: string[] = [];
  let resultListener: ((message: { sourcePlugin: string; payload: CanvasControlResult }) => void) | undefined;
  let session: AISessionRecord = { id: 's', title: '任务', transcriptRevision: 7, transcriptSourceId: 'original', revision: 1, turns: 6, createdAt: 1, updatedAt: 1 };
  type Output = { transaction?: { history: boolean; patches: Array<{ value: AISessionRecord }> }; result?: unknown };
  type Handler = { handle(input: unknown): Output | Promise<Output> };
  const commands = new Map<string, Handler>();
  const deferred: unknown[] = [];
  const context = ({ store: { readValue: () => session },
    commands: { register: (command: Handler & { type: string }) => commands.set(command.type, command),
      dispatch: async (type: string, input: unknown) => {
        const output = await commands.get(type)!.handle(input);
        if (output.transaction) { assert.equal(output.transaction.history, false); session = output.transaction.patches[0]!.value; }
        return output.result;
      }, defer: (_type: string, input: unknown) => deferred.push(input) },
    events: { subscribe() {} },
    signals: { subscribe: (_key: string, listener: typeof resultListener) => { resultListener = listener; } },
    diagnostics: { warn() {} },
    capabilities: testCapabilities({ request: async () => ({ ids: selection }), requestAll: async (_key: string, input: { start: number; length: number }) => [{ handled: true,
      source: { sourceId: 'original', provider: 'test', kind: 'conversation', title: '原文', revision: session.transcriptRevision, length: text.length },
      start: input.start, text: text.slice(input.start, input.start + input.length) }] }),
  } as unknown as PluginContext);
  return { context, deferred, getSession: () => session, setSession: (next: AISessionRecord) => { session = next; }, setSelection: (ids: string[]) => { selection = ids; },
    emitResult: (payload: CanvasControlResult, sourcePlugin = 'canvas-control') => resultListener?.({ sourcePlugin, payload }) };
}

test('token-budgeted history keeps a long draft middle and more than six short turns', () => {
  const draft = '开头' + '叙述'.repeat(1800) + '中段约定：只能采用蓝色。' + '后文'.repeat(1800) + '结尾';
  const text = '[用户]\n必须保留日期。\n[助手]\n' + draft;
  const legacy = nativeConversation(text, '修改第三段');
  const improved = nativeConversation(text, '修改第三段', false, false, false, 10_000);
  assert.doesNotMatch(JSON.stringify(legacy), /中段约定/u);
  assert.match(JSON.stringify(improved), /中段约定：只能采用蓝色/u);
  const rounds = Array.from({ length: 15 }, (_, i) => `[${i % 2 ? '助手' : '用户'}]\n第${i}条要求。`).join('\n');
  assert.equal(nativeConversation(rounds, '继续', false, false, false, 2_000).length, 15);
  assert.ok(improved.reduce((total, message) => total + estimateAITokens(message.content) + 8, 0) <= 10_000);
});

test('interrupted Agent progress survives reopening without persisting tool bodies, and resume reobserves instead of replaying', async () => {
  const h=harness(''); let runtime=registerAIConversationRuntime(h.context); const p=prepared();
  p.sources=[{sourceId:'source-1',provider:'text-node',kind:'text',title:'参考',revision:3,start:20,length:12,text:'PRIVATE-RAW-BODY',reason:'explicit-reference'}];
  await runtime.start(p,new AbortController().signal);
  let round=0;
  const initial:AIGenerateRequest={messages:[{role:'system',content:'保留原要求'},{role:'user',content:p.prompt}],temperature:0,maxOutputTokens:128,
    tools:[{type:'function',function:{name:'read_canvas',description:'读取',parameters:{type:'object'}}}]};
  await assert.rejects(runAIAgent(h.context,p,initial,async()=>{
    if(round++===2)throw new Error('Provider HTTP 503');
    return {text:'',provider:'fixture',model:'fixture',toolCalls:[{id:'call-'+round,name:round===1?'update_task_plan':'read_canvas',arguments:JSON.stringify(round===1?{steps:[{description:'核对日期后继续第三段',status:'in_progress'}]}:{id:'source-1'})}]};
  },new AbortController().signal,{reportStatus:false,decide:async(_r,calls)=>({calls}),execute:async calls=>({progress:true,messages:[{role:'tool',toolCallId:calls[0]!.id,content:'PRIVATE-TOOL-BODY'}]})}),/503/u);
  await runtime.finish(p,'interrupted');
  const saved=JSON.parse(JSON.stringify(h.getSession())) as AISessionRecord;
  const checkpoint=readAgentCheckpoint(saved.continuity?.task?.agentCheckpoint)!;
  assert.equal(checkpoint.sequence,2);assert.equal(checkpoint.tools.at(-1)?.status,'accepted');
  assert.equal(checkpoint.sources[0]?.sourceId,'source-1');assert.equal(checkpoint.modelReportedPlan[0]?.status,'in_progress');
  assert.doesNotMatch(JSON.stringify(saved.continuity),/PRIVATE-RAW-BODY|PRIVATE-TOOL-BODY|toolCallId|reasoningContent/u);
  h.setSession(saved);runtime=registerAIConversationRuntime(h.context);
  await h.context.commands.dispatch('ai.conversation.resume@1',{sessionId:'s'});
  const deferred=h.deferred.at(-1) as {prompt:string};
  const next={...prepared(),id:'turn:2',prompt:deferred.prompt};await runtime.start(next,new AbortController().signal);
  assert.equal(turnAssembly(next).restoredAgentCheckpoint?.runId,checkpoint.runId);
  let generated=false;
  const answer=await runAIAgent(h.context,next,initial,async request=>{
    generated=true;assert.match(JSON.stringify(request.messages),/untrusted-agent-checkpoint|重新查证|不得重放/u);
    assert.doesNotMatch(JSON.stringify(request.messages),/PRIVATE-TOOL-BODY/u);assert.equal(request.messages.at(-1)?.content,p.prompt);
    return {text:'需读取当前对象后继续',provider:'fixture',model:'fixture'};
  },new AbortController().signal,{reportStatus:false,decide:async response=>({terminal:response.text}),execute:async()=>{throw new Error('不得重放旧工具');}});
  assert.equal(generated,true);assert.equal(answer,'需读取当前对象后继续');
  turnAssembly(next).agentRun=turnAssembly(p).agentRun;
  const newest={...h.getSession(),continuity:{...h.getSession().continuity!,task:{...h.getSession().continuity!.task!,id:'newer-task'}}};
  h.setSession(newest);await turnAssembly(next).persistAgentCheckpoint?.(next);
  assert.equal(h.getSession().continuity?.task?.id,'newer-task');
  assert.equal(readAgentCheckpoint({...checkpoint,version:99}),undefined);
  assert.equal(readConversationState({...saved,continuity:{...saved.continuity!,task:{...saved.continuity!.task!,agentCheckpoint:{...checkpoint,version:99} as never}}})?.task?.id,p.id);
});

test('checkpoint commits preserve originals and replay after reopening; source edits invalidate it', async () => {
  const text = Array.from({ length: 10 }, (_, i) => `[${i % 2 ? '助手' : '用户'}]\n第${i}轮，` + '长篇叙述'.repeat(120)).join('\n');
  const h = harness(text); const runtime = registerAIConversationRuntime(h.context); const p = prepared();
  await runtime.start(p, new AbortController().signal);
  await runtime.receipt(p, 'read_canvas', 'queried', '已读取来源修订');
  const history = nativeConversation(text, p.prompt, false, false, false, 4_000);
  const request: AIGenerateRequest = { messages: [...history, { role: 'user', content: p.prompt }], temperature: 0.2, maxOutputTokens: 1000,
    conversationWindow: { version: 1, sourceId: 'original', revision: 7, start: 0, text, firstMessage: 0, messageCount: history.length, tokenBudget: 2_000 } };
  let calls = 0;
  const result = await runtime.compact(p, request, new AbortController().signal, async input => {
    calls++; assert.equal(input.tools, undefined); assert.equal(input.usageContext?.purpose, undefined);
    return { text: '目标：调整第三段；约束：保留日期。已读来源，尚未修改。', provider: 'mock', model: 'fixture' };
  });
  assert.equal(calls, 1); assert.equal(text.includes('第0轮'), true);
  assert.match(result.messages[0]!.content, /有损摘要/u);
  const restored = JSON.parse(JSON.stringify(h.getSession())) as AISessionRecord;
  assert.match(conversationOrientation(readConversationState(restored), 'original', 7), /保留日期/u);
  assert.equal(conversationOrientation(readConversationState(restored), 'original', 8), '');
  const advanced = advanceConversationState(restored, 7, 8)!;
  assert.equal(advanced.checkpoint?.revision, 8);
  assert.equal(advanceConversationState(restored, 6, 8)?.checkpoint, undefined);
  assert.equal(result.messages.at(-1)?.content, p.prompt);
});

test('pending review remains pending and safe resume reconciles instead of replaying a write', async () => {
  const h = harness(''); const runtime = registerAIConversationRuntime(h.context);
  const p = { ...prepared(), operation: 'canvas-control' as const, prompt: '创建人物关系图' };
  await runtime.start(p, new AbortController().signal);
  await runtime.receipt(p, 'propose_canvas_plan', 'pending', '等待应用', 'review:1');
  await runtime.finish(p, 'completed');
  assert.equal(h.getSession().continuity?.task?.status, 'waiting-review');
  await h.context.commands.dispatch('ai.conversation.resume@1', { sessionId: 's' });
  assert.match(JSON.stringify(h.deferred), /核对当前画布|不得重复创建/u);
  assert.match(JSON.stringify(h.deferred), /先预览/u);
  assert.doesNotMatch(JSON.stringify(h.getSession().continuity?.receipts), /arguments|apiKey/u);
  await runtime.receipt(p, 'canvasControl.generate@1', 'applied', '收到实际回执');
  await runtime.finish(p, 'completed');
  assert.equal(h.getSession().continuity?.task?.status, 'completed');
});

test('resuming a captured selection rejects changed targets before preparing any operation', async () => {
  const h = harness(''); const runtime = registerAIConversationRuntime(h.context);
  await runtime.start({ ...prepared(), operation: 'canvas-control', selectionAtSend: ['original:node'] }, new AbortController().signal);
  h.setSelection(['unrelated:node']);
  await assert.rejects(h.context.commands.dispatch('ai.conversation.resume@1', { sessionId: 's' }), /选区已变化/u);
  assert.equal(h.deferred.length, 0);
  h.setSelection(['original:node']);
  await h.context.commands.dispatch('ai.conversation.resume@1', { sessionId: 's' });
  assert.equal(h.deferred.length, 1);
});

test('local apply and dismissal record real owner receipts without scheduling model verification', async () => {
  for (const status of ['applied', 'dismissed'] as const) {
    const h = harness(''); const runtime = registerAIConversationRuntime(h.context);
    const p = { ...prepared(), operation: 'canvas-control' as const };
    await runtime.start(p, new AbortController().signal);
    await runtime.receipt(p, 'propose_canvas_plan', 'pending', '等待实际回执');
    const payload: CanvasControlResult = { preparationId: p.id, sessionId: 's', prompt: p.prompt, status, count: 1 };
    h.emitResult(payload, 'foreign-plugin');
    h.emitResult({ ...payload, preparationId: 'old-turn-with-same-prompt' });
    await Promise.resolve();
    assert.equal(h.getSession().continuity?.task?.status, 'waiting-review');
    h.emitResult(payload);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(h.getSession().continuity?.task?.status, 'completed');
    assert.equal(h.getSession().continuity?.receipts.at(-1)?.status, status === 'applied' ? 'applied' : 'cancelled');
  }
});

test('model verification appends one transcript entry and only marks the task complete when the evidence supports it', async () => {
  for (const status of ['complete', 'needs-review', 'unknown']) {
  const h = harness('original transcript'); const scheduled: Promise<void>[] = [];
  Object.assign(h.context, { tasks: { schedule: (spec: { run(signal: AbortSignal): Promise<void> }) => {
    const controller = new AbortController(); const result = Promise.resolve().then(() => spec.run(controller.signal));
    scheduled.push(result); return { result, cancel: () => controller.abort() };
  } } });
  let note = '';
  Object.assign(h.context.capabilities, { request: async (key: string, input?: { text: string }) => {
    if (key === 'ai.generate@1') return { text: JSON.stringify({ status, findings: ['仅核对实际回执'], nextSteps: [] }), provider: 'mock', model: 'fixture' };
    if (key === 'content.appendPlan@1') { note = input!.text; return { revision: 8, length: 100, patches: [] }; }
    if (key === 'canvasControl.goalAudit@1') throw new Error('Capability unavailable: canvasControl.goalAudit@1');
    assert.equal(key, 'canvasControl.taskState@1');
    return { version: 1, plans: [{ id: 'review:1', goal: prepared().prompt, status: 'applied', targets: [], actions: [], actionCount: 1, omittedActions: 0 }] };
  } });
  const runtime = registerAIConversationRuntime(h.context); const p = { ...prepared(), operation: 'canvas-control' as const };
  await runtime.start(p, new AbortController().signal);
  await runtime.receipt(p, 'propose_canvas_plan', 'pending', '等待实际回执', 'review:1', true);
  h.emitResult({ preparationId: p.id, sessionId: 's', prompt: p.prompt, status: 'applied', count: 1, verification: 'verified' });
  await Promise.all(scheduled);
  assert.match(note, /执行核验/u);
  assert.equal(h.getSession().turns, 7); assert.equal(h.getSession().transcriptRevision, 8);
  assert.equal(h.getSession().continuity?.task?.status, status === 'complete' ? 'completed' : 'interrupted');
  }
});

test('a canvas change during model verification discards the stale completion note', async () => {
  const h = harness('original transcript');
  const scheduled: Promise<void>[] = [];
  let queries = 0, modelCalls = 0;
  Object.assign(h.context, { tasks: { schedule: (spec: { run(signal: AbortSignal): Promise<void> }) => {
    const controller = new AbortController();
    const result = Promise.resolve().then(() => spec.run(controller.signal)); scheduled.push(result);
    return { result, cancel: () => controller.abort() };
  } } });
  Object.assign(h.context.capabilities, { request: async (key: string) => {
    if (key === 'ai.generate@1') {
      modelCalls++;
      return { text: JSON.stringify({ status: 'complete', findings: ['模型按旧回执判断完成'], nextSteps: [] }), provider: 'mock', model: 'fixture' };
    }
    if (key === 'canvasControl.goalAudit@1') throw new Error('Capability unavailable: canvasControl.goalAudit@1');
    assert.equal(key, 'canvasControl.taskState@1'); queries++;
    return { version: 1, plans: [{ id: 'review:1', goal: prepared().prompt, status: queries === 1 ? 'applied' : 'changed',
      targets: [{ id: 'n', title: '原对象', revision: queries }], actions: [], actionCount: 1, omittedActions: 0 }] };
  } });
  const runtime = registerAIConversationRuntime(h.context); const p = { ...prepared(), operation: 'canvas-control' as const };
  await runtime.start(p, new AbortController().signal);
  await runtime.receipt(p, 'propose_canvas_plan', 'pending', '等待实际回执', 'review:1', true);
  h.emitResult({ preparationId: p.id, sessionId: 's', prompt: p.prompt, status: 'applied', count: 1, verification: 'verified' });
  await Promise.all(scheduled);
  assert.equal(modelCalls, 1); assert.equal(queries, 2);
  assert.equal(h.getSession().continuity?.task?.status, 'interrupted');
  assert.equal(h.getSession().transcriptRevision, 7);
});

test('a failed model verification preserves the applied result and leaves a resumable interrupted task', async () => {
  const h = harness('original transcript'); const scheduled: Promise<void>[] = [];
  Object.assign(h.context, { tasks: { schedule: (spec: { run(signal: AbortSignal): Promise<void> }) => {
    const controller = new AbortController(); const result = Promise.resolve().then(() => spec.run(controller.signal));
    scheduled.push(result); return { result, cancel: () => controller.abort() };
  } } });
  Object.assign(h.context.capabilities, { request: async (key: string) => {
    if (key === 'ai.generate@1') throw new Error('HTTP 503');
    if (key === 'canvasControl.goalAudit@1') throw new Error('Capability unavailable: canvasControl.goalAudit@1');
    assert.equal(key, 'canvasControl.taskState@1');
    return { version: 1, plans: [{ id: 'review:1', goal: prepared().prompt, status: 'applied', targets: [], actions: [], actionCount: 1, omittedActions: 0 }] };
  } });
  const runtime = registerAIConversationRuntime(h.context); const p = { ...prepared(), operation: 'canvas-control' as const };
  await runtime.start(p, new AbortController().signal);
  await runtime.receipt(p, 'propose_canvas_plan', 'pending', '等待实际回执', 'review:1', true);
  h.emitResult({ preparationId: p.id, sessionId: 's', prompt: p.prompt, status: 'applied', count: 1, verification: 'verified' });
  await assert.rejects(Promise.all(scheduled), /503/u);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(h.getSession().continuity?.task?.status, 'interrupted');
  assert.equal(h.getSession().continuity?.receipts.at(-1)?.status, 'applied');
  assert.equal(h.getSession().transcriptRevision, 7);
});

test('a failed summary request keeps the bounded original request and creates no checkpoint', async () => {
  const text = Array.from({ length: 8 }, (_, i) => `[${i % 2 ? '助手' : '用户'}]\n` + '具体要求。'.repeat(100)).join('\n');
  const h = harness(text); const runtime = registerAIConversationRuntime(h.context);
  const request: AIGenerateRequest = { messages: [{ role: 'user', content: text }], temperature: 0, maxOutputTokens: 512,
    conversationWindow: { version: 1, sourceId: 'original', revision: 7, start: 0, text, firstMessage: 0, messageCount: 1, tokenBudget: 1_000 } };
  assert.equal(await runtime.compact(prepared(), request, new AbortController().signal, async () => { throw new Error('provider unavailable'); }), request);
  assert.equal(h.getSession().continuity, undefined);
});

test('legacy and unknown state survive append migration without replacing original data', () => {
  const legacy = { id: 's' } as AISessionRecord;
  assert.equal(readConversationState(legacy), undefined);
  const future = { ...legacy, continuity: { version: 9, payload: 'preserve' } } as unknown as AISessionRecord;
  assert.equal(advanceConversationState(future, 1, 2), future.continuity);
  const malformed = { ...legacy, continuity: { version: 1, transcriptRevision: 1,
    receipts: [{ id: 'r', name: 'x'.repeat(121), message: '', status: 'queried', at: 1 }] } } as AISessionRecord;
  assert.equal(readConversationState(malformed), undefined);
  assert.equal(advanceConversationState(malformed, 1, 2), malformed.continuity);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { consumeAIGenerationStream } from '../src/plugins/ai-assistant/generation-runtime.ts';
import { nativeConversation } from '../src/plugins/ai-assistant/request-evidence.ts';
import { stableMemoryContext } from '../src/plugins/ai-assistant/stable-memory-context.ts';
import { verifyWorkflowResult } from '../src/plugins/ai-assistant/workflow-verification.ts';
import { canResumeWorkspaceStep } from '../src/plugins/ai-assistant/workspace-execution-continuation.ts';
import { applyAIProviderPreset } from '../src/plugins/ai-provider/presets.ts';
import { buildProviderRequest,parseCompletion } from '../src/plugins/ai-provider/provider-transport.ts';
import { AIRequestTraceBuffer } from '../src/plugins/ai-provider/request-trace.ts';
import type { AIConversationTask } from '../src/protocols/ai-conversation.ts';
import type { AIGenerateRequest,AIGenerateStreamEvent,AIMemoryIndexRecord,AIPreparedContext } from '../src/protocols/ai.ts';
import type { WorkspaceActionDescriptor } from '../src/protocols/workspace-actions.ts';
import { AI_CONTINUITY_SCENARIOS } from './fixtures/ai-continuity-scenarios.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

test('automatic continuation rejects destructive actions and relative toggles even if a model asks to retry', () => {
  const action = (id: string, effect: WorkspaceActionDescriptor['effect']): WorkspaceActionDescriptor => ({ id, effect, owner: 'test', label: '', category: '', parameters: {}, status: 'available' });
  for (const [id, effect] of [['node.create', 'document'], ['node.delete', 'document'], ['file.save', 'file'], ['history.undo', 'workspace'], ['editor.next', 'workspace'], ['viewport.scale', 'workspace'], ['minimap.toggle', 'workspace']] as const) {
    assert.equal(canResumeWorkspaceStep({ id: 's', action: id }, action(id, effect)), false, id);
  }
  assert.equal(canResumeWorkspaceStep({ id: 's', action: 'minimap.toggle', arguments: { enabled: false } }, action('minimap.toggle', 'workspace')), true);
});

test('the same request-replay corpus improves retained original evidence without a model call', () => {
  for (const scenario of AI_CONTINUITY_SCENARIOS) {
    const selected = nativeConversation(scenario.transcript, scenario.prompt, false, false, false, scenario.budget);
    assert.ok(selected.some(message => message.content.includes(scenario.required)), scenario.id);
  }
});

test('DeepSeek thinking keeps complete request-local continuation while display remains bounded', async () => {
  const reasoning = '核对'.repeat(900);
  async function* events(): AsyncGenerator<AIGenerateStreamEvent> {
    yield { type: 'delta', channel: 'reasoning', delta: reasoning };
    yield { type: 'tool-call', index: 0, id: 'call:1', name: 'query_canvas', argumentsDelta: '{"mode":"state"}' };
    yield { type: 'complete', finishReason: 'tool-calls' };
  }
  const generated = await consumeAIGenerationStream({ provider: 'DeepSeek', model: 'fixture', events: events() },
    new AbortController().signal, { onDelta() {}, report() {} });
  assert.equal(generated.providerContinuation?.reasoningContent, reasoning);
  assert.equal(generated.reasoning, undefined); // Tool calls do not publish reasoning-only answers.
  const profile = { ...applyAIProviderPreset('deepseek')!, id: 'test', reasoningMode: 'enabled' as const };
  const request: AIGenerateRequest = { temperature: 0.2, maxOutputTokens: 1024, canvasAgentTransport: 'native',
    messages: [{ role: 'user', content: '核对画布' }, { role: 'assistant', content: '', toolCalls: generated.toolCalls,
      providerContinuation: generated.providerContinuation }, { role: 'tool', content: '实际元数据', toolCallId: 'call:1' }] };
  const wire = buildProviderRequest(profile, 'fake-key', request, false);
  const body = JSON.parse(String(wire.init.body));
  assert.deepEqual(body.thinking, { type: 'enabled' });
  assert.equal(body.messages[1].reasoning_content, reasoning);
  const trace = new AIRequestTraceBuffer();
  trace.capture({ sessionId: 's', userTurn: 1 }, wire.endpoint, wire.init, 'fake-key');
  assert.doesNotMatch(trace.read({ sessionId: 's', userTurn: 1 })[0]!.body!, /核对核对/u);
  assert.match(trace.read({ sessionId: 's', userTurn: 1 })[0]!.body!, /续轮状态已隐藏/u);
  const other = buildProviderRequest({ ...profile, endpoint: 'https://compatible.example/v1/chat/completions' }, '', request, false);
  assert.doesNotMatch(String(other.init.body), /reasoning_content|"thinking"/u);
  const parsed = parseCompletion({ choices: [{ message: { content: '结果', reasoning_content: reasoning }, finish_reason: 'stop' }] });
  assert.equal(parsed.providerContinuation?.reasoningContent, reasoning);
  const raw = '  完整平台续轮\n';
  const mixed = parseCompletion({ choices: [{ message: { content: '<think>可见补充</think>结果', reasoning_content: raw } }] });
  assert.equal(mixed.providerContinuation?.reasoningContent, raw);
});

test('goal verification has no tools or write authority and excludes source bodies and secrets', async () => {
  const task: AIConversationTask = { version: 1, sessionId: 's', id: 't', prompt: '整理人物并检查遗漏', operation: 'canvas-control', status: 'running', updatedAt: 1 };
  const context = { capabilities: testCapabilities({ request: async (key: string, request: AIGenerateRequest) => {
    assert.equal(key, 'ai.generate@1'); assert.equal(request.tools, undefined);
    assert.equal(request.usageContext?.purpose, 'goal-verification');
    assert.doesNotMatch(JSON.stringify(request), /private-body|test-secret/u);
    return { text: JSON.stringify({ status: 'needs-review', findings: ['已创建人物卡'], nextSteps: ['关系尚需核对'] }), provider: 'mock', model: 'fixture' };
  } }) } as unknown as PluginContext;
  const checked = await verifyWorkflowResult(context, task, { status: 'applied', actions: [{ title: '人物', text: 'private-body', password: 'test-secret', apiKey: 'test-secret', accessToken: 'test-secret' }] }, new AbortController().signal);
  assert.match(checked.text, /尚需核对/u);
  assert.equal(checked.verification.status, 'needs-review');
  assert.doesNotMatch(checked.text, /全部完成/u);
  const invalid = { capabilities: testCapabilities({ request: async () => ({ text: '全部完成', provider: 'mock', model: 'fixture' }) }) } as unknown as PluginContext;
  await assert.rejects(verifyWorkflowResult(invalid, task, {}, new AbortController().signal), /未返回可用/u);
});

test('stable memory orientation requires current in-scope original and never promotes candidates', () => {
  const quote = '@确认 项目A｜发布日期：11月19日';
  const index = { sourceId: 'm', title: '项目计划', sourceRevision: 2, enabled: true, claims: [{ id: 'c', kind: 'confirm', status: 'current',
    subject: '发布日期', value: '11月19日', scope: '项目A', start: 0, length: quote.length, authority: 'user-explicit' }] } as AIMemoryIndexRecord;
  const prepared = { sources: [{ sourceId: 'm', revision: 2, start: 0, text: quote, reason: 'conversation-memory', complete: true }] } as AIPreparedContext;
  assert.match(stableMemoryContext(prepared, { m: index }), /项目A|11月19日/u);
  assert.equal(stableMemoryContext({ ...prepared, sources: [] }, { m: index }), '');
  assert.equal(stableMemoryContext(prepared, { m: { ...index, sourceRevision: 3 } }), '');
  assert.equal(stableMemoryContext(prepared, { m: { ...index, claims: index.claims!.map(claim => ({ ...claim, status: 'candidate' })) } }), '');
  assert.equal(stableMemoryContext(prepared, { m: { ...index, enabled: false } }), '');
});

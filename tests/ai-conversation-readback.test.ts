import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { readConversationReadback } from '../src/plugins/ai-assistant/conversation-readback.ts';
import { estimateAITokens } from '../src/plugins/ai-assistant/evidence-boundaries.ts';
import { nativeConversation } from '../src/plugins/ai-assistant/request-evidence.ts';
import { validateGenerateRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIContextSource } from '../src/protocols/ai.ts';

test('64 short messages keep every original body and role under the provider message limit', () => {
  const bodies = Array.from({ length: 64 }, (_, i) => `第${i}条独立内容，标记 E8-${i}-Q。`);
  const transcript = bodies.map((body, i) => `[${i % 2 ? '助手' : '用户'}]\n${body}`).join('\n');
  const history = nativeConversation(transcript, '继续', false, false, false, 3_900);
  const wireText = history.map(item => item.content).join('\n');
  for (const body of bodies) assert.ok(wireText.includes(body), body);
  assert.match(wireText, /\[用户\]\n第0条/u); assert.match(wireText, /\[助手\]\n第1条/u);
  assert.equal(history.length, 25);
  assert.ok(history.reduce((sum, item) => sum + estimateAITokens(item.content) + 8, 0) <= 3_900);
  validateGenerateRequest({ messages: [{ role: 'system', content: 'test' }, ...history, { role: 'user', content: '继续' }], temperature: 0, maxOutputTokens: 512 });
});

test('long-message excerpts retain arbitrary query-relevant middle evidence and disclose gaps', () => {
  for (const [fact, question] of [['桥梁验收代号为 BR-8Q2。', '桥梁验收代号是什么'], ['请保留阶段 Z-37 的例外说明。', '阶段 Z-37 的例外说明是什么']]) {
    const body = 'Ordinary background notes without a fact. '.repeat(400) + '\n' + fact + '\n' + 'More unrelated background. '.repeat(400);
    const history = nativeConversation('[用户]\n' + body, question!, false, false, false, 1_000);
    assert.ok(history.some(item => item.content.includes(fact!)));
    assert.match(history[0]!.content, /有省略|原文片段/u);
    assert.ok(history.reduce((sum, item) => sum + estimateAITokens(item.content) + 8, 0) <= 1_000);
  }
});

function reader(text: string) {
  const source: AIContextSource = { sourceId: 'current-transcript', provider: 'test', kind: 'conversation', title: '当前会话', revision: 3, length: text.length };
  const reads: Array<{ sourceId: string; start: number; length: number }> = [];
  let stale = false;
  const context = { capabilities: testCapabilities({ requestAll: async (key: string, input: { sourceId: string; start: number; length: number }) => {
    assert.equal(key, 'context.read@1'); assert.equal(input.sourceId, source.sourceId); reads.push(input);
    return [{ handled: true, source: { ...source, revision: stale ? 4 : 3 }, start: input.start,
      text: text.slice(input.start, input.start + input.length) }];
  } }) } as unknown as PluginContext;
  return { context, source, reads, makeStale: () => { stale = true; } };
}

test('range readback recovers the omitted middle of the admitted current transcript only', async () => {
  const original = '[用户]\n' + '背景说明。'.repeat(2_400) + '\n桥梁验收代号为 BR-8Q2。\n' + '尾部说明。'.repeat(2_400);
  const h = reader(original);
  const tail = { start: original.length - 7_800, length: 7_800 };
  const result = await readConversationReadback(h.context, h.source, '桥梁验收代号是什么', 3_000, 1_200, [tail], new AbortController().signal);
  assert.equal(result.complete, true);
  assert.ok(result.sources.some(item => item.text.includes('BR-8Q2')));
  for (const item of result.sources) {
    assert.equal(item.text, original.slice(item.start, item.start + item.length));
    assert.equal(item.revision, 3); assert.equal(item.reason, 'conversation-readback'); assert.equal(item.complete, false);
    assert.ok(item.start + item.length <= tail.start);
  }
  assert.ok(h.reads.every(item => item.length <= 8_192));
  assert.ok(result.scannedCharacters <= 16 * 8_192);
});

test('very large original sampling is bounded and reports incomplete coverage', async () => {
  const h = reader('原文。'.repeat(800_000));
  const result = await readConversationReadback(h.context, h.source, '查找事实', 2_000, 1_000, [], new AbortController().signal);
  assert.equal(result.complete, false); assert.ok(h.reads.length <= 17);
  assert.ok(result.scannedCharacters <= 16 * 8_192);
});

test('range readback rejects stale revisions and cancellation before another read', async () => {
  const h = reader('原文。'.repeat(10_000)); h.makeStale();
  await assert.rejects(readConversationReadback(h.context, h.source, '继续', 2_000, 1_000, [], new AbortController().signal), /已变化/u);
  const cancelled = reader('原文。'.repeat(10_000)); const controller = new AbortController(); controller.abort();
  await assert.rejects(readConversationReadback(cancelled.context, cancelled.source, '继续', 2_000, 1_000, [], controller.signal));
  assert.equal(cancelled.reads.length, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { prepareAIContext } from '../src/plugins/ai-assistant/context-preparation.ts';
import { revalidatePreparedSources } from '../src/plugins/ai-assistant/context-source-reader.ts';
import { conversationMentionRequest } from '../src/plugins/ai-assistant/conversation-mention-query.ts';
import { countConversationMentions } from '../src/plugins/ai-assistant/conversation-mentions.ts';
import { conversationTopicRequest } from '../src/plugins/ai-assistant/conversation-recall.ts';
import { buildGenerateRequest } from '../src/plugins/ai-assistant/generation-request.ts';
import { buildMemoryIndexDraft } from '../src/plugins/ai-assistant/memory-indexing.ts';
import { executeMemorySearchToolCalls } from '../src/plugins/ai-assistant/memory-search-tool.ts';
import { extractTerms } from '../src/plugins/ai-assistant/memory-terms.ts';
import { readTopicHistory } from '../src/plugins/ai-assistant/topic-history.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import type { AIContextReadRequest,AIContextSource,AIMemoryIndexRecord,AISessionRecord } from '../src/protocols/ai.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

const signal = () => new AbortController().signal;
const session: AISessionRecord = { id: 's', title: '当前对话', transcriptSourceId: 'live', revision: 1, turns: 300, createdAt: 1, updatedAt: 1 };
const entry = (role: '用户' | '助手', text: string, time: string) => `[${role} · 2026/11/18 ${time} · 通用]\n${text}\n`;
function fixture(texts: Record<string, string>) {
  const sources: AIContextSource[] = Object.entries(texts).map(([sourceId, text]) => ({ sourceId, title: sourceId, provider: 'test',
    kind: 'conversation', revision: 1, length: text.length }));
  const reads: AIContextReadRequest[] = [];
  const context = { capabilities: testCapabilities({
    request: async (key: string) => { if (key === 'language.embed@1') return { ready: false, reason: 'unavailable' };
      if (key === 'canvasControl.taskState@1') return { version: 1, plans: [] };
      throw new Error('Capability unavailable: ' + key); },
    requestAll: async (key: string, request: AIContextReadRequest) => {
      if (key === 'context.catalog@1') return [{ provider: 'test', sources }];
      if (key === 'context.read@1') { reads.push(request); const source = sources.find(source => source.sourceId === request.sourceId);
        return source ? [{ handled: true, source, start: request.start, text: texts[request.sourceId]!.slice(request.start, request.start + request.length) }] : []; }
      if (key.startsWith('context.') || key === 'ai.promptPolicy@1') return [];
      throw new Error('Capability unavailable: ' + key);
    },
  }), diagnostics: { warn() {} }, signals: { emit() {} } } as unknown as PluginContext;
  const indexes: Record<string, AIMemoryIndexRecord> = Object.fromEntries(sources.filter(source => source.sourceId !== 'live').map(source => [source.sourceId,
    { sessionId: session.id, sourceId: source.sourceId, title: source.title, schemaVersion: 2, sourceRevision: 1,
      sourceLength: source.length, summary: '', keywords: [], anchors: [], createdAt: 1 }]));
  const prepare = (prompt: string, extra = {}) => prepareAIContext(context, session, indexes, { sessionId: 's', prompt, operation: 'general', ...extra }, signal(), () => {});
  return { context, sources, reads, indexes, prepare };
}

test('opening questions locate the original first exchange across live and saved originals without lexical anchors or model calls', async () => {
  const opening = entry('用户', '第一句话：你好，我想写一个故事。', '08:00:00') + entry('助手', '想从哪个人物开始？', '08:00:01');
  const later = entry('用户', '用新的节点填入内容。', '23:46:43');
  const f = fixture({ live: later, older: opening + later, disabled: entry('用户', '不允许读的原文', '07:00:00') });
  f.indexes.disabled!.enabled = false;
  for (const prompt of ['我跟你的第一次对话是什么', '我跟你首轮的对话是什么', '我跟你最开始的对话是什么']) {
    const prepared = await f.prepare(prompt);
    assert.match(turnAssembly(prepared).localReply!, /你好，我想写一个故事/u);
    assert.match(turnAssembly(prepared).localReply!, /想从哪个人物开始/u);
    assert.equal(prepared.sources[0]?.sourceId, 'older');
    assert.equal(f.reads.some(read => read.sourceId === 'disabled'), false);
  }
});

test('current age recall reads the original confirmation and the later natural correction after 300 unrelated turns', async () => {
  const original = entry('用户', '记住主角年龄：29\n@确认 主角年龄：29', '18:25:47') + entry('助手', '已确认。', '18:25:48') +
    entry('用户', '年龄修改为28', '18:26:05') + entry('助手', '主角年龄已更新为28。', '18:26:09');
  const noise = Array.from({ length: 300 }, (_, i) => entry('用户', `讨论第${i}次舞台灯光。`, '19:00:00') + entry('助手', '灯光讨论。'.repeat(30), '19:00:01')).join('');
  const f = fixture({ live: original + noise, saved: original });
  const prepared = await f.prepare('主角的年纪是多少');
  assert.equal(prepared.memoryTopicRecall?.complete, true);
  assert.match(prepared.sources.map(source => source.text).join('\n'), /@确认 主角年龄：29[\s\S]*年龄修改为28/u);
  assert.equal(prepared.sources.filter(source => source.text.includes('年龄修改为28')).length, 1, 'snapshot copies are not extra changes');
  assert.equal(prepared.memoryConflicts?.[0]?.currentValue, '28');
  for (const source of prepared.sources) assert.equal((source.sourceId === 'live' ? original + noise : original).slice(source.start, source.start + source.length), source.text);
});

test('generic weapon history reads every confirmed transition and keeps suggestions distinguishable', async () => {
  const body = entry('用户', '@确认 配角武器：长剑', '10:00:00') + entry('助手', '建议以后换成魔杖。', '10:00:01') +
    entry('用户', '武器改为长枪', '11:00:00') + entry('助手', '已记录。', '11:00:01') +
    entry('用户', '武器换成弓', '12:00:00') + entry('助手', '已记录。', '12:00:01') +
    entry('用户', '武器改为长剑', '13:00:00');
  const f = fixture({ live: body, snapshot: body });
  const prepared = await f.prepare('配角换过几次武器');
  assert.equal(prepared.memoryTopicRecall?.complete, true);
  const changes = prepared.sources.flatMap(source => [...source.text.matchAll(/武器(?:改为|换成)([^\n]+)/gu)].map(match => match[1]));
  assert.deepEqual(changes, ['长枪', '弓', '长剑']);
  assert.match(prepared.sources.map(source => source.text).join('\n'), /建议以后换成魔杖/u);
  assert.equal(prepared.memoryConflicts?.[0]?.currentValue, '长剑');
});

test('all four directives and arbitrary natural correction share the existing original indexer', async () => {
  const body = entry('用户', '@确认 配角武器：长剑\n武器换成长枪\n@废弃 配角武器：长枪\n@分支 梦境｜配角武器：法杖', '10:00:00') +
    entry('助手', '武器改成火炮\n@确认 配角武器：火炮', '10:00:01');
  const f = fixture({ live: body });
  const draft = await buildMemoryIndexDraft(async request => ({ handled: true, source: f.sources[0], start: request.start,
    text: body.slice(request.start, request.start + request.length) }), 'live', '武器', signal(), () => {}, async () => {});
  assert.equal(draft.indexerVersion, 2);
  assert.deepEqual(draft.claims?.map(claim => [claim.kind, claim.value, claim.previousValue, claim.scope]), [
    ['confirm', '长剑', undefined, undefined], ['modify', '长枪', '长剑', undefined], ['deprecate', '长枪', undefined, undefined], ['branch', '法杖', undefined, '梦境'],
  ]);
});

test('ambiguous, hypothetical and quoted corrections never become effective modifications', async () => {
  const body = entry('用户', '@确认 主角年龄：29\n@确认 配角年龄：31\n年龄修改为28\n如果主角年龄改为28\n“主角年龄改为28”\n```\n主角年龄改为28\n```', '10:00:00');
  const f = fixture({ live: body });
  const draft = await buildMemoryIndexDraft(async request => ({ handled: true, source: f.sources[0], start: request.start, text: body.slice(request.start, request.start + request.length) }),
    'live', '年龄', signal(), () => {}, async () => {});
  assert.deepEqual(draft.claims?.map(claim => claim.kind), ['confirm', 'confirm']);
});

test('paragraph revision questions include the full stored draft versions rather than the latest answer only', async () => {
  const body = entry('用户', '写一段开场，标题是渡口。', '09:00:00') + entry('助手', '渡口初稿：江面泛白，船还没来。', '09:00:01') +
    entry('用户', '这段话改得冷峻一点。', '10:00:00') + entry('助手', '渡口二稿：江面冷白，空船搁在岸边。', '10:00:01') +
    entry('用户', '再改一次，保留空船。', '11:00:00') + entry('助手', '渡口三稿：空船停在冷白的江边。', '11:00:01');
  const f = fixture({ live: body });
  const prepared = await f.prepare('这段话，我们一共改了几次，把改的内容都发出来看下');
  assert.equal(prepared.memoryTopicRecall?.complete, true);
  for (const version of ['初稿', '二稿', '三稿']) assert.match(prepared.sources.map(source => source.text).join('\n'), new RegExp(version));
});

test('partial coverage is carried into the generation request and cannot be presented as a complete count', async () => {
  const body = Array.from({ length: 12 }, (_, i) => entry('用户', `配角武器第${i}次修改：${'很长的原文。'.repeat(50)}`, `10:${String(i).padStart(2, '0')}:00`)).join('');
  const f = fixture({ live: body });
  const result = await readTopicHistory(f.context, f.sources, conversationTopicRequest('配角换过几次武器')!, 600, 300, signal());
  assert.equal(result.coverage.complete, false);
  assert.ok(result.coverage.evidenceEntries < result.coverage.relevantEntries);
  const prepared = await f.prepare('配角换过几次武器');
  prepared.memoryTopicRecall = result.coverage;
  const request = await buildGenerateRequest(f.context, prepared, { templates: [] }, signal());
  assert.match(request.messages.map(message => message.content).join('\n'), /禁止给出完整总次数/u);
});

test('model memory lookup accepts any subject/topic and returns all changes through the same reader', async () => {
  const body = entry('用户', '@确认 航船动力：蒸汽\n动力换成电池\n动力改为风帆', '10:00:00');
  const f = fixture({ archive: body });
  const result = await executeMemorySearchToolCalls(f.context, { sessionId: session.id, contextIntent: 'memory-recall' }, f.indexes,
    [{ id: 'tool', name: 'search_memory', arguments: JSON.stringify({ query: '航船动力变更', max_results: 4,
      history: { version: 1, mode: 'timeline', subject: '航船', topic: '动力' } }) }], signal());
  assert.equal(result.executed, 1);
  assert.match(result.messages[0]!.content, /蒸汽[\s\S]*电池[\s\S]*风帆/u);
  assert.match(result.messages[0]!.content, /"complete":true/u);
});

test('selected-memory scope and explicit no-history stay authoritative', async () => {
  const f = fixture({ live: entry('用户', '@确认 主角年龄：29', '10:00:00'), selected: entry('用户', '@确认 主角年龄：28', '11:00:00'),
    forbidden: entry('用户', '@确认 主角年龄：99', '12:00:00') });
  f.indexes.selected!.sessionId = 'other-assistant';
  f.indexes.forbidden!.sessionId = 'forbidden-assistant';
  const selected = await f.prepare('主角的年龄是多少', { memorySourceIds: ['selected'] });
  assert.deepEqual([...new Set(selected.sources.map(source => source.sourceId))].sort(), ['live', 'selected']);
  assert.equal(selected.sources.some(source => source.sourceId === 'forbidden'), false);
  const disabled = await f.prepare('这次不要查历史记忆，主角的年龄是多少');
  assert.equal(disabled.sources.some(source => source.sourceId === 'forbidden'), false);
  f.indexes.forbidden!.enabled = false;
  const staleSelection = await f.prepare('主角的年龄是多少', { memorySourceIds: ['forbidden'] });
  assert.equal(staleSelection.sources.some(source => source.sourceId === 'forbidden'), false);
});

test('a soft historical question retains the read-only recall tool even when lexical branches appeared covered', async () => {
  const f = fixture({ live: entry('用户', '@确认 航船动力：蒸汽', '10:00:00') });
  const original = f.context.capabilities.request.bind(f.context.capabilities);
  f.context.capabilities.request = new Proxy(original, { apply(target, receiver, args) {
    return args[0] === 'ai.provider.catalog@1' ? Promise.resolve({ activeId: 'model', options: [{ id: 'model', configured: true, toolCallingSupported: true }] }) : Reflect.apply(target, receiver, args);
  } });
  const prepared = await f.prepare('那种推进方式后来是怎么定下来的？');
  prepared.contextIntent = 'analysis';
  prepared.memoryRetrieval = { mode: 'batched-index-coverage', batchSize: 10, batchesScanned: 1, candidateLimit: 50, candidatesMatched: 1,
    queryBranches: 1, coveredBranches: 1, exhaustiveRequested: false, usableCandidates: 1, evidenceMemories: 1,
    deferredMemories: 0, contextBudgetExhausted: false, evidenceCoveredBranches: 1 };
  const request = await buildGenerateRequest(f.context, prepared, { templates: [] }, signal());
  assert.ok(request.tools?.some(tool => tool.function.name === 'search_memory'));
  assert.match(request.messages.map(message => message.content).join('\n'), /记忆执行协议 1\.4\.0/u);
});

test('the four explicit memory commands prepare local reviewed records without requiring a model', async () => {
  const f = fixture({ live: '' });
  for (const prompt of ['@确认 主角年龄：29。', '@修改 主角年龄：29 -> 28', '@废弃 主角年龄：28', '@分支 梦境｜主角年龄：19']) {
    const prepared = await f.prepare(prompt);
    assert.equal(prepared.localMemoryDirective, prompt);
    assert.equal(prepared.estimatedTokens, 0);
    assert.equal(prepared.review?.reason, 'memory-state-change');
  }
});

test('missing originals, unstructured imports and cancellation cannot report complete historical coverage', async () => {
  const f = fixture({ live: entry('用户', '@确认 主角年龄：29', '10:00:00'), imported: '主角年龄曾经改过。' });
  f.indexes.missing = { ...f.indexes.imported!, sourceId: 'missing', title: '已丢失的原文' };
  const prepared = await f.prepare('主角的年龄是多少');
  assert.equal(prepared.memoryTopicRecall?.complete, false);
  assert.equal(prepared.memoryTopicRecall?.originals, 3);
  assert.equal(prepared.memoryTopicRecall?.originalsRead, 2);
  const controller = new AbortController(); controller.abort('用户取消');
  await assert.rejects(readTopicHistory(f.context, f.sources, { topic: '年龄', timeline: true }, 12000, 6000, controller.signal));
});

test('matching archives beyond the candidate cap remain visible as omitted originals', async () => {
  const f = fixture({ live: '', ...Object.fromEntries(Array.from({ length: 65 }, (_, i) =>
    ['archive:' + i, entry('用户', `海雾证据${i}。`, '10:00:00')])) });
  const prepared = await f.prepare('回顾海雾证据', { memorySourceIds: Object.keys(f.indexes) });
  assert.equal(prepared.memoryRetrieval?.candidatesMatched, 65);
  assert.ok((prepared.memoryRetrieval?.deferredMemories ?? 0) >= 15);
});

test('reported focus mention question reads old canvas-operation originals beyond the recent window and never requests a model', async () => {
  const focus = (role: '用户' | '助手', text: string, time: string) => entry(role, text, time).replace('· 通用]', '· 画布操作]');
  const old = focus('用户', '聚焦到所有节点中间', '17:10:15') + focus('助手', '已聚焦到70个节点的中央。', '17:10:15') +
    focus('用户', '聚焦到所有节点', '17:10:36') + focus('助手', '已聚焦到70个节点的中央。', '17:10:36');
  const noise = Array.from({ length: 300 }, (_, i) => entry('用户', `讨论第${i}次灯光方案。`, '18:00:00') + entry('助手', '灯光方案。'.repeat(20), '18:00:01')).join('');
  const f = fixture({ live: old + noise, archive: old });
  f.indexes.archive!.sessionId = session.id;
  const prompt = '我们一共说过几次聚焦';
  assert.deepEqual(extractTerms(prompt), ['聚焦']);
  const prepared = await f.prepare(prompt, { memorySourceIds: ['archive'] });
  const answer = turnAssembly(prepared).localReply!;
  assert.match(answer, /有 4 条消息/u);
  assert.match(answer, /你的消息 2 条/u); assert.match(answer, /我的回复 2 条/u);
  assert.match(answer, /聚焦到所有节点中间/u); assert.match(answer, /聚焦到所有节点/u);
  assert.equal(prepared.estimatedTokens, 0);
  assert.equal(turnAssembly(prepared).route.history, true);
  assert.equal(turnAssembly(prepared).route.readCanvas, false);
});

test('literal counting supports arbitrary command phrases without executing them', async () => {
  const f = fixture({ live: entry('用户', '打开编辑器', '10:00:00') + entry('助手', '已经打开编辑器。', '10:00:01') });
  for (const topic of ['打开编辑器', '删除所有节点', '旋转画布']) {
    const query = `我们一共说过几次${topic}`;
    assert.equal(conversationMentionRequest(query)?.topic, topic);
    const prepared = await f.prepare(query);
    assert.equal(turnAssembly(prepared).route.operation, 'general');
    assert.equal(turnAssembly(prepared).route.workspaceSteps, undefined);
    assert.equal(turnAssembly(prepared).route.native, undefined);
    assert.ok(turnAssembly(prepared).localReply);
  }
});

test('snapshot de-duplication preserves repeated identical messages within a second and independent conversations', async () => {
  const one = entry('用户', '聚焦', '10:00:00');
  const f = fixture({ live: one + one, archive: one, other: one });
  const result = await countConversationMentions(f.context, f.sources, { topic: '聚焦', role: 'both', unit: 'messages' },
    new Map([['live', 'same'], ['archive', 'same'], ['other', 'independent']]), signal());
  assert.equal(result.stats.userMessages, 3);
  assert.equal(result.stats.userOccurrences, 3);
  assert.equal(result.stats.matchingTurns, 3);
  assert.equal(result.stats.complete, true);
});

test('message counts and literal occurrences are distinct and long messages are counted across range boundaries', async () => {
  const header = entry('用户', '', '10:00:00').split('\n')[0]! + '\n';
  const body = header + '文'.repeat(16_384 - header.length - 1) + '聚焦，聚焦。' + '余文。'.repeat(6_000);
  const f = fixture({ live: body });
  const result = await countConversationMentions(f.context, f.sources, { topic: '聚焦', role: 'user', unit: 'occurrences' }, new Map(), signal());
  assert.equal(result.stats.userMessages, 1);
  assert.equal(result.stats.userOccurrences, 2);
  assert.equal(result.stats.complete, true);
  assert.ok(f.reads.every(read => read.length <= 16_384));
  assert.match(result.reply, /出现 2 次/u);
  assert.match(result.reply, /匹配处摘录/u);
});

test('a count with missing or oversized originals cannot claim zero or absence, and every source revision remains guarded', async () => {
  const f = fixture({ live: entry('用户', '聚焦', '10:00:00'), huge: '长'.repeat(2 * 1024 * 1024 + 1) });
  const result = await countConversationMentions(f.context, f.sources, { topic: '聚焦', role: 'both', unit: 'messages' }, new Map(), signal(), 1);
  assert.equal(result.stats.complete, false);
  assert.match(result.reply, /下限/u);
  f.sources[1]!.revision++;
  await assert.rejects(revalidatePreparedSources(f.context, result.sources), /已修改|变化/u);
  const none = await countConversationMentions(f.context, [f.sources[1]!], { topic: '聚焦', role: 'both', unit: 'messages' }, new Map(), signal());
  assert.match(none.reply, /不能据此断言没有/u);
});

test('literal counts do not depend on token boundaries or interrogative wording', async () => {
  const f = fixture({ live: entry('用户', '文'.repeat(31) + '聚焦', '10:00:00') });
  for (const prompt of ['我们一共说过几次聚焦', '请帮我统计一下，我们一共说过几次聚焦', '我之前一共说了几次“聚焦”', '咱们提过聚焦多少回', '聚焦这个词出现过几次']) {
    assert.equal(conversationMentionRequest(prompt)?.topic, '聚焦');
    assert.match(turnAssembly(await f.prepare(prompt)).localReply!, /(?:1 条消息|出现 1 次)/u);
  }
  assert.equal(conversationMentionRequest('我们说过几次聚焦，然后删除所有节点'), undefined);
  assert.equal(conversationMentionRequest('如何解释我们说过几次聚焦'), undefined);
  assert.equal(turnAssembly(await f.prepare('我们说过几次聚焦', { operation: 'translate' })).localReply, undefined);
});

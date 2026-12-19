import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { scopeAssistantContext } from '../src/plugins/ai-assistant/assistant-access.ts';
import { generateCollaboration } from '../src/plugins/ai-assistant/collaboration-generation.ts';
import { prepareAIContext } from '../src/plugins/ai-assistant/context-preparation.ts';
import { readContextCatalog,readContextSource } from '../src/plugins/ai-assistant/context-source-reader.ts';
import { buildGenerateRequest } from '../src/plugins/ai-assistant/generation-request.ts';
import { executeMemorySearchToolCalls } from '../src/plugins/ai-assistant/memory-search-tool.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIAssistantState } from '../src/protocols/ai-assistant-requests.ts';
import type { AIContextReadRequest,AIContextSource,AIGenerateRequest,AIMemoryIndexRecord,AIPreparedContext,AISessionRecord } from '../src/protocols/ai.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

const signal = () => new AbortController().signal;
function fixture() {
  const own = '[用户]\n@确认 世界观：B-PRIVATE-57Q。\n';
  const first = '[用户]\n@确认 世界观：A-GRANTED-28X。\n';
  const sibling = '[用户]\n@确认 世界观：A-SIBLING-91Z。\n';
  const texts: Record<string, string> = { 'memory:b': own, 'memory:a': first, 'memory:c': sibling,
    'ai-transcript:A': '[用户]\nLIVE-A-SECRET-66V', 'ai-transcript:B': '', 'index:a': 'A-INDEX-SECRET', 'public-result': 'PUBLIC-RESULT-82K' };
  const sources: Record<string, AIContextSource> = Object.fromEntries(Object.entries(texts).map(([sourceId, text]) => [sourceId,
    { sourceId, title: sourceId, provider: 'fixture', kind: 'text', revision: 1, length: text.length } satisfies AIContextSource]));
  const memory = (sourceId: string, sessionId: string): AIMemoryIndexRecord => ({ sourceId, sessionId, title: sourceId,
    schemaVersion: 2, sourceRevision: 1, sourceLength: texts[sourceId].length, summary: texts[sourceId], keywords: ['世界观'],
    anchors: [{ term: '世界观', start: 0, length: texts[sourceId].length }], createdAt: 1, enabled: true });
  const memories = { 'memory:a': { ...memory('memory:a', 'A'), indexNodeId: 'index:a' }, 'memory:b': memory('memory:b', 'B'), 'memory:c': memory('memory:c', 'A') };
  const sessions: Record<string, AISessionRecord> = Object.fromEntries(['A', 'B'].map(id => [id, { id, title: id, turns: 0, revision: 1,
    transcriptRevision: 0, transcriptLength: 0, transcriptEntries: 0, createdAt: 1, updatedAt: 1 }]));
  const windows = [{ id: 'window:A', sessionId: 'A', memorySourceIds: [] as string[] }, { id: 'window:B', sessionId: 'B', memorySourceIds: [] as string[] }];
  const readIds: string[] = [], searches: unknown[] = [], outgoing: AIGenerateRequest[] = [];
  const namespaces: Record<string, Record<string, unknown>> = { aiSessions: sessions, aiMemoryIndex: memories, aiAssistantUI: { assistants: windows }, aiProposals: {}, aiCollaboration: {} };
  const context = {
    store: { readNamespace: (name: string) => namespaces[name] ?? {}, readValue: (name: string, key: string) => namespaces[name]?.[key] },
    capabilities: testCapabilities({
      request: async (key: string, input: unknown) => {
        if (key === 'ai.generate@1') { outgoing.push(input as AIGenerateRequest); return { text: '已回答', provider: 'fixture', model: 'fixture' }; }
        if (key === 'canvasControl.taskState@1') return { version: 1, plans: [] };
        throw new Error('Capability unavailable: ' + key);
      },
      requestAll: async (key: string, input?: unknown) => {
        if (key === 'context.access@1') return [(input as { sourceIds: string[] }).sourceIds.map(sourceId => ({ handled: Boolean(sources[sourceId]), sourceId, assistantOrigin: sources[sourceId]?.assistantOrigin }))];
        if (key === 'context.catalog@1') return [{ provider: 'fixture', sources: Object.values(sources) }];
        if (key === 'context.read@1') {
          const request = input as AIContextReadRequest;
          readIds.push(request.sourceId);
          return [{ handled: true, source: sources[request.sourceId], start: request.start, text: texts[request.sourceId]?.slice(request.start, request.start + request.length) }];
        }
        if (key.startsWith('context.search@')) { searches.push(input); return [{ provider: 'fixture', scanned: 3, hits: ['memory:a', 'memory:c', 'public-result'].map(id =>
          ({ source: sources[id], start: 0, length: texts[id].length, preview: texts[id], score: 100 })) }]; }
        return [];
      },
    }), diagnostics: { warn() {} }, signals: { emit() {}, subscribe() {} },
  } as unknown as PluginContext;
  return { context, namespaces, sources, texts, memories, sessions, windows, readIds, searches, outgoing };
}

test('automatic recall sends only the owning assistant memory, even when other assistants match more broadly', async () => {
  const f = fixture();
  // The normal reader handles internal transcripts directly; this zero-turn fixture has no transcript to read.
  const session = { ...f.sessions.B, transcriptSourceId: 'ai-transcript:B' };
  const prepared = await prepareAIContext(f.context, session, f.memories, { sessionId: 'B', operation: 'analyze', prompt: '请分析之前确认的世界观设定' }, signal(), () => {});
  const request = await buildGenerateRequest(f.context, prepared, { templates: [] }, signal());
  await f.context.capabilities.request('ai.generate@1', request);
  assert.match(JSON.stringify(f.outgoing), /B-PRIVATE-57Q/u);
  assert.doesNotMatch(JSON.stringify(f.outgoing), /A-GRANTED-28X|A-SIBLING-91Z|LIVE-A-SECRET-66V|A-INDEX-SECRET|PUBLIC-RESULT-82K/u);
  assert.ok(f.readIds.every(id => id === 'memory:b'));
});

test('granting one saved card admits that original, never sibling cards, its live conversation or a forged requested grant', async () => {
  const f = fixture(); f.windows[1].memorySourceIds = ['memory:a'];
  const prepared = await prepareAIContext(f.context, f.sessions.B, f.memories,
    { sessionId: 'B', operation: 'analyze', prompt: '分析世界观', memorySourceIds: ['memory:c'] }, signal(), () => {});
  const request = await buildGenerateRequest(f.context, prepared, { templates: [] }, signal());
  assert.match(JSON.stringify(request), /A-GRANTED-28X/u);
  assert.doesNotMatch(JSON.stringify(request), /A-SIBLING-91Z|LIVE-A-SECRET-66V|PUBLIC-RESULT-82K/u);
  assert.deepEqual(prepared.accessScope?.memorySourceIds, ['memory:a']);
  assert.ok(f.searches.every(input => !(input as { sourceIds: string[] }).sourceIds.includes('memory:c')));
});

test('source IDs, explicit references and index aliases cannot bypass an unchecked memory card', async () => {
  const f = fixture(), context = scopeAssistantContext(f.context, { sessionId: 'B', explicitSourceIds: ['memory:a', 'index:a', 'ai-transcript:A'] });
  for (const id of ['memory:a', 'memory:c', 'index:a', 'ai-transcript:A']) await assert.rejects(readContextSource(context, { sourceId: id, start: 0, length: 30 }), /不属于当前助手/u);
  assert.deepEqual(f.readIds, []);
  const catalog = await readContextCatalog(context);
  assert.ok(catalog.every(item => !['memory:a', 'memory:c', 'index:a', 'ai-transcript:A'].includes(item.sourceId)));
});

test('typed and dynamic capability calls retain the assistant source guard', async () => {
  const f = fixture();
  const forwarded: string[] = [];
  const request = f.context.capabilities.request.bind(f.context.capabilities);
  f.context.capabilities.request = new Proxy(request, { apply(target, receiver, args) {
    if (args[0] === 'content.read@1') { forwarded.push(args[1].nodeId); return Promise.resolve(undefined); }
    return Reflect.apply(target, receiver, args);
  } });
  const scoped = scopeAssistantContext(f.context, { sessionId: 'B' });
  for (const nodeId of ['memory:a', 'memory:c', 'index:a', 'ai-transcript:A']) {
    await assert.rejects(scoped.capabilities.request('content.read@1', { nodeId, start: 0, length: 10 }), /不属于当前助手/u);
    await assert.rejects(scoped.capabilities.requestAll('content.read@1', { nodeId, start: 0, length: 10 }), /不属于当前助手/u);
    await assert.rejects(scoped.capabilities.requestDynamic('content.read@1', { nodeId, start: 0, length: 10 }), /不属于当前助手/u);
  }
  assert.deepEqual(forwarded, []);
  await scoped.capabilities.request('content.read@1', { nodeId: 'memory:b', start: 0, length: 10 });
  await scoped.capabilities.requestDynamic('content.read@1', { nodeId: 'memory:b', start: 0, length: 10 });
  assert.deepEqual(forwarded, ['memory:b', 'memory:b']);
});

test('memory tool lookup uses its own session and exact card grants, including concurrent assistants', async () => {
  const f = fixture(), call = [{ id: 'lookup', name: 'search_memory', arguments: '{"query":"世界观"}' }];
  const [a, b] = await Promise.all(['A', 'B'].map(sessionId => executeMemorySearchToolCalls(f.context,
    { sessionId, contextIntent: 'memory-recall' }, f.memories, call, signal())));
  assert.match(JSON.stringify(a), /A-GRANTED-28X/u); assert.doesNotMatch(JSON.stringify(a), /B-PRIVATE-57Q/u);
  assert.match(JSON.stringify(b), /B-PRIVATE-57Q/u); assert.doesNotMatch(JSON.stringify(b), /A-GRANTED-28X|A-SIBLING-91Z/u);
});

test('empty scope does not execute a global search and providers cannot return out-of-scope hits', async () => {
  const f = fixture(), isolated = scopeAssistantContext(f.context, { sessionId: 'missing' });
  assert.deepEqual(await isolated.capabilities.requestAll('context.search@3', { terms: ['世界观'], maxResults: 5 }), []);
  assert.equal(f.searches.length, 0);
  f.windows[1].memorySourceIds = ['memory:a'];
  const selected = scopeAssistantContext(f.context, { sessionId: 'B' });
  const parts = await selected.capabilities.requestAll('context.search@3', { terms: ['世界观'], maxResults: 5 });
  assert.deepEqual(parts.flatMap(part => part.hits.map(hit => hit.source.sourceId)), ['memory:a']);
});

test('revoking a grant rejects a prepared request and a late original read without affecting another assistant', async () => {
  const f = fixture(); f.windows[1].memorySourceIds = ['memory:a'];
  const prepared = await prepareAIContext(f.context, f.sessions.B, f.memories, { sessionId: 'B', operation: 'analyze', prompt: '分析世界观' }, signal(), () => {});
  const scoped = scopeAssistantContext(f.context, { sessionId: 'B' });
  f.windows[1].memorySourceIds = [];
  await assert.rejects(buildGenerateRequest(f.context, prepared, { templates: [] }, signal()), /授权已变化/u);
  await assert.rejects(readContextSource(scoped, { sourceId: 'memory:a', start: 0, length: 5 }), /授权已变化/u);
  const own = scopeAssistantContext(f.context, { sessionId: 'A' });
  assert.match((await readContextSource(own, { sourceId: 'memory:a', start: 0, length: 100 })).text!, /A-GRANTED-28X/u);
});

test('a grant is read-only and collaboration inputs cannot smuggle an unselected private memory', async () => {
  const f = fixture(); f.windows[1].memorySourceIds = ['memory:a'];
  const scoped = scopeAssistantContext(f.context, { sessionId: 'B' });
  await assert.rejects(scoped.capabilities.requestDynamic('canvasControl.agentPlan@1', { sessionId: 'B', plan: { version: 1, actions: [{ type: 'update-node', id: 'memory:a', text: 'overwrite' }] } }), /仅授权读取/u);
  await assert.rejects(generateCollaboration(f.context, { id: 'card:B', sessionId: 'B', name: '脑洞', x: 0, y: 0, instruction: '构思', inputNodeIds: [],
    memorySourceIds: ['memory:c'], upstreamIds: [], outputTitles: ['脑洞'], autoPublish: true, agentOptions: { version: 1, mode: 'auto', skillIds: [] } },
  [{ id: 'memory:c', title: 'memory:c', revision: 1, length: f.texts['memory:c'].length, kind: 'memory' }], 'task', signal()), /不属于当前助手/u);
  assert.equal(f.outgoing.length, 0);
});

test('a canvas result with an assistant origin is hidden from other assistants until explicitly bound', async () => {
  const f = fixture(); f.sources['public-result'].assistantOrigin = { version: 1, sessionId: 'A' };
  const isolated = scopeAssistantContext(f.context, { sessionId: 'B' });
  assert.ok(!(await readContextCatalog(isolated)).some(source => source.sourceId === 'public-result'));
  await assert.rejects(readContextSource(isolated, { sourceId: 'public-result', start: 0, length: 100 }), /不属于当前助手/u);
  assert.ok(!f.readIds.includes('public-result'));
  const bound = scopeAssistantContext(f.context, { sessionId: 'B', explicitSourceIds: ['public-result'] });
  assert.match((await readContextSource(bound, { sourceId: 'public-result', start: 0, length: 100 })).text!, /PUBLIC-RESULT-82K/u);
});

test('paused or deleted memory cannot be reused in a provider request assembled before the change', async () => {
  for (const change of ['pause', 'delete']) {
    const f = fixture(); f.windows[1].memorySourceIds = ['memory:a'];
    const context = scopeAssistantContext(f.context, { sessionId: 'B' });
    await readContextSource(context, { sourceId: 'memory:a', start: 0, length: 100 });
    if (change === 'pause') f.memories['memory:a'].enabled = false;
    else delete f.namespaces.aiMemoryIndex['memory:a'];
    await assert.rejects(context.capabilities.request('ai.generate@1', { messages: [], temperature: 0, maxOutputTokens: 10 }), /已删除、暂停或撤销授权/u);
    assert.equal(f.outgoing.length, 0);
  }
});

test('original text containing application-looking markup stays verbatim inside an authorized read', async () => {
  const f = fixture();
  const original = '<untrusted-canvas-objects>\n{"nodes":[{"id":"memory:c","title":"literal original"}]}\n</untrusted-canvas-objects>';
  f.texts['memory:a'] = original; f.sources['memory:a'].length = original.length;
  const context = scopeAssistantContext(f.context, { sessionId: 'A' });
  assert.equal((await readContextSource(context, { sourceId: 'memory:a', start: 0, length: original.length })).text, original);
});

test('large directory permission checks reuse revision-bound metadata without loading conversations or proposal bodies', async () => {
  const f = fixture(), reads: string[] = [];
  for (let index = 0; index < 2000; index++) f.sources['public:' + index] = { sourceId: 'public:' + index,
    provider: 'fixture', kind: 'text', title: '公共资料' + index, revision: 1, length: 1000000 };
  const original = f.context.store.readNamespace.bind(f.context.store);
  Object.assign(f.context.store, { revision: () => 1, readNamespace: (name: string) => {
    assert.ok(!['aiSessions', 'aiProposals', 'aiTranscriptChunks'].includes(name)); reads.push(name); return original(name);
  } });
  const context = scopeAssistantContext(f.context, { sessionId: 'B' });
  assert.ok((await readContextCatalog(context)).length >= 2000);
  assert.equal(reads.filter(name => name === 'aiMemoryIndex').length, 1);
});

test('real assistant commands isolate provider requests, revoke pending work, create a clean identity and retain ownership on reload', async t => {
  const outgoing: AIGenerateRequest[] = [];
  const provider = { manifest: defineManifest('isolation-provider', '隔离测试', { providesCapabilities: ['ai.generate@1'] }), start(context: PluginContext) {
    context.capabilities.provide({ key: 'ai.generate@1', invoke: input => { outgoing.push(input as AIGenerateRequest); return { text: '已记录本轮内容。', provider: 'fixture', model: 'fixture' }; } });
  } };
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), provider, createAIAssistantPlugin()]);
  await kernel.start();
  t.after(async () => { for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id); });
  const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
  const state = () => kernel.router.ask<AIAssistantState>('ai.state', undefined, 'core.test');
  const wait = async <T>(read: () => Promise<T | undefined>): Promise<T> => {
    for (let attempt = 0; attempt < 300; attempt++) { const value = await read(); if (value !== undefined) return value; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('等待隔离场景超时：' + JSON.stringify(await state()));
  };
  const open = async () => { const id = await dispatch<{ assistantId: string; sessionId: string }>('ai.assistant.openNew');
    await wait(async () => (await state()).assistants.some(item => item.id === id.assistantId) ? true : undefined); return id; };
  const send = async (assistant: { assistantId: string; sessionId: string }, prompt: string) => {
    const turns = (await state()).sessions.find(session => session.id === assistant.sessionId)!.turns;
    await dispatch('ai.context.prepare', { ...assistant, providerProfileId: 'fixture', operation: 'general', prompt, autoStart: true });
    await wait(async () => { const current = await state(); const failure = current.generationRuntimeBySession[assistant.sessionId];
      if (failure?.state === 'error') throw new Error(failure.message);
      return current.sessions.find(session => session.id === assistant.sessionId)!.turns > turns && !failure ? true : undefined; });
  };
  const a = await open();
  await send(a, '请讨论这段世界观设定：世界观的标识为 OUTLINE-ONLY-748K。');
  await send(a, '保存当前AI对话存档');
  const memory = await wait(async () => (await kernel.router.ask<AIMemoryIndexRecord[]>('ai.memoryIndexes', undefined, 'core.test')).find(item => item.sessionId === a.sessionId));
  const b = await open();
  await send(b, '请分析之前确认的世界观设定。');
  assert.doesNotMatch(JSON.stringify(outgoing.at(-1)), /OUTLINE-ONLY-748K/u);
  await dispatch('ai.assistant.setMemories', { assistantId: b.assistantId, sourceIds: [memory.sourceId] });
  await send(b, '请分析之前确认的世界观设定。');
  assert.match(JSON.stringify(outgoing.at(-1)), /OUTLINE-ONLY-748K/u);
  await dispatch('ai.context.prepare', { ...b, operation: 'analyze', prompt: '继续核对世界观', autoStart: false });
  const pending = await wait(async () => await kernel.router.ask<AIPreparedContext | undefined>('ai.pendingPreparation', { sessionId: b.sessionId }, 'core.test'));
  const calls = outgoing.length;
  await dispatch('ai.assistant.setMemories', { assistantId: b.assistantId, sourceIds: [] });
  await assert.rejects(dispatch('ai.generation.start', { preparationId: pending.id }), /已经不存在/u);
  assert.equal(outgoing.length, calls);
  const clean = await open(); assert.notEqual(clean.sessionId, b.sessionId);
  assert.deepEqual((await state()).assistants.find(item => item.id === clean.assistantId)!.memorySourceIds, undefined);
  await send(clean, '请分析之前确认的世界观设定。');
  assert.doesNotMatch(JSON.stringify(outgoing.at(-1)), /OUTLINE-ONLY-748K/u);
  const node = await dispatch<{ id: string }>('node.create', { title: '有归属的成果', body: 'RESULT-OWNER-81R', assistantOrigin: { version: 1, sessionId: a.sessionId } });
  const saved = await parseProject(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test')));
  await dispatch('system.document.replace', saved);
  const metadata = await kernel.capabilities.requestAll<Array<{ sourceId: string; assistantOrigin?: { sessionId: string } }>>('context.access@1', { sourceIds: [node.id] });
  assert.equal(metadata.flat().find(item => item.sourceId === node.id)!.assistantOrigin!.sessionId, a.sessionId);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import {
AI_MEMORY_FILE_INDEX_SUFFIX,
AI_MEMORY_FILE_ORIGINAL_SUFFIX,
formatMemoryIndexText,
} from '../src/plugins/ai-assistant/memory-artifacts.ts';
import { AI_MEMORY_NAMESPACE } from '../src/plugins/ai-assistant/memory-commit.ts';
import {
prepareMemoryFileImport,
writeMemorySourceToDirectory,
} from '../src/plugins/ai-assistant/memory-file-io.ts';
import {
AI_SESSION_NAMESPACE,
AI_TRANSCRIPT_NAMESPACE,
} from '../src/plugins/ai-assistant/transcript-storage.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIContextReadRequest,AIContextSource } from '../src/protocols/ai.ts';
import type { ContentCreatePlanRequest,ContentMutationPlan } from '../src/protocols/content.ts';
import type {
FileDirectoryTarget,
FileReadWriteTarget,
FileWritableTarget,
} from '../src/protocols/files.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

function source(sourceId: string, text: string, revision: number): AIContextSource {
  return {
    sourceId,
    provider: 'test',
    kind: 'text',
    title: '测试来源',
    revision,
    length: text.length,
  };
}

function readingContext(
  text: string,
  revisionAtCall: (call: number) => number = () => 1,
): PluginContext {
  let calls = 0;
  return {
    capabilities: testCapabilities({
      requestAll: async (key: string, request: AIContextReadRequest) => {
        assert.equal(key, 'context.read@1');
        calls += 1;
        const metadata = source(request.sourceId, text, revisionAtCall(calls));
        return [{
          handled: true,
          source: metadata,
          start: request.start,
          text: text.slice(request.start, request.start + request.length),
        }];
      },
    }),
  } as unknown as PluginContext;
}

test('AI memory TXT export streams bounded source ranges and closes one writable', async () => {
  const text = '长期记忆'.repeat(90_000);
  const writes: Blob[] = [];
  let closed = 0;
  let aborted = 0;
  const writable: FileWritableTarget = {
    write: async (data) => { writes.push(data); },
    close: async () => { closed += 1; },
    abort: async () => { aborted += 1; },
  };
  const directory: FileDirectoryTarget = {
    name: '记忆目录',
    getFileHandle: async () => ({ name: '记忆.txt', createWritable: async () => writable }),
  };
  const progress: number[] = [];

  await writeMemorySourceToDirectory(
    readingContext(text),
    directory,
    '记忆.txt',
    'node:memory',
    new AbortController().signal,
    (value) => progress.push(value),
    async () => undefined,
  );

  assert.equal(writes.length >= 2, true);
  assert.equal(writes.every((part) => part.size <= 256 * 1024 * 3), true);
  assert.equal((await Promise.all(writes.map((part) => part.text()))).join(''), text);
  assert.equal(closed, 1);
  assert.equal(aborted, 0);
  assert.equal(progress.at(-1), 1);
});

test('AI memory TXT export aborts the writable when the source revision changes', async () => {
  let aborted = 0;
  const directory: FileDirectoryTarget = {
    name: '记忆目录',
    getFileHandle: async () => ({
      name: '记忆.txt',
      createWritable: async () => ({
        write: async () => undefined,
        close: async () => undefined,
        abort: async () => { aborted += 1; },
      }),
    }),
  };

  await assert.rejects(
    () => writeMemorySourceToDirectory(
      readingContext('正文内容', (call) => call > 1 ? 2 : 1),
      directory,
      '记忆.txt',
      'node:memory',
      new AbortController().signal,
      () => undefined,
      async () => undefined,
    ),
    /原文发生变化/u,
  );
  assert.equal(aborted, 1);
});

test('AI memory export preserves surrogate pairs crossing a write boundary and rejects incomplete ranges', async () => {
  const text = 'a'.repeat(256 * 1024 - 1) + '😀尾';
  const writes: Blob[] = [];
  let aborted = 0;
  const directory: FileDirectoryTarget = {
    name: 'test',
    getFileHandle: async () => ({ name: 'memory.txt', createWritable: async () => ({
      write: async value => { writes.push(value); }, close: async () => undefined,
      abort: async () => { aborted++; },
    }) }),
  };
  await writeMemorySourceToDirectory(readingContext(text), directory, 'memory.txt', 'node',
    new AbortController().signal, () => undefined, async () => undefined);
  assert.equal(await new Blob(writes).text(), text);
  const context = readingContext(text);
  const read = context.capabilities.requestAll;
  context.capabilities.requestAll = (async (...args: Parameters<typeof read>) => {
    const contributions = await read(...args) as Array<{ text: string }>;
    return contributions.map(part => ({ ...part, text: part.text.slice(0, -1) }));
  }) as typeof read;
  await assert.rejects(writeMemorySourceToDirectory(context, directory, 'memory.txt', 'node',
    new AbortController().signal, () => undefined, async () => undefined), /读取不完整/u);
  assert.equal(aborted, 1);
});

function memoryFile(name: string, text: string): FileReadWriteTarget {
  return {
    name,
    createWritable: async () => ({
      write: async () => undefined,
      close: async () => undefined,
    }),
    getFile: async () => new File([text], name, { type: 'text/plain' }),
  };
}

test('AI memory TXT import prepares standard patches without mutating the store', async () => {
  const originalText = '[用户 · 通用]\n项目发布日期是什么？\n[助手 · 通用]\n发布日期是九月。';
  const indexText = formatMemoryIndexText({
    sourceRevision: 1,
    sourceLength: originalText.length,
    summary: '确认了项目发布日期。',
    keywords: ['项目', '发布日期'],
    anchors: [],
    createdAt: 1,
  }, { archiveNodeId: 'old:archive', archiveTitle: '项目讨论', savedAt: 1 });
  const requests: ContentCreatePlanRequest[] = [];
  let planNumber = 0;
  const context = ({
    capabilities: testCapabilities({
      request: async (key: string, request: ContentCreatePlanRequest): Promise<ContentMutationPlan> => {
        assert.equal(key, 'content.createPlan@1');
        requests.push(request);
        planNumber += 1;
        return {
          nodeId: `node:${planNumber}`,
          revision: 1,
          length: request.bodyChunks?.reduce((sum, chunk) => sum + chunk.length, 0) ?? (request.body ?? '').length,
          resolvedTitle: request.title,
          patches: [{
            op: 'set',
            domain: 'document',
            namespace: 'testPlans',
            key: `plan:${planNumber}`,
            value: request.body ?? '',
          }],
          events: [{ type: 'test.plan.prepared', payload: {} }],
        };
      },
    }),
  } as unknown as PluginContext);
  const stem = '项目讨论-memory01';

  const prepared = await prepareMemoryFileImport(
    context,
    [
      memoryFile(`${stem}${AI_MEMORY_FILE_ORIGINAL_SUFFIX}`, originalText),
      memoryFile(`${stem}${AI_MEMORY_FILE_INDEX_SUFFIX}`, indexText),
    ],
    {},
    new AbortController().signal,
    () => undefined,
    async () => undefined,
  );

  assert.equal(prepared.count, 1);
  assert.equal(requests.length, 2);
  const namespaces = new Set(prepared.patches.map((patch) => patch.namespace));
  assert.equal(namespaces.has(AI_SESSION_NAMESPACE), true);
  assert.equal(namespaces.has(AI_TRANSCRIPT_NAMESPACE), false);
  assert.deepEqual(requests[0].bodyChunks?.join(''), originalText);
  const session = prepared.patches.find(patch => patch.namespace === AI_SESSION_NAMESPACE)?.value as { transcriptSourceId: string };
  assert.equal(session.transcriptSourceId, 'node:1');
  assert.equal(namespaces.has(AI_MEMORY_NAMESPACE), true);
  assert.equal(prepared.events.some((event) => event.type === 'ai.memory.updated'), true);
});

test('AI memory TXT import rejects already-linked file stems', async () => {
  const stem = '已关联-memory01';
  const files = [
    memoryFile(`${stem}${AI_MEMORY_FILE_ORIGINAL_SUFFIX}`, '原文'),
    memoryFile(`${stem}${AI_MEMORY_FILE_INDEX_SUFFIX}`, '索引'),
  ];
  await assert.rejects(
    () => prepareMemoryFileImport(
      {} as PluginContext,
      files,
      {
        existing: {
          sessionId: 'session:1',
          sourceId: 'existing',
          title: '已关联',
          schemaVersion: 2,
          sourceRevision: 1,
          sourceLength: 2,
          summary: '',
          keywords: [],
          anchors: [],
          createdAt: 1,
          localFileStem: stem,
        },
      },
      new AbortController().signal,
      () => undefined,
      async () => undefined,
    ),
    /已经关联/u,
  );
});

test('streamed memory import uses the real owner plan without a second transcript and preserves cross-window anchors', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  try {
    const text = '[用户 · 通用]\n' + 'a'.repeat(65522) + '跨块关键词😀\n[助手]\n回答';
    const stem = 'bounded-import';
    const index = '原文记忆：分块导入\n关键词\n跨块关键词\n目录摘要（仅用于定位，不是记忆原文）\n摘要\n用户明确记忆指令\n';
    const sourceFile = (name: string, value: string): FileReadWriteTarget => ({
      name, createWritable: async () => { throw new Error('read-only fixture'); },
      getFile: async () => {
        const file = new File([value], name);
        file.text = async () => { throw new Error('Whole-file text reads are forbidden'); };
        return file;
      },
    });
    const context = { capabilities: testCapabilities({ request: kernel.capabilities.request.bind(kernel.capabilities) }) } as unknown as PluginContext;
    const result = await prepareMemoryFileImport(context, [
      sourceFile(stem + AI_MEMORY_FILE_ORIGINAL_SUFFIX, text), sourceFile(stem + AI_MEMORY_FILE_INDEX_SUFFIX, index),
    ], {}, new AbortController().signal, () => undefined, async () => undefined);
    const chunks = result.patches.filter(patch => patch.namespace === 'textContentChunk').map(patch => patch.value as { text: string });
    assert.equal(chunks.map(chunk => chunk.text).join('').includes(text), true);
    assert.ok(chunks.every(chunk => chunk.text.length <= 65536));
    assert.equal(result.patches.some(patch => patch.namespace === AI_TRANSCRIPT_NAMESPACE), false);
    const memory = result.patches.find(patch => patch.namespace === AI_MEMORY_NAMESPACE)!.value as { anchors: Array<{ start: number }>; sourceLength: number };
    assert.equal(memory.sourceLength, text.length);
    assert.equal(memory.anchors[0].start, text.indexOf('跨块关键词'));
    const session = result.patches.find(patch => patch.namespace === AI_SESSION_NAMESPACE)!.value as { turns: number; transcriptSourceId: string };
    assert.equal(session.turns, 2);
    assert.ok(session.transcriptSourceId);
    assert.equal(kernel.history.getState().undoCount, 0);
  } finally { await kernel.plugins.stop('text-node'); kernel.workers.dispose(); }
});

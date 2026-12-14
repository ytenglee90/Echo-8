import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { createImportExportPlugin } from '../src/plugins/import-export/model.ts';
import type { ContentMetricsSnapshotV3, ContentMetricsSnapshotV4 } from '../src/protocols/content.ts';
import { countNonWhitespaceGraphemes } from '../src/services/text-metrics.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createStatisticsPlugin } from '../src/plugins/statistics/model.ts';
import type { SelectedTextStatistics } from '../src/protocols/statistics.ts';

test('versioned Markdown counts and text exports ignore source markup while raw metrics and saved content stay compatible', { timeout: 15000 }, async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createEditorPlugin(), createImportExportPlugin(), createSelectionPlugin(), createStatisticsPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const source = '# 标题\n**正文** [链接](https://example.com)\n- [x] 完成\n```js\na * b\n```';
  const plain = '标题\n正文 链接\n完成\na * b\n';
  const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { title: '文稿', body: source }, 'core.test');
  await kernel.router.dispatch('editor.open', { id }, 'core.test');
  const raw = await kernel.capabilities.request<ContentMetricsSnapshotV3>('content.metrics@3', { nodeIds: [id] });
  const readable = await kernel.capabilities.request<ContentMetricsSnapshotV4>('content.metrics@4', { nodeIds: [id] });
  assert.equal(raw.nonWhitespaceGraphemes, countNonWhitespaceGraphemes(source));
  assert.equal(readable.projection, 'markdown-text@1');
  assert.equal(readable.nonWhitespaceGraphemes, countNonWhitespaceGraphemes(plain));
  assert.equal(readable.utf16Units, source.length);
  await kernel.router.dispatch('selection.set', { items: [{ id, kind: 'text-node' }], mode: 'replace' }, 'core.test');
  const selected = await kernel.capabilities.request<SelectedTextStatistics>('statistics.selected@2');
  const legacy = await kernel.capabilities.request<SelectedTextStatistics>('statistics.selected@1');
  assert.equal(selected.nonWhitespaceGraphemes, readable.nonWhitespaceGraphemes);
  assert.equal(legacy.nonWhitespaceGraphemes, raw.nonWhitespaceGraphemes);
  const artifacts: Array<{ filename: string; blob: Blob }> = [];
  let ready: (() => void) | undefined;
  const release = kernel.router.subscribeSignal('core.test', 'file.artifact.ready', message => {
    artifacts.push(message.payload as { filename: string; blob: Blob }); ready?.();
  });
  try {
    const textReady = new Promise<void>(resolve => { ready = resolve; });
    await kernel.router.dispatch('file.exportText', { scope: 'current', nodeId: id }, 'core.test');
    await textReady;
    assert.equal(await artifacts[0].blob.text(), '文稿\n\n' + plain);
    const wordReady = new Promise<void>(resolve => { ready = resolve; });
    await kernel.router.dispatch('file.exportWord', { scope: 'current', nodeId: id }, 'core.test');
    await wordReady;
    const wordXml = new TextDecoder().decode(await artifacts[1].blob.arrayBuffer());
    assert.ok(wordXml.includes('正文 链接'));
    assert.ok(wordXml.includes('a * b'));
    assert.ok(!wordXml.includes('**正文**') && !wordXml.includes('https://example.com') && !wordXml.includes('```js'));
    const authority = await kernel.capabilities.request<{ text: string; revision: number }>('content.read@1', { nodeId: id, length: 10000 });
    assert.equal(authority.text, source);
    await kernel.router.dispatch('content.applyDelta', { nodeId: id, start: 0, deleteCount: 0, insert: '新增\n', expectedRevision: authority.revision }, 'core.test');
    assert.equal((await kernel.capabilities.request<ContentMetricsSnapshotV4>('content.metrics@4', { nodeIds: [id] })).nonWhitespaceGraphemes, readable.nonWhitespaceGraphemes + 2);
    await kernel.router.dispatch('history.undo', undefined, 'core.test');
    assert.equal((await kernel.capabilities.request<ContentMetricsSnapshotV4>('content.metrics@4', { nodeIds: [id] })).nonWhitespaceGraphemes, readable.nonWhitespaceGraphemes);
  } finally {
    release();
    for (const owner of ['statistics', 'selection', 'import-export', 'editor', 'text-node']) await kernel.plugins.stop(owner);
    kernel.workers.dispose();
  }
});

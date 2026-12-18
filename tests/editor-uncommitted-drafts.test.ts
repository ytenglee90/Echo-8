import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { UncommittedEditorDrafts } from '../src/plugins/editor/uncommitted-drafts.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';

test('failed input retains the entire queued draft and the last successfully committed base', () => {
  const drafts = new UncommittedEditorDrafts();
  drafts.preview('node', '原文', '原文甲', 0);
  drafts.preview('node', '原文甲', '原文甲乙', 0);
  drafts.committed('node', '原文甲');
  drafts.fail('node', '原文甲', '原文甲乙', 0);
  drafts.preview('node', '原文甲乙', '原文甲乙丙', 0);
  assert.deepEqual(drafts.get('node'), { base: '原文甲', body: '原文甲乙丙', windowStart: 0 });
  assert.equal(drafts.failures.has('node'), true);
  assert.throws(() => drafts.preview('node', '', '另一窗口', 100), /尚未保存/u);
  drafts.resume('node');
  drafts.committed('node', '原文甲乙丙');
  assert.equal(drafts.get('node'), undefined);
  assert.equal(drafts.failures.size, 0);
});

test('draft recovery is ephemeral and document replacement prevents reuse of a repeated node ID', () => {
  const drafts = new UncommittedEditorDrafts();
  drafts.fail('node', '旧书', '旧书草稿', 256 * 1024);
  const epoch = drafts.epoch;
  let changes = 0;
  const remove = drafts.subscribe(() => changes++);
  drafts.replaceDocument();
  assert.notEqual(drafts.epoch, epoch);
  assert.equal(drafts.get('node'), undefined);
  assert.equal(drafts.failures.size, 0);
  drafts.fail('node', '新书', '新书输入', 0);
  drafts.discard('node');
  assert.equal(drafts.get('node'), undefined);
  assert.equal(changes, 3);
  remove();
});

test('uncommitted owner input vetoes book replacement before state or history changes', async () => {
  let drafts!: UncommittedEditorDrafts;
  const kernel = new ApplicationKernel([createTextNodePlugin(), createEditorPlugin((_mount, value) => {
    drafts = value; return {};
  })], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body: '已提交正文' }, 'core.test');
  drafts.fail(id, '已提交正文', '已提交正文和失败输入', 0);
  const before = await kernel.router.ask('system.project.source', undefined, 'core.test');
  await assert.rejects(kernel.router.dispatch('system.document.new', undefined, 'core.test'), /尚未保存的输入/u);
  assert.deepEqual(await kernel.router.ask('system.project.source', undefined, 'core.test'), before);
  // Hiding or unmounting a view does not dispose the plugin-owned draft.
  await kernel.router.dispatch('editor.closeAll', undefined, 'core.test');
  await assert.rejects(kernel.router.dispatch('system.document.new', undefined, 'core.test'), /尚未保存的输入/u);
  drafts.discard(id);
  await kernel.router.dispatch('system.document.new', undefined, 'core.test');
  assert.equal(drafts.get(id), undefined);
  assert.equal(kernel.history.getState().undoCount, 0);
});

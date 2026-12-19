import assert from 'node:assert/strict';
import test from 'node:test';
import type { ShortcutOverride } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { MARKDOWN_OPERATIONS } from '../src/plugins/editor/markdown-operations.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { createShortcutCenterPlugin } from '../src/plugins/shortcut-center/model.ts';
import { buildOperationRows } from '../src/plugins/shortcut-center/operation-rows.ts';
import { normalizeShortcutPreferences } from '../src/plugins/shortcut-center/shortcut-preferences.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { EditorMarkdownIntent } from '../src/protocols/editor.ts';

test('Markdown replaces typography bindings with 17 editable, versioned actions and releases them on stop', { timeout: 5000 }, async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createEditorPlugin(), createShortcutCenterPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const received: EditorMarkdownIntent[] = [];
  const release = kernel.router.subscribeSignal('core.test', 'editor.markdown.requested@1', message => { received.push(message.payload as EditorMarkdownIntent); });
  try {
    const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body: '正文' }, 'core.test');
    await kernel.router.dispatch('editor.open', { id }, 'core.test');
    const rows = buildOperationRows(kernel.ui.listActions(), kernel.ui.listShortcuts()).filter(row => row.category === 'Markdown 写作');
    assert.equal(rows.length, 17);
    assert.ok(!kernel.ui.listShortcuts().some(row => row.owner === 'editor' && /字号|字重|行距|字距|缩进|格式刷|清除文本格式/u.test(row.label)));
    for (const operation of MARKDOWN_OPERATIONS) {
      const binding = kernel.ui.listShortcuts().find(row => row.owner === 'editor' && row.id === operation.id)!;
      assert.ok(binding.allowInEditable);
      assert.equal(binding.chord, '');
      assert.equal(await kernel.router.dispatch(operation.command, undefined, 'core.test'), true);
      assert.equal(received.at(-1)?.action, operation.action);
      await assert.rejects(kernel.router.dispatch(operation.command, { unexpected: true }, 'core.test'), /Invalid command payload/u);
    }
    await kernel.router.dispatch('shortcuts.setOverride', { targetOwner: 'editor', targetId: 'editor.markdown-bold-shortcut', chord: 'mod+alt+b' }, 'core.test');
    assert.equal(kernel.ui.listShortcuts().find(row => row.id === 'editor.markdown-bold-shortcut')?.chord, 'mod+alt+b');
    await kernel.router.dispatch('editor.enterImmersive', { id }, 'core.test');
    await kernel.router.dispatch('editor.markdown.bold@1', undefined, 'core.test');
    assert.equal(received.at(-1)?.immersive, true);
    await kernel.plugins.stop('editor');
    assert.equal(kernel.ui.listShortcuts().some(row => row.owner === 'editor'), false);
    assert.equal(kernel.resources.count('editor'), 0);
    await kernel.plugins.start('editor');
    assert.equal(kernel.ui.listShortcuts().filter(row => row.owner === 'editor' && row.category === 'Markdown 写作').length, 17);
  } finally {
    release();
    for (const owner of ['shortcut-center', 'editor', 'text-node']) await kernel.plugins.stop(owner);
    kernel.workers.dispose();
  }
});

test('retiring old typography settings keeps Markdown bindings and unknown extension preferences', () => {
  const settings: ShortcutOverride[] = [
    { targetOwner: 'editor', targetId: 'editor.font-weight-increase-shortcut', chord: 'mod+b' },
    { targetOwner: 'editor', targetId: 'editor.format-brush-shortcut', chord: 'mod+alt+p' },
    { targetOwner: 'editor', targetId: 'editor.markdown-bold-shortcut', chord: 'mod+alt+b' },
    { targetOwner: 'extension', targetId: 'editor.font-weight-increase-shortcut', chord: 'mod+alt+9' },
  ];
  assert.deepEqual(normalizeShortcutPreferences(settings), settings.slice(2));
});

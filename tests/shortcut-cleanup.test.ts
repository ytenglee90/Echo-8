import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createMinimapPlugin } from '../src/plugins/minimap/model.ts';
import { createRetrievalSettingsPlugin } from '../src/plugins/retrieval-settings/model.ts';
import { createShortcutCenterPlugin } from '../src/plugins/shortcut-center/model.ts';
import { buildOperationRows } from '../src/plugins/shortcut-center/operation-rows.ts';
import type { PluginDefinition, ShortcutOverride } from '../src/core/contracts.ts';
import type { MinimapState } from '../src/protocols/minimap.ts';

async function setup(t: TestContext) {
  const viewport: PluginDefinition = { manifest: defineManifest('test-viewport', 'test viewport', {
    providesCapabilities: ['canvas.camera@1', 'canvas.viewport@1'],
  }), start(context) {
    context.capabilities.provide({ key: 'canvas.camera@1', invoke: () => ({ x: 0, y: 0, zoom: 1 }) });
    context.capabilities.provide({ key: 'canvas.viewport@1', invoke: () => ({ width: 1000, height: 700 }) });
  } };
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), viewport, createMinimapPlugin(),
    createRetrievalSettingsPlugin(), createShortcutCenterPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  t.after(async () => {
    for (const p of kernel.plugins.list().reverse()) if (p.status === 'active') await kernel.plugins.stop(p.id);
    kernel.workers.dispose();
  });
  const dispatch = <T = unknown>(type: string, input?: unknown) => kernel.router.dispatch<T>(type, input, 'core.test');
  const map = () => kernel.capabilities.request<MinimapState>('minimap.state@1');
  return { kernel, dispatch, map };
}

test('only one minimap operation remains and managed Escape closes the most recent surface without document edits', async t => {
  const h = await setup(t), before = h.kernel.store.snapshot().document, history = h.kernel.history.getState();
  const rows = buildOperationRows(h.kernel.ui.listActions(), h.kernel.ui.listShortcuts());
  assert.equal(rows.filter(x => x.owner === 'minimap').length, 1);
  assert.equal(rows.filter(x => x.owner === 'minimap')[0]!.shortcuts.length, 1);
  assert.equal(h.kernel.ui.listShortcuts().some(x => /^(关闭|退出)/u.test(x.label)), false);
  await h.dispatch('minimap.open'); await h.dispatch('shortcuts.open');
  await h.dispatch('system.ui.escape');
  await h.dispatch('minimap.open'); // Wait behind the queued close and reactivate navigation.
  assert.equal((await h.kernel.router.ask<{ open: boolean }>('shortcuts.state', undefined, 'core.test')).open, false);
  assert.equal((await h.map()).open, true);
  await h.dispatch('system.ui.escape');
  for (let i = 0; (await h.map()).open && i < 50; i++) await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal((await h.map()).open, false);
  assert.deepEqual(h.kernel.store.snapshot().document, before);
  assert.deepEqual(h.kernel.history.getState(), history);
  await h.dispatch('minimap.open'); await h.kernel.plugins.stop('minimap');
  assert.equal(h.kernel.ui.closableSurfaces().some(x => x.owner === 'minimap'), false);
  await h.kernel.plugins.start('minimap');
  assert.equal(h.kernel.ui.closableSurfaces()[0]?.closeCommand, 'minimap.close');
});

test('local and account restores retire only known close bindings and migrate the old minimap open setting', async t => {
  const h = await setup(t);
  const old: ShortcutOverride[] = [
    { targetOwner: 'retrieval-settings', targetId: 'retrieval-settings.close-shortcut', chord: 'mod+alt+8' },
    { targetOwner: 'minimap', targetId: 'minimap.open-shortcut', chord: 'mod+alt+8' },
    { targetOwner: 'extension', targetId: 'extension.close-shortcut', chord: 'mod+alt+9' },
  ];
  const read = () => h.kernel.router.ask<{ overrides: ShortcutOverride[] }>('shortcuts.state', undefined, 'core.test');
  await h.dispatch('shortcuts.restorePreferences', { overrides: old });
  assert.deepEqual((await read()).overrides, [
    { targetOwner: 'minimap', targetId: 'minimap.toggle-shortcut', chord: 'mod+alt+8' }, old[2],
  ]);
  assert.equal(h.kernel.ui.listShortcuts().find(x => x.id === 'minimap.toggle-shortcut')?.chord, 'mod+alt+8');
  await h.dispatch('shortcuts.applyAccountSettings', { overrides: [...old,
    { targetOwner: 'minimap', targetId: 'minimap.toggle-shortcut', disabled: true }] });
  assert.deepEqual((await read()).overrides, [old[2], { targetOwner: 'minimap', targetId: 'minimap.toggle-shortcut', disabled: true }]);
  assert.equal(h.kernel.ui.listShortcuts().find(x => x.id === 'minimap.toggle-shortcut')?.disabled, true);
  await h.dispatch('shortcuts.restorePreferences', { overrides: (await read()).overrides });
  assert.equal((await read()).overrides.length, 2);
  await assert.rejects(h.dispatch('shortcuts.setOverride', old[0]), /不可用/u);
  await assert.rejects(h.dispatch('shortcuts.setOverride', old[1]), /不可用/u);
});

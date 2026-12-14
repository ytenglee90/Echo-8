import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import type { PluginDefinition, RegisteredAction, RegisteredShortcut } from '../src/core/contracts.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createRetrievalSettingsPlugin } from '../src/plugins/retrieval-settings/model.ts';
import { buildOperationRows } from '../src/plugins/shortcut-center/operation-rows.ts';
import { PLUGIN_CATALOG_CHANGED } from '../src/protocols/ui.ts';

for (const kind of ['action', 'shortcut', 'ui'] as const) {
  test(`${kind} registration rejects an undeclared command and rolls back all contributions`, async () => {
    let writes = 0;
    const kernel = new ApplicationKernel([]);
    await kernel.start();
    kernel.router.registerCommand('core.target', { type: 'target.write', handle: () => { writes++; return {}; } });
    const bad: PluginDefinition = {
      manifest: defineManifest('bad-registration', 'bad-registration', {
        commands: ['bad.own'], actions: ['valid.action', 'bad.action'], shortcuts: ['valid.shortcut', 'bad.shortcut'],
        ui: ['valid.button', 'bad.button'], permissions: ['ui.action.register', 'ui.shortcut.register', 'ui.top.contribute'],
      }),
      start(context) {
        context.commands.register({ type: 'bad.own', handle: () => ({}) });
        context.ui.action({ id: 'valid.action', label: 'valid', command: 'bad.own', category: '测试' });
        context.ui.shortcut({ id: 'valid.shortcut', label: 'valid', command: 'bad.own' });
        context.ui.contribute({ id: 'valid.button', slot: 'top.primary', kind: 'button', label: 'valid', command: 'bad.own' });
        if (kind === 'action') context.ui.action({ id: 'bad.action', label: 'bad', command: 'target.write', category: '测试' });
        else if (kind === 'shortcut') context.ui.shortcut({ id: 'bad.shortcut', label: 'bad', command: 'target.write' });
        else context.ui.contribute({ id: 'bad.button', slot: 'top.primary', kind: 'button', label: 'bad', command: 'target.write' });
      },
    };
    kernel.plugins.register(bad);
    await assert.rejects(kernel.plugins.start('bad-registration'), /did not declare/u);
    assert.equal(kernel.ui.listActions().length, 0);
    assert.equal(kernel.ui.listShortcuts().length, 0);
    assert.equal(kernel.ui.list('top.primary').length, 0);
    assert.equal(kernel.resources.count('bad-registration'), 0);
    assert.equal(writes, 0);
  });
}

test('an action requiring arguments fails before queue acknowledgement; an unavailable target cannot run', async () => {
  let calls = 0;
  const extension: PluginDefinition = {
    manifest: defineManifest('argument-action', 'argument-action', {
      commands: ['argument.run'], actions: ['argument.action'], permissions: ['ui.action.register'],
    }),
    start(context) {
      context.commands.register<{ amount: number }>({ type: 'argument.run',
        validate: (value): value is { amount: number } => typeof value === 'object' && value !== null &&
          (value as { amount: unknown }).amount === 2,
        handle: () => { calls++; return {}; },
      });
      context.ui.action({ id: 'argument.action', label: '参数动作', command: 'argument.run', category: '测试',
        localTool: { version: 1, effect: 'workspace', inputSchema: { type: 'object' }, resultMode: 'returned' } });
    },
  };
  const kernel = new ApplicationKernel([extension]);
  await kernel.start();
  const target = { owner: 'argument-action', id: 'argument.action' };
  await assert.rejects(kernel.router.dispatch('system.action.execute', target, 'core.test'), /requires parameters/u);
  await assert.rejects(kernel.router.dispatch('system.action.execute', { ...target, arguments: {} }, 'core.test'), /Invalid command payload/u);
  assert.equal(calls, 0);
  await kernel.router.dispatch('system.action.invoke@1', { ...target, arguments: { amount: 2 } }, 'core.test');
  assert.equal(calls, 1);
  await kernel.plugins.stop('argument-action');
  await assert.rejects(kernel.router.dispatch('system.action.invoke@1', { ...target, arguments: { amount: 2 } }, 'core.test'));
  assert.equal(calls, 1);
});

test('new owner operations are unbound, callable through the catalog, and cleaned up on pause/restart', async () => {
  const kernel = new ApplicationKernel([createRetrievalSettingsPlugin()]);
  await kernel.start();
  for (const owner of ['retrieval-settings']) {
    const shortcuts = kernel.ui.listShortcuts().filter(shortcut => shortcut.owner === owner);
    assert.equal(shortcuts.length, 1);
    assert.ok(shortcuts.every(shortcut => !shortcut.chord));
    const action = kernel.ui.listActions().find(action => action.owner === owner)!;
    assert.ok(action);
    await kernel.router.dispatch('system.action.execute', { owner, id: action.id }, 'core.test');
    // A queued system action completes ahead of the next formal command.
    await kernel.router.dispatch('system.ui.escape', undefined, 'core.test');
    await kernel.plugins.pause(owner);
    assert.equal(kernel.ui.listShortcuts().some(shortcut => shortcut.owner === owner), false);
    assert.equal(kernel.ui.listActions().some(action => action.owner === owner), false);
    assert.equal(kernel.resources.count(owner), 0);
    await kernel.plugins.start(owner);
    assert.equal(kernel.ui.listShortcuts().filter(shortcut => shortcut.owner === owner).length, 1);
  }
  assert.equal(kernel.history.getState().undoCount, 0);
});

test('plugin inventory invalidates when another caller starts, pauses or stops a plugin', async () => {
  const kernel = new ApplicationKernel([]);
  await kernel.start();
  const observed: string[] = [];
  const dispose = kernel.router.subscribeSignal('core.test', PLUGIN_CATALOG_CHANGED, message => {
    assert.deepEqual(message.payload, { version: 1 });
    observed.push(kernel.plugins.list().find(plugin => plugin.id === 'lifecycle-probe')!.status);
  });
  kernel.plugins.register({ manifest: defineManifest('lifecycle-probe', 'probe'), start() {} });
  await new Promise<void>(resolve => setImmediate(resolve));
  await kernel.plugins.start('lifecycle-probe');
  await kernel.plugins.pause('lifecycle-probe');
  await kernel.plugins.start('lifecycle-probe');
  await kernel.plugins.stop('lifecycle-probe');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.ok(observed.includes('validated'));
  assert.equal(observed.filter(status => status === 'active').length, 2);
  assert.ok(observed.includes('paused'));
  assert.equal(observed.at(-1), 'stopped');
  dispose();
});

test('shortcut rows merge command aliases and alternate bindings while retaining owner and hold boundaries', () => {
  const actions: RegisteredAction[] = ['primary', 'alias'].map(id => ({
    owner: 'example', id, label: id, command: 'example.run', category: '测试', keywords: [id + '-keyword'],
  }));
  const shortcut = (id: string, owner = 'example', mode: 'press' | 'hold' = 'press'): RegisteredShortcut => ({
    id, owner, command: 'example.run', label: id, mode, chord: '', baseChord: '', overridden: false, disabled: true,
  });
  const rows = buildOperationRows(actions, [shortcut('first'), shortcut('alternate'), shortcut('foreign', 'other'), shortcut('hold', 'example', 'hold')]);
  assert.equal(rows.length, 3);
  const merged = rows.find(row => row.label === 'primary')!;
  assert.deepEqual(merged.shortcuts.map(shortcut => shortcut.id), ['first', 'alternate']);
  assert.ok(merged.searchText.includes('alias-keyword'));
  assert.ok(merged.searchText.includes('alternate'));
  assert.equal(rows.find(row => row.owner === 'other')?.shortcuts.length, 1);
  assert.equal(rows.find(row => row.label === 'hold')?.shortcuts[0]?.mode, 'hold');
  const shortcutOnly = buildOperationRows([], [shortcut('first'), shortcut('alternate')]);
  assert.equal(shortcutOnly.length, 1);
  assert.equal(shortcutOnly[0]?.shortcuts.length, 2);
});

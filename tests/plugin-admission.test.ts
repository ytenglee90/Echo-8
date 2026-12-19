import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { ResourceRegistry } from '../src/core/resource-registry.ts';
import { defineManifest } from '../src/plugins/manifest.ts';

test('closed plugin admission rejects late resource allocation and contribution registration before side effects', async () => {
  let context!: PluginContext;
  let teardownChecks = 0;
  const rejectLateTimers = () => {
    assert.throws(() => context.resources.timeout(() => undefined, 60_000), /admission is closed/u);
    teardownChecks++;
  };
  const kernel = new ApplicationKernel([{
    manifest: defineManifest('admission-fixture', 'admission fixture', {
      commands: ['canvas.setTool'], queries: ['system.runtime'], providesCapabilities: ['canvas.tool@1'],
    }),
    start(value) { context = value; context.resources.track('other', rejectLateTimers); },
    stop() { rejectLateTimers(); },
  }], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const view = kernel.createViewClient('admission-fixture');
  await kernel.plugins.stop('admission-fixture');
  try {
    assert.throws(() => context.resources.timeout(() => undefined, 60_000), /admission is closed/u);
    assert.throws(() => context.resources.interval(() => undefined, 60_000), /admission is closed/u);
    assert.throws(() => context.resources.track('other', () => undefined), /admission is closed/u);
    assert.throws(() => context.capabilities.provide({ key: 'canvas.tool@1', invoke: () => 'select' }), /admission is closed/u);
    assert.throws(() => context.commands.register({ type: 'canvas.setTool', handle: () => ({}) }), /admission is closed/u);
    assert.throws(() => context.queries.register({ type: 'system.runtime', handle: () => ({}) }), /admission is closed/u);
    assert.throws(() => context.tasks.schedule({ category: 'late', label: 'late', priority: 0, run: async () => undefined }), /admission is closed/u);
    assert.throws(() => context.network.configureOrigins(['https://example.invalid']), /admission is closed/u);
    await assert.rejects(context.network.fetch('https://example.invalid'), /admission is closed/u);
    await assert.rejects(context.capabilities.request('canvas.tool@1'), /admission is closed/u);
    for (const subscribe of [view.subscribeState, view.subscribeUI, view.subscribeKeyboard,
      view.subscribeClock, view.subscribeCapabilities, view.subscribeCommands]) {
      const unsubscribe = subscribe(() => undefined);
      assert.equal(kernel.resources.count('admission-fixture'), 0);
      unsubscribe();
    }
    await assert.rejects(view.request('canvas.tool@1'), /admission is closed/u);
    assert.throws(() => view.requestSync('canvas.tool@1'), /admission is closed/u);
    let staleSignals = 0;
    const unsubscribeSignal = kernel.router.subscribeSignal('core.test', 'stale-ui-fixture', () => { staleSignals++; });
    view.emit('stale-ui-fixture');
    await Promise.resolve();
    unsubscribeSignal();
    assert.equal(staleSignals, 0);
    assert.equal(teardownChecks, 2);
    assert.equal(kernel.resources.count('admission-fixture'), 0);
    assert.ok(!kernel.capabilities.list().some(item => item.providers.includes('admission-fixture')));
    assert.ok(!kernel.router.messageCatalog().commands.some(item => item.owner === 'admission-fixture'));
  } finally {
    await kernel.resources.releaseOwner('admission-fixture');
    kernel.workers.dispose();
  }
});

test('restarting a plugin never re-admits its previous context or view client', async () => {
  let context!: PluginContext;
  const kernel = new ApplicationKernel([{
    manifest: defineManifest('activation-fixture', 'activation fixture', {
      commands: ['canvas.setTool'], providesCapabilities: ['canvas.tool@1'],
    }),
    start(value) { context = value; },
  }], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const previous = context;
  const previousView = kernel.createViewClient('activation-fixture');
  await kernel.plugins.stop('activation-fixture');
  await kernel.plugins.start('activation-fixture');
  try {
    assert.notEqual(context, previous);
    assert.notEqual(kernel.createViewClient('activation-fixture'), previousView);
    assert.throws(() => previous.resources.timeout(() => undefined, 60_000), /admission is closed/u);
    assert.throws(() => previous.commands.register({ type: 'canvas.setTool', handle: () => ({}) }), /admission is closed/u);
    const ignored = previousView.subscribeState(() => undefined);
    assert.equal(kernel.resources.count('activation-fixture'), 0);
    ignored();
    await assert.rejects(previousView.request('canvas.tool@1'), /admission is closed/u);
    const release = context.resources.track('other', () => undefined);
    release();
    assert.equal(kernel.plugins.isActive('activation-fixture'), true);
    assert.equal(kernel.resources.count('activation-fixture'), 0);
  } finally {
    await kernel.plugins.stop('activation-fixture');
    kernel.workers.dispose();
  }
});

test('a late untrack from a stopped owner cannot remove its next activation resources', async () => {
  const registry = new ResourceRegistry();
  const lateUntrack = registry.track('owner', 'listener', () => undefined);
  await registry.releaseOwner('owner');
  let nextReleased = false;
  registry.track('owner', 'listener', () => { nextReleased = true; });
  lateUntrack();
  assert.equal(registry.count('owner'), 1);
  await registry.releaseOwner('owner');
  assert.equal(nextReleased, true);
});

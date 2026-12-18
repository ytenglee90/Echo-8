import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { defineManifest } from '../src/plugins/manifest.ts';

function gate() {
  let resolve!: () => void;
  return { promise: new Promise<void>(done => { resolve = done; }), release: () => resolve() };
}

test('concurrent kernel starts share readiness until storage and every plugin are initialized', async () => {
  const opened = gate(), storage = gate();
  const kernel = new ApplicationKernel([], { persistenceStoreFactory: async () => {
    opened.release(); await storage.promise; return undefined;
  } });
  const first = kernel.start();
  await opened.promise;
  let ready = false;
  const second = kernel.start().then(() => { ready = true; });
  try {
    await Promise.resolve();
    assert.equal(ready, false);
  } finally {
    storage.release(); await Promise.all([first, second]); kernel.workers.dispose();
  }
});

test('concurrent starts of one plugin wait for one complete activation', async () => {
  const entered = gate(), activate = gate();
  let calls = 0;
  const kernel = new ApplicationKernel([{
    manifest: defineManifest('startup-fixture', 'startup fixture', { autoStart: false }),
    async start() { calls++; entered.release(); await activate.promise; },
  }], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const first = kernel.plugins.start('startup-fixture');
  await entered.promise;
  let ready = false;
  const second = kernel.plugins.start('startup-fixture').then(() => { ready = true; });
  try {
    await Promise.resolve();
    assert.equal(ready, false);
    assert.equal(calls, 1);
  } finally {
    activate.release(); await Promise.all([first, second]);
    await kernel.plugins.stop('startup-fixture'); kernel.workers.dispose();
  }
});

test('a plugin cannot restart while pause, stop or uninstall cleanup is in progress', async () => {
  for (const transition of ['pause', 'stop', 'uninstall'] as const) {
    const entered = gate(), cleanup = gate();
    const wait = async () => { entered.release(); await cleanup.promise; };
    const kernel = new ApplicationKernel([{
      manifest: defineManifest('transition-fixture', 'transition fixture'),
      start(context) { context.resources.track('other', () => undefined); },
      stop: transition === 'stop' ? wait : () => undefined,
      pause: wait,
      uninstall: wait,
    }], { persistenceLaunchPolicy: 'memory-only' });
    await kernel.start();
    if (transition === 'uninstall') await kernel.plugins.stop('transition-fixture');
    const pending = kernel.plugins[transition]('transition-fixture');
    await entered.promise;
    try {
      await assert.rejects(kernel.plugins.start('transition-fixture'), /cannot start from (?:pausing|stopping|uninstalling)/u);
    } finally { cleanup.release(); await pending; }
    await kernel.plugins.start('transition-fixture');
    assert.equal(kernel.plugins.isActive('transition-fixture'), true);
    assert.equal(kernel.resources.count('transition-fixture'), 1);
    await kernel.plugins.stop('transition-fixture');
    kernel.workers.dispose();
  }
});

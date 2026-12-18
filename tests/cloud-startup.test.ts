import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import type { CloudSyncState } from '../src/cloud/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createCloudSyncPlugin } from '../src/plugins/cloud-sync/model.ts';

interface PendingStatus {
  signal: AbortSignal;
  resolve: (response: Response) => void;
  reject: (reason: Error) => void;
}
const drain = async () => { for (let i = 0; i < 10; i++) await tick(); };
const status = (configured = false) => Response.json({ configured, authenticated: false, accounts: [], installations: [] });
async function withPendingCloud(run: (kernel: ApplicationKernel, requests: PendingStatus[], ready: () => boolean) => Promise<void>) {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousFetch = globalThis.fetch;
  const requests: PendingStatus[] = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'https://canvas.example/' } });
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://canvas.example/api/cloud/status');
    return new Promise<Response>((resolve, reject) => requests.push({ signal: init!.signal!, resolve, reject }));
  };
  const kernel = new ApplicationKernel([createCloudSyncPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  let active = false;
  const starting = kernel.start().then(() => { active = true; });
  try {
    await drain();
    await run(kernel, requests, () => active);
  } finally {
    for (const request of requests) request.resolve(status());
    await starting;
    await kernel.plugins.stop('cloud-sync');
    globalThis.fetch = previousFetch;
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
}

test('local initialization finishes while cloud status remains pending and later readiness changes no document or history', async () => {
  await withPendingCloud(async (kernel, requests, ready) => {
    assert.equal(requests.length, 1);
    assert.equal(ready(), true, 'local initialization must not wait for cloud status');
    assert.equal((await kernel.router.ask<CloudSyncState>('cloudSync.state', undefined, 'core.test')).phase, 'connecting');
    await kernel.router.dispatch('system.document.new', undefined, 'core.test');
    const before = kernel.store.snapshot(), history = kernel.history.getState();
    requests[0].resolve(status());
    await drain();
    assert.equal((await kernel.router.ask<CloudSyncState>('cloudSync.state', undefined, 'core.test')).phase, 'disabled');
    assert.deepEqual(kernel.store.snapshot(), before);
    assert.deepEqual(kernel.history.getState(), history);
  });
});

test('cloud startup cancellation releases resources and late status cannot overwrite a restarted activation', async () => {
  await withPendingCloud(async (kernel, requests, ready) => {
    assert.equal(ready(), true);
    await kernel.plugins.stop('cloud-sync');
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(kernel.resources.count('cloud-sync'), 0);
    await kernel.plugins.start('cloud-sync');
    await drain();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].signal.aborted, false);
    requests[0].resolve(status(true));
    await drain();
    assert.equal((await kernel.router.ask<CloudSyncState>('cloudSync.state', undefined, 'core.test')).phase, 'connecting');
    requests[1].resolve(status());
    await drain();
    assert.equal((await kernel.router.ask<CloudSyncState>('cloudSync.state', undefined, 'core.test')).phase, 'disabled');
  });
});

test('cloud startup failure reports offline without withdrawing local command readiness', async () => {
  await withPendingCloud(async (kernel, requests, ready) => {
    assert.equal(ready(), true);
    requests[0].reject(new Error('cloud status unavailable'));
    await drain();
    const state = await kernel.router.ask<CloudSyncState>('cloudSync.state', undefined, 'core.test');
    assert.equal(state.phase, 'offline');
    assert.match(state.error!, /cloud status unavailable/u);
    await kernel.router.dispatch('system.document.new', undefined, 'core.test');
  });
});

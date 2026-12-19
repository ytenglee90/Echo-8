import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { WorkerService,type ManagedWorkerPort,type WorkerResponseMessage } from '../src/core/worker-service.ts';
import { defineManifest } from '../src/plugins/manifest.ts';

test('stopping a plugin terminates its real CPU worker, preserves another owner and permits a clean restart', async t => {
  const threads: Worker[] = [];
  const service = new WorkerService(() => {
    const thread = new Worker(`
      const { parentPort } = require('node:worker_threads');
      parentPort.on('message', message => {
        if (!('payload' in message)) return;
        if (message.payload === 'spin') { parentPort.postMessage({ started: true }); while (true) {} }
        parentPort.postMessage({ id: message.id, ok: true, result: message.payload });
      });`, { eval: true });
    threads.push(thread);
    const listeners = new Map<unknown, (value: unknown) => void>();
    return {
      postMessage: message => thread.postMessage(message),
      addEventListener: (type: string, listener: (value: unknown) => void) => {
        const relay = (data: unknown) => listener(type === 'message'
          ? new MessageEvent<WorkerResponseMessage>('message', { data: data as WorkerResponseMessage }) : new Event(type));
        listeners.set(listener, relay);
        thread.on(type === 'messageerror' ? 'messageerror' : type === 'error' ? 'error' : 'message', relay);
      },
      removeEventListener: (type: string, listener: unknown) => {
        const relay = listeners.get(listener);
        if (relay) thread.off(type === 'messageerror' ? 'messageerror' : type === 'error' ? 'error' : 'message', relay);
        listeners.delete(listener);
      },
      terminate: () => { void thread.terminate(); },
    } as ManagedWorkerPort;
  });
  t.after(() => service.dispose());
  const spinning = service.run('alpha', 'alpha.cpu', 'spin');
  const rejection = assert.rejects(spinning, { name: 'AbortError' });
  await once(threads[0], 'message');
  assert.equal(await service.run('beta', 'beta.echo', 'independent'), 'independent');
  const stopped = once(threads[0], 'exit');
  service.cancelOwner('alpha');
  await rejection;
  await stopped;
  assert.equal(await service.run('beta', 'beta.echo', 'still running'), 'still running');
  assert.equal(await service.run('alpha', 'alpha.echo', 'fresh worker'), 'fresh worker');
  assert.equal(threads.length, 3);
});

test('plugin teardown cannot reopen worker admission from stop callbacks or resource cleanup', async () => {
  let stopRejected = false, cleanupRejected = false;
  const kernel = new ApplicationKernel([{
    manifest: defineManifest('fixture-worker', 'worker lifecycle fixture', {
      permissions: ['workers.run'], workerJobs: ['fixture-worker.echo'],
    }),
    start(context) {
      context.resources.track('other', async () => {
        await assert.rejects(context.workers.run('fixture-worker.echo'), /admission is closed/u);
        cleanupRejected = true;
      });
    },
    async stop(context) {
      await assert.rejects(context.workers.runCooperative('fixture-worker.echo', async () => 'late'), /admission is closed/u);
      stopRejected = true;
    },
  }], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  await kernel.plugins.stop('fixture-worker');
  assert.equal(stopRejected, true);
  assert.equal(cleanupRejected, true);
  assert.equal(kernel.resources.count('fixture-worker'), 0);
  kernel.workers.dispose();
});

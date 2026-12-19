import assert from 'node:assert/strict';
import test from 'node:test';
import { FileWriteCoordinator } from '../src/plugins/import-export/file-write-coordinator.ts';
import type { FileSaveTarget } from '../src/protocols/files.ts';

test('same native file target has one strict write lane while different targets stay independent', async () => {
  const coordinator = new FileWriteCoordinator();
  const firstTarget = target('first.txt');
  const secondTarget = target('second.txt');
  const releaseFirst = deferred();
  const events: string[] = [];
  let activeOnFirst = 0;
  let maximumOnFirst = 0;

  const first = coordinator.run(firstTarget, new AbortController().signal, async () => {
    activeOnFirst += 1;
    maximumOnFirst = Math.max(maximumOnFirst, activeOnFirst);
    events.push('first:start');
    await releaseFirst.promise;
    events.push('first:end');
    activeOnFirst -= 1;
  });
  const queued = coordinator.run(firstTarget, new AbortController().signal, async () => {
    activeOnFirst += 1;
    maximumOnFirst = Math.max(maximumOnFirst, activeOnFirst);
    events.push('queued:start');
    activeOnFirst -= 1;
  });
  const independent = coordinator.run(secondTarget, new AbortController().signal, async () => {
    events.push('independent:start');
  });

  await independent;
  assert.deepEqual(events, ['first:start', 'independent:start']);
  releaseFirst.resolve();
  await Promise.all([first, queued]);
  assert.equal(maximumOnFirst, 1);
  assert.deepEqual(events, ['first:start', 'independent:start', 'first:end', 'queued:start']);
});

test('an aborted waiter releases its slot without overtaking the active write', async () => {
  const coordinator = new FileWriteCoordinator();
  const destination = target('book.e8');
  const releaseFirst = deferred();
  const events: string[] = [];
  const first = coordinator.run(destination, new AbortController().signal, async () => {
    events.push('first:start');
    await releaseFirst.promise;
    events.push('first:end');
  });
  const waitingController = new AbortController();
  const aborted = coordinator.run(destination, waitingController.signal, async () => {
    events.push('aborted:unexpected');
  });
  const last = coordinator.run(destination, new AbortController().signal, async () => {
    events.push('last:start');
  });
  waitingController.abort();
  await assert.rejects(aborted, (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
  assert.deepEqual(events, ['first:start']);
  releaseFirst.resolve();
  await Promise.all([first, last]);
  assert.deepEqual(events, ['first:start', 'first:end', 'last:start']);
});

function target(name: string): FileSaveTarget {
  return {
    name,
    async createWritable() {
      throw new Error('not used by coordinator unit test');
    },
  };
}

test('different handles for the same file share a lane, while equal names do not imply identity', async () => {
  const coordinator = new FileWriteCoordinator();
  const handle = (identity: string, name: string): FileSaveTarget & { identity: string } => ({
    ...target(name), identity,
    async isSameEntry(other) { return 'identity' in other && other.identity === identity; },
  });
  const first = handle('file-a', 'book.e8');
  const alias = handle('file-a', 'renamed.e8');
  const independent = handle('file-b', 'book.e8');
  const gate = deferred();
  const events: string[] = [];
  const active = coordinator.run(first, new AbortController().signal, async () => {
    events.push('first'); await gate.promise; events.push('closed');
  });
  const queued = coordinator.run(alias, new AbortController().signal, async () => { events.push('alias'); });
  await coordinator.run(independent, new AbortController().signal, async () => { events.push('independent'); });
  assert.deepEqual(events, ['first', 'independent']);
  gate.resolve();
  await Promise.all([active, queued]);
  assert.deepEqual(events, ['first', 'independent', 'closed', 'alias']);
});

test('cancelled identity lookup releases admission and late identity results never start a write', async () => {
  const coordinator = new FileWriteCoordinator();
  const gate = deferred(), identity = deferred();
  const active = coordinator.run(target('first'), new AbortController().signal, () => gate.promise);
  await Promise.resolve();
  const controller = new AbortController();
  const alias = { ...target('alias'), isSameEntry: async () => { await identity.promise; return true; } };
  let wrote = false;
  const cancelled = coordinator.run(alias, controller.signal, async () => { wrote = true; });
  await new Promise(resolve => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  await coordinator.run(target('other'), new AbortController().signal, async () => undefined);
  identity.resolve(); gate.resolve(); await active;
  assert.equal(wrote, false);
});

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

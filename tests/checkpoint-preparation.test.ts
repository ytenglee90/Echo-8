import assert from 'node:assert/strict';
import test from 'node:test';
import { CheckpointPerformanceMonitor } from '../src/core/checkpoint-performance.ts';
import { checkpointRecordKey,externalizeCheckpointRecords,validateExternalizedApplication,validateExternalizedCheckpoint } from '../src/core/checkpoint-preparation.ts';
import { HistoryService } from '../src/core/history.ts';
import { prepareCheckpointWorkerRequest } from '../src/core/persistence-worker-jobs.ts';
import { hydrateCheckpointRecords,type PersistedApplication } from '../src/core/persistence.ts';
import { StateStore } from '../src/core/store.ts';

function application(): PersistedApplication {
  return {
    formatVersion: 1,
    savedAt: 123,
    store: {
      formatVersion: 1,
      document: {
        revision: 2,
        namespaces: {
          textContentChunk: {
            'chunk:a': { id: 'chunk:a', text: 'alpha' },
            'chunk:b': { id: 'chunk:b', text: 'beta' },
          },
          textNode: { node: { id: 'node', chunkIds: ['chunk:a', 'chunk:b'] } },
        },
      },
      workspace: { revision: 0, namespaces: {} },
    },
    history: {
      undo: [{
        id: 'edit:1', label: '编辑', timestamp: 120,
        forward: [{
          op: 'set', domain: 'document', namespace: 'textContentChunk', key: 'chunk:b',
          value: { id: 'chunk:b', text: 'beta' },
        }],
        inverse: [{
          op: 'set', domain: 'document', namespace: 'textContentChunk', key: 'chunk:old',
          value: { id: 'chunk:old', text: 'before' },
        }],
      }],
      redo: [],
    },
  };
}

test('checkpoint worker preparation externalizes active and historical chunks without changing recovery', () => {
  const externalized = externalizeCheckpointRecords(application(), [{version:1, namespace:'textContentChunk'}]);
  const stored = prepareCheckpointWorkerRequest(externalized.stored);
  validateExternalizedApplication(stored);
  const prepared = { stored, chunks: externalized.chunks };
  validateExternalizedCheckpoint(prepared);
  assert.deepEqual([...prepared.chunks.keys()].sort(), ['["textContentChunk","chunk:a"]', '["textContentChunk","chunk:b"]', '["textContentChunk","chunk:old"]']);
  assert.deepEqual(prepared.stored.recordGroups[0].activeRecordIds.sort(), ['chunk:a', 'chunk:b']);
  const restored = hydrateCheckpointRecords(prepared.stored, prepared.chunks);
  assert.deepEqual(restored, application());
});

test('checkpoint validation rejects an injected partial worker result before it can replace the good snapshot', () => {
  const stable = externalizeCheckpointRecords(application(), [{version:1, namespace:'textContentChunk'}]);
  const injected = structuredClone(stable);
  injected.chunks.delete('["textContentChunk","chunk:b"]');
  assert.throws(() => validateExternalizedCheckpoint(injected), /omitted record.*chunk:b/);
  validateExternalizedCheckpoint(stable);
  assert.equal(hydrateCheckpointRecords(stable.stored, stable.chunks).store.document.revision, 2);
  assert.throws(() => prepareCheckpointWorkerRequest({ formatVersion: 1 }), /structure is invalid/);
});

test('generic checkpoint records support unrelated owners and survive missing plugins without key collisions', () => {
  const original = application();
  original.store.document.namespaces.otherRecords = { 'chunk:a': { bytes: [1, 2, 3] } };
  const checkpoint = externalizeCheckpointRecords(original, [
    { version: 1, namespace: 'textContentChunk' }, { version: 1, namespace: 'otherRecords' },
  ]);
  assert.equal(checkpoint.chunks.has(checkpointRecordKey('otherRecords', 'chunk:a')), true);
  assert.equal(checkpoint.chunks.has(checkpointRecordKey('textContentChunk', 'chunk:a')), true);
  assert.deepEqual(hydrateCheckpointRecords(checkpoint.stored, checkpoint.chunks), original);
  const invalid = structuredClone(checkpoint.stored);
  invalid.recordGroups.push(invalid.recordGroups[0]);
  assert.throws(() => hydrateCheckpointRecords(invalid, checkpoint.chunks), /record group/u);
});

test('checkpoint performance monitor reports injected long tasks and worker use', () => {
  let now = 10;
  let disconnected = false;
  const monitor = new CheckpointPerformanceMonitor({
    now: () => now,
    createLongTaskObserver: (listener) => {
      listener([{ duration: 67.25 }]);
      return {
        observe() {},
        takeRecords: () => [{ duration: 54.5 }],
        disconnect: () => { disconnected = true; },
      };
    },
  });
  monitor.recordSynchronousPhase(31);
  now = 94.4;
  const result = monitor.finish(72.234, true);
  assert.deepEqual(result, {
    measuredAt: result.measuredAt,
    durationMs: 84.4,
    prepareMs: 72.2,
    longestMainThreadBlockMs: 67.3,
    usedWorker: true,
  });
  assert.equal(disconnected, true);
});

test('persistence snapshots preserve only explicitly declared immutable chunk values', async () => {
  const token = Symbol('write');
  const store = new StateStore(token);
  const chunk = { id: 'chunk:a', text: 'large immutable text' };
  const metadata = { id: 'content:a', revision: 1 };
  store.apply([
    { op: 'set', domain: 'document', namespace: 'textContentChunk', key: 'chunk:a', value: chunk },
    { op: 'set', domain: 'document', namespace: 'textContent', key: 'content:a', value: metadata },
  ], token);
  const internalChunk = store.readValue('document', 'textContentChunk', 'chunk:a');
  const ordinary = await store.snapshotAsync();
  const preserved = await store.snapshotAsync(undefined, {
    preserveImmutableNamespaces: new Set(['textContentChunk']),
  });
  const preservedAgain = await store.snapshotAsync(undefined, {
    preserveImmutableNamespaces: new Set(['textContentChunk']),
  });
  assert.notEqual(ordinary.document.namespaces.textContentChunk['chunk:a'], internalChunk);
  assert.equal(
    preserved.document.namespaces.textContentChunk['chunk:a'],
    preservedAgain.document.namespaces.textContentChunk['chunk:a'],
  );
  assert.notEqual(
    preserved.document.namespaces.textContent['content:a'],
    preservedAgain.document.namespaces.textContent['content:a'],
  );

  const history = new HistoryService();
  history.record({
    id: 'edit', label: '编辑', timestamp: 1,
    forward: [{ op: 'set', domain: 'document', namespace: 'textContentChunk', key: 'chunk:a', value: chunk }],
    inverse: [{ op: 'delete', domain: 'document', namespace: 'textContentChunk', key: 'chunk:a' }],
  });
  const internalHistoryValue = history.peekUndo()!.forward[0].value;
  const exported = await history.exportAsync(undefined, {
    preserveImmutableNamespaces: new Set(['textContentChunk']),
  });
  assert.equal(exported.undo[0].forward[0].value, internalHistoryValue);
});

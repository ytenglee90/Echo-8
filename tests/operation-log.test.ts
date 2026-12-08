import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { OperationLog } from '../src/core/operation-log.ts';
import { TaskScheduler } from '../src/core/task-scheduler.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { OPERATION_LOG_QUERY, type OperationLogSnapshot } from '../src/protocols/operation-log.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import type { PluginDefinition } from '../src/core/contracts.ts';

test('operation log retains actual scheduler progress, delay, retry, timeout, and cancellation', async () => {
  const log = new OperationLog(() => undefined);
  const scheduler = new TaskScheduler(1, 4, log);
  const read = (code: string) => log.snapshot().entries.find(entry => entry.code === code)!;
  let release!: () => void;
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const running = scheduler.schedule('core.test', {
    category: 'test.running', label: 'private-label-123', priority: 1,
    run: async (_signal, report) => { report(0.42); started(); await new Promise<void>(resolve => { release = resolve; }); },
  });
  await ready;
  const cancelled = scheduler.schedule('core.test', { category: 'test.cancel', priority: 1, run: async () => undefined });
  const delayed = scheduler.schedule('core.test', { category: 'test.delay', delayMs: 1000, priority: 1, run: async () => undefined });
  assert.equal(read('test.running').progress, 0.42);
  assert.equal(read('test.cancel').status, 'queued');
  assert.equal(read('test.delay').status, 'waiting');
  assert.ok(read('test.delay').nextRunAt! > read('test.delay').createdAt);
  cancelled.cancel();
  delayed.cancel();
  await Promise.allSettled([cancelled.result, delayed.result]);
  assert.equal(read('test.cancel').status, 'cancelled');
  release();
  await running.result;
  assert.equal(read('test.running').status, 'completed');

  const timedOut = scheduler.schedule('core.test', { category: 'test.timeout', priority: 1, timeoutMs: 5,
    run: () => new Promise<void>(() => undefined) });
  await assert.rejects(timedOut.result, { name: 'TimeoutError' });
  assert.equal(read('test.timeout').status, 'timed-out');
  assert.equal(read('test.timeout').timeoutMs, 5);

  let attempts = 0;
  const retry = scheduler.schedule('core.test', { category: 'test.retry', priority: 1, maxRetries: 1, retryDelayMs: 1,
    run: async () => { if (++attempts === 1) throw new Error('private-diagnostic-message'); } });
  await retry.result;
  assert.equal(read('test.retry').attempts, 2);
  assert.equal(read('test.retry').status, 'completed');
  assert.doesNotMatch(JSON.stringify(log.snapshot()), /private-/u);
});

test('the operation query distinguishes committed changes, failures, and undo without leaking node data', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin()]);
  await kernel.start();
  await kernel.router.dispatch('node.create', { title: 'private-node-title', body: 'private-node-body' }, 'core.test');
  await assert.rejects(kernel.router.dispatch('node.rename', { id: 'missing', title: 'private-rename' }, 'core.test'));
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  const log = await kernel.router.ask<OperationLogSnapshot>(OPERATION_LOG_QUERY, undefined, 'core.test');
  for (const [code, status] of [['node.create', 'applied'], ['node.rename', 'failed'], ['history.undo', 'applied']]) {
    assert.ok(log.entries.some(entry => entry.code === code && entry.status === status), code);
  }
  assert.doesNotMatch(JSON.stringify(log), /private-/u);
});

test('owner stages reject forged messages, expire without mutation, and retain a bounded completion history', () => {
  const log = new OperationLog(() => undefined);
  log.registerStages('canvas-control', { version: 1, phases: ['canvas-plan'] });
  log.stage('text-node', { id: 'forged', phase: 'canvas-plan', state: 'applied' });
  log.stage('canvas-control', { id: 'review', phase: 'canvas-plan', state: 'pending', expiresAt: Date.now() - 1 });
  assert.deepEqual(log.snapshot().entries.map(entry => entry.status), ['expired']);
  for (let index = 0; index < 260; index++) log.transaction('text-node', 'node.create', Date.now());
  assert.equal(log.snapshot().entries.filter(entry => entry.kind === 'transaction').length, 240);
});

test('detailed logs retain verified steps and action counts while v1 and raw user data stay excluded', () => {
  const log = new OperationLog(() => undefined);
  log.registerStages('canvas-control', { version: 1, phases: ['canvas-plan'] });
  log.stage('canvas-control', { id: 'flow', phase: 'canvas-plan', state: 'pending',
    detail: { step: 'review', scope: 'canvas', matched: 6, reason: 'review-existing', actions: [{ type: 'update-node', count: 6 }],
      prompt: 'private-prompt', title: 'private-title', error: 'private-error', raw: 'private-data' } });
  log.stage('canvas-control', { id: 'flow', phase: 'canvas-plan', state: 'running', detail: { step: 'commit' } });
  log.stage('canvas-control', { id: 'flow', phase: 'canvas-plan', state: 'applied', detail: { step: 'done', reason: 'applied' } });
  const entry = log.snapshotDetailed().entries[0]!;
  assert.deepEqual(entry.steps?.map(step => step.status), ['pending', 'running', 'applied']);
  assert.equal(entry.detail?.matched, 6);
  assert.deepEqual(entry.detail?.actions, [{ type: 'update-node', count: 6 }]);
  assert.doesNotMatch(JSON.stringify(log.snapshotDetailed()), /private-/u);
  assert.doesNotMatch(JSON.stringify(log.snapshot()), /"detail"|"steps"/u);
  entry.detail!.matched = 99;
  assert.equal(log.snapshotDetailed().entries[0]?.detail?.matched, 6);
});

test('semantic and conversation logs retain bounded actual metadata including 400 creations without raw content', () => {
  const log = new OperationLog(() => undefined);
  log.registerStages('canvas-control', { version: 1, phases: ['canvas-plan'] });
  log.registerStages('ai-assistant', { version: 1, phases: ['ai-workspace-plan', 'ai-answer'] });
  log.stage('ai-assistant', { id: 'semantic', phase: 'ai-workspace-plan', state: 'completed', detail: {
    task: 'semantic-plan', actionIds: ['viewport.set', 'editor.immersive.enter', 'invalid content'],
    sourceCount: 2, outputCharacters: 420, prompt: 'private-request', body: 'private-body',
  } });
  log.stage('canvas-control', { id: 'large', phase: 'canvas-plan', state: 'applied', detail: {
    actions: [{ type: 'create-node', count: 400 }, { type: 'create-group', count: 1 }, { type: 'delete', count: 513 }],
  } });
  log.stage('ai-assistant', { id: 'conversation', phase: 'ai-answer', state: 'completed', detail: {
    task: 'conversation', outputCharacters: 120, sourceCount: 0,
  } });
  const entries = log.snapshotDetailed().entries;
  const semantic = entries.find(entry => entry.code === 'ai-workspace-plan')!;
  assert.equal(semantic.detail?.task, 'semantic-plan');
  assert.deepEqual(semantic.detail?.actionIds, ['viewport.set', 'editor.immersive.enter']);
  assert.equal(semantic.detail?.sourceCount, 2);
  assert.deepEqual(entries.find(entry => entry.code === 'canvas-plan')?.detail?.actions, [{ type: 'create-node', count: 400 }, { type: 'create-group', count: 1 }]);
  assert.equal(entries.find(entry => entry.code === 'ai-answer')?.detail?.task, 'conversation');
  assert.doesNotMatch(JSON.stringify(log.snapshotDetailed()), /private-|invalid content/u);
});

test('command owners opt into observations without command-name inference', async () => {
  let release!: () => void;
  let entered!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; });
  const plugin: PluginDefinition = {
    manifest: defineManifest('audit-owner', 'Audit', {
      commands: ['audit.slow', 'audit.complete', 'canvasControl.apply@1'],
    }),
    start(context) {
      context.commands.register({ type: 'audit.slow', operationLog: { version: 1, running: true },
        handle: async () => { entered(); await new Promise<void>(resolve => { release = resolve; }); return {}; } });
      context.commands.register({ type: 'audit.complete', operationLog: { version: 1, completed: true }, handle: () => ({}) });
      context.commands.register({ type: 'canvasControl.apply@1', handle: () => ({}) });
    },
  };
  const kernel = new ApplicationKernel([plugin]);
  await kernel.start();
  const read = () => kernel.router.ask<OperationLogSnapshot>(OPERATION_LOG_QUERY, undefined, 'core.test');
  const pending = kernel.router.dispatch('audit.slow', undefined, 'core.test');
  await ready;
  try {
    assert.ok((await read()).entries.some(entry => entry.code === 'audit.slow' && entry.status === 'running'));
  } finally { release(); }
  await pending;
  await kernel.router.dispatch('audit.complete', undefined, 'core.test');
  await kernel.router.dispatch('canvasControl.apply@1', undefined, 'core.test');
  const snapshot = await read();
  assert.deepEqual(snapshot.entries.map(entry => [entry.code, entry.status]), [['audit.complete', 'completed']]);
  await kernel.plugins.stop('audit-owner');
});

test('stage ownership registration is atomic, snapshotted and released only once', () => {
  const log = new OperationLog(() => undefined);
  const phases: Array<'canvas-plan'> = ['canvas-plan'];
  const release = log.registerStages('first-owner', { version: 1, phases });
  phases.length = 0;
  assert.throws(() => log.registerStages('other-owner', { version: 1, phases: ['ai-answer', 'canvas-plan'] }), /already registered/u);
  const releaseOther = log.registerStages('other-owner', { version: 1, phases: ['ai-answer'] });
  log.stage('first-owner', { id: 'first', phase: 'canvas-plan', state: 'pending' });
  release();
  assert.equal(log.snapshot().entries[0]?.status, 'expired');
  const releaseNext = log.registerStages('next-owner', { version: 1, phases: ['canvas-plan'] });
  log.stage('next-owner', { id: 'next', phase: 'canvas-plan', state: 'running' });
  release();
  assert.ok(log.snapshot().entries.some(entry => entry.owner === 'next-owner' && entry.status === 'running'));
  log.stage('first-owner', { id: 'forged', phase: 'canvas-plan', state: 'applied' });
  log.stage('next-owner', { id: 'invalid', phase: 'canvas-plan', state: { toString: () => 'running', prompt: 'private-data' } });
  assert.doesNotMatch(JSON.stringify(log.snapshot()), /forged|invalid|private-data/u);
  releaseNext();
  releaseOther();
});

test('plugin stage declarations follow pause, restart and failed-start cleanup', async () => {
  let nextId = 0;
  let failStart = false;
  const plugin: PluginDefinition = {
    manifest: defineManifest('stage-owner', 'Stage owner', {
      commands: ['audit.stage'], signals: ['system.operationLog.stage@2'],
      operationLog: { version: 1, phases: ['canvas-plan'] },
    }),
    start(context) {
      if (failStart) throw new Error('startup failure');
      context.commands.register({ type: 'audit.stage', handle: () => {
        context.signals.emit('system.operationLog.stage@2', { id: `run:${++nextId}`, phase: 'canvas-plan', state: 'pending' });
        return {};
      } });
    },
  };
  const kernel = new ApplicationKernel([plugin]);
  await kernel.start();
  const read = () => kernel.router.ask<OperationLogSnapshot>(OPERATION_LOG_QUERY, undefined, 'core.test');
  await kernel.router.dispatch('audit.stage', undefined, 'core.test');
  assert.equal((await read()).entries[0]?.status, 'pending');
  await kernel.plugins.pause('stage-owner');
  assert.equal(kernel.resources.count('stage-owner'), 0);
  assert.equal((await read()).entries[0]?.status, 'expired');
  await kernel.plugins.start('stage-owner');
  await kernel.router.dispatch('audit.stage', undefined, 'core.test');
  assert.ok((await read()).entries.some(entry => entry.status === 'pending'));
  await kernel.plugins.stop('stage-owner');
  failStart = true;
  await assert.rejects(kernel.plugins.start('stage-owner'), /startup failure/u);
  assert.equal(kernel.resources.count('stage-owner'), 0);
  failStart = false;
  await kernel.plugins.start('stage-owner');
  await kernel.router.dispatch('audit.stage', undefined, 'core.test');
  assert.ok((await read()).entries.some(entry => entry.status === 'pending'));
  await kernel.plugins.stop('stage-owner');
});

test('invalid observation versions and undeclared stage signals reject registration', async () => {
  const kernel = new ApplicationKernel([]);
  assert.throws(() => kernel.router.registerCommand('core.test', {
    type: 'audit.invalid', operationLog: { version: 2 } as never, handle: () => ({}),
  }), /Invalid command operation log policy/u);
  assert.throws(() => kernel.plugins.register({ manifest: defineManifest('invalid-stage', 'Invalid', {
    operationLog: { version: 2, phases: ['canvas-plan'] } as never,
  }), start() {} }), /Invalid operation stage policy/u);
  assert.throws(() => kernel.plugins.register({ manifest: defineManifest('undeclared-stage', 'Undeclared', {
    operationLog: { version: 1, phases: ['canvas-plan'] },
  }), start() {} }), /declared log signal/u);
});

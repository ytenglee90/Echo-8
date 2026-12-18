import assert from 'node:assert/strict';
import test,{ type TestContext } from 'node:test';
import type { PluginContext,PluginDefinition } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { runWorkspacePlan } from '../src/plugins/ai-assistant/workspace-plan-operations.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { createImportExportPlugin } from '../src/plugins/import-export/model.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createWorkspaceActionsPlugin } from '../src/plugins/workspace-actions/model.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { EditorOpenOperation,EditorPaneState } from '../src/protocols/editor.ts';
import type { FileOpenOperation,FileRuntimeState,FileSaveTarget,LocalFileTaskResult,ProjectSource } from '../src/protocols/files.ts';
import type { ContentStatistics } from '../src/protocols/statistics.ts';
import type { WorkspacePlan,WorkspacePlanReceipt,WorkspacePlanResume,WorkspaceQueryTaskReceipt } from '../src/protocols/workspace-actions.ts';

const caller = 'core.continuation-tests';
async function setup(t: TestContext, extra: PluginDefinition[] = []) {
  const definitions = [createTextNodePlugin(), createSelectionPlugin(), createGroupsPlugin(), createEditorPlugin(),
    createImportExportPlugin(), createCanvasControlPlugin(), ...extra, createWorkspaceActionsPlugin()];
  const kernel = new ApplicationKernel(definitions, { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  t.after(async () => {
    for (const definition of [...definitions].reverse()) if (kernel.plugins.isActive(definition.manifest.id)) await kernel.plugins.stop(definition.manifest.id);
    kernel.workers.dispose();
  });
  const create = (title: string, body = '') => kernel.router.dispatch<{ id: string }>('node.create', { title, body }, caller);
  const run = (id: string, steps: WorkspacePlan['steps'], verify?: WorkspacePlan['verify']) => kernel.router.dispatch<WorkspacePlanReceipt>(
    'workspace.plan.run@1', { version: 1, id, steps, ...(verify ? { verify } : {}) }, caller);
  const resume = (id: string, input: Omit<WorkspacePlanResume, 'id'> = {}) => kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id, ...input }, caller);
  const cancel = (id: string) => kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.cancel@1', { id }, caller);
  const editor = () => kernel.router.ask<EditorPaneState>('editor.state', undefined, caller);
  const files = () => kernel.capabilities.request<FileRuntimeState>('file.state@1');
  const fillPanes = async () => {
    const nodes = [];
    for (const title of ['甲', '乙', '丙', '丁', '戊']) nodes.push(await create(title));
    for (const node of nodes.slice(0, 3)) await kernel.router.dispatch('editor.open', { id: node.id, mode: 'add' }, caller);
    return nodes;
  };
  return { kernel, create, run, resume, cancel, editor, files, fillPanes };
}

async function eventually<T>(read: () => Promise<T | undefined>): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const value = await read(); if (value !== undefined) return value;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Owner task did not settle');
}

test('fourth-pane confirmation resumes only after its owner opens the exact pane and never replays a completed prefix', async t => {
  const { kernel, run, resume, editor, fillPanes } = await setup(t);
  const nodes = await fillPanes();
  const history = kernel.history.getState().undoCount;
  const first = await run('fourth', [{ id: 'prefix', action: 'selection.clear' },
    { id: 'open', action: 'editor.open', arguments: { target: { id: nodes[3]!.id }, mode: 'add' } },
    { id: 'after', action: 'editor.read', dependsOn: ['open'] }]);
  assert.equal(first.steps[1]?.waitingFor, 'confirmation');
  const reference = { operationId: (first.steps[1]?.result as EditorOpenOperation).operationId };
  assert.equal(await kernel.router.ask('editor.openResult@1', reference, caller), undefined);
  assert.deepEqual(await kernel.router.dispatch('editor.cancelOpen@1', reference, caller), { requested: false });
  assert.equal((await resume(first.id)).status, 'waiting');
  await kernel.router.dispatch('selection.set', { ids: [nodes[1]!.id] }, caller);
  await kernel.router.dispatch('editor.replacePane', { replaceId: nodes[0]!.id }, caller);
  const done = await resume(first.id);
  assert.equal(done.status, 'completed', JSON.stringify(done));
  assert.equal((done.steps[1]?.result as EditorOpenOperation).targetId, nodes[3]!.id);
  assert.equal((await editor()).openPanes.includes(nodes[3]!.id), true);
  assert.deepEqual((await kernel.capabilities.request<{ ids: string[] }>('selection.read@1')).ids, [nodes[1]!.id]);
  assert.equal(kernel.history.getState().undoCount, history);
});

test('old confirmation cancellation cannot dismiss a newer request, and cancel/resume are idempotent', async t => {
  const { kernel, run, resume, cancel, editor, fillPanes } = await setup(t);
  const nodes = await fillPanes();
  const launch = (id: string, index: number) => run(id, [{ id: 'open', action: 'editor.open', arguments: { target: { id: nodes[index]!.id }, mode: 'add' } }]);
  await launch('old', 3); await launch('new', 4);
  await cancel('old');
  assert.equal((await editor()).pendingPane, nodes[4]!.id);
  assert.equal((await cancel('new')).status, 'cancelled');
  assert.equal((await editor()).pendingPane, undefined);
  assert.deepEqual(await cancel('new'), await cancel('new'));
  await assert.rejects(resume('new'), /失效/u);
  await launch('manual-cancel', 3);
  await kernel.router.dispatch('editor.cancelReplace', undefined, caller);
  assert.equal((await resume('manual-cancel')).status, 'failed');
  assert.equal((await resume('manual-cancel', { retryFailed: true })).status, 'waiting');
});

test('immersive opening continues after confirmation, but closing all panes invalidates its pending receipt', async t => {
  const { kernel, run, resume, editor, fillPanes } = await setup(t);
  const nodes = await fillPanes();
  await run('immersive', [{ id: 'open', action: 'editor.immersive.enter', arguments: { target: { id: nodes[3]!.id } } }]);
  await kernel.router.dispatch('editor.replacePane', { replaceId: nodes[1]!.id }, caller);
  assert.equal((await resume('immersive')).status, 'completed');
  assert.equal((await editor()).immersivePane, nodes[3]!.id);
  await run('closed', [{ id: 'open', action: 'editor.open', arguments: { target: { id: nodes[4]!.id }, mode: 'add' } }]);
  await kernel.router.dispatch('editor.closeAll', undefined, caller);
  assert.equal((await resume('closed')).status, 'failed');
  assert.deepEqual((await editor()).openPanes, []);
});

test('file choosing waits for native confirmation, is caller-scoped and never cancels a newer chooser', async t => {
  const { kernel, run, resume, cancel, files } = await setup(t);
  const first = await run('file-first', [{ id: 'choose', action: 'file.choose' }]);
  assert.equal(first.steps[0]?.waitingFor, 'confirmation');
  assert.equal((await files()).pendingOpen?.kind, 'picker');
  const reference = { operationId: (first.steps[0]?.result as FileOpenOperation).operationId };
  assert.equal(await kernel.router.ask('file.openResult@1', reference, caller), undefined);
  assert.deepEqual(await kernel.router.dispatch('file.cancelOpen@1', reference, caller), { requested: false });
  assert.equal((await resume('file-first')).status, 'waiting');
  await run('file-second', [{ id: 'choose', action: 'file.choose' }]);
  await cancel('file-first');
  assert.ok((await files()).pendingOpen);
  await kernel.router.dispatch('file.cancelPendingOpen', undefined, caller);
  assert.equal((await resume('file-second')).status, 'failed');
  assert.equal((await files()).pendingOpen, undefined);
});

test('cancelling confirmation while saving aborts its file task and cannot resurrect the chooser', async t => {
  const { kernel, run, cancel, files } = await setup(t);
  let release!: () => void; let started = false; let aborted = false; let closed = false;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const destination: FileSaveTarget = { name: '确认前保存.e8', createWritable: async () => ({
    write: async () => { started = true; await gate; }, close: async () => { closed = true; }, abort: async () => { aborted = true; release(); },
  }) };
  await run('save-before-open', [{ id: 'choose', action: 'file.choose' }]);
  const task = await kernel.router.dispatch<{ taskId: string }>('file.saveAndOpenPending', { destination }, caller);
  await eventually(async () => started ? true : undefined);
  await cancel('save-before-open'); release();
  const result = await eventually(async () => {
    const value = await kernel.capabilities.request<LocalFileTaskResult>('file.operationResult@1', { taskId: task.taskId });
    return value.state !== 'running' ? value : undefined;
  });
  assert.equal(result.state, 'cancelled'); assert.equal(aborted, true); assert.equal(closed, false);
  assert.equal((await files()).pendingOpen, undefined);
});

test('statistics tasks are plan-scoped, receipts are caller-scoped, and cancelling one does not cancel the other', async t => {
  const { kernel, create, run, resume, cancel } = await setup(t);
  const node = await create('长正文', '字'.repeat(270000));
  const started: Array<{ finish(): void; aborted: boolean }> = [];
  const release = kernel.capabilities.register('core.statistics-fixture', { key: 'content.statistics@3', priority: 100,
    invoke: (_input, signal) => new Promise((resolve, reject) => {
      const state = { aborted: false, finish: () => { signal?.removeEventListener('abort', abort); resolve({ nodeCount: 1 }); } };
      const abort = () => { state.aborted = true; reject(new DOMException('Aborted', 'AbortError')); };
      signal?.addEventListener('abort', abort, { once: true }); started.push(state);
    }),
  });
  t.after(release);
  const launch = (id: string) => run(id, [{ id: 'stat', action: 'content.statistics', arguments: { nodeIds: [node.id] } }]);
  const first = await launch('stat-one'), second = await launch('stat-two');
  await eventually(async () => started.length === 2 ? true : undefined);
  const firstId = (first.steps[0]?.result as { workspaceTaskId: string }).workspaceTaskId;
  const secondId = (second.steps[0]?.result as { workspaceTaskId: string }).workspaceTaskId;
  assert.notEqual(firstId, secondId);
  assert.equal(await kernel.router.ask('workspace.queryTask@1', { id: firstId }, 'core.other'), undefined);
  await cancel('stat-one');
  assert.equal(started[0]!.aborted, true); assert.equal(started[1]!.aborted, false);
  started[1]!.finish();
  await eventually(async () => (await kernel.router.ask<WorkspaceQueryTaskReceipt>('workspace.queryTask@1', { id: secondId }, caller)).state === 'completed' ? true : undefined);
  assert.equal((await resume('stat-two')).status, 'completed');
});

for (const matches of [true, false]) test(`asynchronous verification compares the returned value without repeating its prefix: ${matches}`, async t => {
  const { kernel, create, run, resume } = await setup(t);
  const node = await create('待核验长文', '字'.repeat(270000));
  let finish!: () => void; let calls = 0;
  const release = kernel.capabilities.register('core.statistics-fixture', { key: 'content.statistics@3', priority: 100,
    invoke: () => new Promise(resolve => { calls++; finish = () => resolve({ nodeCount: 1 } satisfies Partial<ContentStatistics>); }),
  });
  t.after(release);
  const first = await run('verify-stat', [{ id: 'prefix', action: 'selection.clear' }], [
    { action: 'content.statistics', arguments: { nodeIds: [node.id] }, field: ['nodeCount'], equals: matches ? 1 : 2 },
  ]);
  assert.equal(first.steps[1]?.waitingFor, 'verification');
  await eventually(async () => calls === 1 ? true : undefined);
  await kernel.router.dispatch('selection.set', { ids: [node.id] }, caller);
  finish();
  const taskId = (first.steps[1]?.result as { workspaceTaskId: string }).workspaceTaskId;
  await eventually(async () => (await kernel.router.ask<WorkspaceQueryTaskReceipt>('workspace.queryTask@1', { id: taskId }, caller)).state === 'completed' ? true : undefined);
  const done = await resume('verify-stat');
  assert.equal(done.status, matches ? 'completed' : 'partial', JSON.stringify(done));
  assert.equal(done.steps[1]?.status, matches ? 'completed' : 'failed');
  assert.equal(calls, 1);
  assert.deepEqual((await kernel.capabilities.request<{ ids: string[] }>('selection.read@1')).ids, [node.id]);
  await resume('verify-stat'); assert.equal(calls, 1);
});

test('a document switch during a compound command expires the in-flight receipt before a dependent write', async t => {
  let after = 0;
  const switcher: PluginDefinition = {
    manifest: defineManifest('switcher', 'switcher', { commands: ['switcher.run'], dispatches: ['system.document.new'],
      actions: ['switcher.action'], permissions: ['ui.action.register', 'persistence.manage'] }),
    start(context) {
      context.commands.register({ type: 'switcher.run', handle: async () => ({ result: await context.commands.invoke('system.document.new') }) });
      context.ui.action({ id: 'switcher.action', label: '切书', category: '测试', command: 'switcher.run',
        localTool: { version: 1, effect: 'workspace', resultMode: 'returned', inputSchema: { type: 'null' } } });
    },
  };
  const { kernel, run, resume } = await setup(t, [switcher]);
  const release = kernel.capabilities.register('core.observe-fixture', { key: 'selection.read@1', priority: 200, invoke: () => { after++; return { ids: [] }; } });
  t.after(release);
  const result = await run('switch-mid-plan', [{ id: 'switch', action: 'registered:switcher:switcher.action' },
    { id: 'after', action: 'selection.read', dependsOn: ['switch'] }]);
  assert.equal(result.status, 'expired'); assert.equal(after, 0);
  assert.equal((await kernel.router.ask<WorkspacePlanReceipt>('workspace.plan.receipt@1', { id: result.id }, caller)).status, 'expired');
  await assert.rejects(resume(result.id), /失效/u);
});

test('completed revision-checked steps do not prevent recovery of a later confirmation', async t => {
  const { kernel, create, run, resume } = await setup(t);
  const a = await create('组员甲'), b = await create('组员乙');
  await kernel.router.dispatch('selection.set', { ids: [a.id, b.id] }, caller);
  const created = await kernel.router.dispatch<{ id: string }>('group.create', { title: '原组名' }, caller);
  const groups = await kernel.capabilities.request<Array<{ id: string; revision: number }>>('groups.list@1');
  const group = groups.find(item => item.id === created.id)!;
  const first = await run('stale-prefix', [{ id: 'rename', action: 'group.rename', arguments: { id: group.id, title: '新组名', expectedRevision: group.revision } },
    { id: 'choose', action: 'file.choose' }]);
  assert.equal(first.steps[0]?.status, 'completed');
  assert.equal((await resume(first.id)).status, 'waiting');
  assert.equal((await kernel.capabilities.request<Array<{ title: string }>>('groups.list@1'))[0]?.title, '新组名');
});

test('a completed background statistic is revalidated at resume and stale values cannot reach dependent work', async t => {
  const { kernel, create, run, resume } = await setup(t);
  const node = await create('旧统计', '字'.repeat(270000));
  let finish: (() => void) | undefined;
  const release = kernel.capabilities.register('core.statistics-fixture', { key: 'content.statistics@3', priority: 100,
    invoke: () => new Promise(resolve => { finish = () => resolve({ nodeCount: 1 }); }),
  });
  t.after(release);
  const first = await run('stale-stat', [{ id: 'stat', action: 'content.statistics', arguments: { nodeIds: [node.id] } },
    { id: 'after', action: 'selection.set', arguments: { ids: [node.id] }, dependsOn: ['stat'] }]);
  await eventually(async () => finish ? true : undefined); finish!();
  const taskId = (first.steps[0]?.result as { workspaceTaskId: string }).workspaceTaskId;
  await eventually(async () => (await kernel.router.ask<WorkspaceQueryTaskReceipt>('workspace.queryTask@1', { id: taskId }, caller)).state === 'completed' ? true : undefined);
  await kernel.router.dispatch('content.applyDelta', { nodeId: node.id, start: 0, deleteCount: 0, insert: '新', expectedRevision: 1 }, caller);
  const stale = await resume(first.id);
  assert.equal(stale.status, 'failed'); assert.match(stale.steps[0]?.message ?? '', /原文已经变化/u);
  assert.equal(stale.steps[1]?.status, 'skipped');
});

test('cancelling an async verification or evicting its plan releases only the retained task', async t => {
  const { kernel, create, run, cancel } = await setup(t);
  const node = await create('取消核验', '字'.repeat(270000));
  let aborted = 0;
  const release = kernel.capabilities.register('core.statistics-fixture', { key: 'content.statistics@3', priority: 100,
    invoke: (_input, signal) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => { aborted++; reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
    }),
  });
  t.after(release);
  const launch = (id: string) => run(id, [{ id: 'prefix', action: 'selection.clear' }], [
    { action: 'content.statistics', arguments: { nodeIds: [node.id] }, field: ['nodeCount'], equals: 1 },
  ]);
  await launch('cancel-verify'); await new Promise(resolve => setTimeout(resolve, 10));
  await cancel('cancel-verify'); assert.equal(aborted, 1);
  const first = await launch('evict-verify'); await new Promise(resolve => setTimeout(resolve, 10));
  const taskId = (first.steps[1]?.result as { workspaceTaskId: string }).workspaceTaskId;
  for (let i = 0; i < 64; i++) await run('later-' + i, [{ id: 'read', action: 'selection.read' }]);
  assert.equal(aborted, 2);
  assert.equal((await kernel.router.ask<WorkspaceQueryTaskReceipt>('workspace.queryTask@1', { id: taskId }, caller)).state, 'cancelled');
  assert.equal(await kernel.router.ask('workspace.plan.receipt@1', { id: 'evict-verify' }, caller), undefined);
});

test('cancelling a batch whose review was already applied preserves the real committed result and one undo', async t => {
  const { kernel, run, cancel } = await setup(t);
  const result = await run('already-applied', [
    { id: 'a', action: 'node.create', arguments: { title: '批次甲', x: 0, y: 0 } },
    { id: 'b', action: 'node.create', arguments: { title: '批次乙', x: 500, y: 0 } },
  ]);
  const reviewId = (result.steps[0]?.result as { reviewId: string }).reviewId;
  const before = kernel.history.getState().undoCount;
  await kernel.router.dispatch('canvasControl.apply@1', { id: reviewId }, caller);
  const stopped = await cancel(result.id);
  assert.equal(stopped.status, 'cancelled'); assert.deepEqual(stopped.steps.map(step => step.status), ['completed', 'completed']);
  assert.equal(kernel.history.getState().undoCount, before + 1);
  await kernel.router.dispatch('history.undo', undefined, caller);
  assert.equal((await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).some(node => ['批次甲', '批次乙'].includes(node.title)), false);
});

test('owner restart drops old confirmation references instead of replaying them', async t => {
  const { kernel, run, resume, fillPanes } = await setup(t);
  const nodes = await fillPanes();
  await run('editor-restart', [{ id: 'open', action: 'editor.open', arguments: { target: { id: nodes[3]!.id }, mode: 'add' } }]);
  await kernel.plugins.stop('editor'); assert.equal(kernel.resources.count('editor'), 0);
  await kernel.plugins.start('editor');
  assert.equal((await resume('editor-restart')).status, 'failed');
  await run('file-restart', [{ id: 'open', action: 'file.choose' }]);
  await kernel.plugins.stop('import-export'); assert.equal(kernel.resources.count('import-export'), 0);
  await kernel.plugins.start('import-export');
  assert.equal((await resume('file-restart')).status, 'failed');
});

test('AI task cancellation forwards only its admitted plan cancellation after the command turn settles', async t => {
  let client!: PluginContext; let entered = false; let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const owner: PluginDefinition = {
    manifest: defineManifest('agent-client', 'agent-client', { dispatches: ['workspace.plan.run@1', 'workspace.plan.cancel@1'],
      commands: ['agent-client.hold'], actions: ['agent-client.hold-action'], permissions: ['ui.action.register'] }),
    start(context) {
      client = context;
      context.commands.register({ type: 'agent-client.hold', handle: async () => { entered = true; await gate; return {}; } });
      context.ui.action({ id: 'agent-client.hold-action', command: 'agent-client.hold', label: '等待', category: '测试',
        localTool: { version: 1, effect: 'workspace', resultMode: 'returned', inputSchema: { type: 'null' } } });
    },
  };
  const { kernel, files } = await setup(t, [owner]);
  const controller = new AbortController();
  const result = runWorkspacePlan(client, { version: 1, id: 'aborted-agent-plan', steps: [
    { id: 'hold', action: 'registered:agent-client:agent-client.hold-action' }, { id: 'choose', action: 'file.choose' },
  ] }, controller.signal);
  const rejected = assert.rejects(result, /abort/iu);
  await eventually(async () => entered ? true : undefined);
  controller.abort(); release(); await rejected;
  await eventually(async () => (await kernel.router.ask<WorkspacePlanReceipt>('workspace.plan.receipt@1', { id: 'aborted-agent-plan' }, 'agent-client')).status === 'cancelled' ? true : undefined);
  assert.equal((await files()).pendingOpen, undefined);
});

test('multiple confirmations in a compound plan are serialized while independent queries remain available', async t => {
  const { kernel, run, resume, editor, fillPanes } = await setup(t);
  const nodes = await fillPanes();
  const first = await run('two-confirmations', [
    { id: 'a', action: 'editor.open', arguments: { target: { id: nodes[3]!.id }, mode: 'add' } },
    { id: 'b', action: 'editor.open', arguments: { target: { id: nodes[4]!.id }, mode: 'add' } },
    { id: 'read', action: 'selection.read' },
  ]);
  assert.deepEqual(first.steps.map(step => step.status), ['waiting', 'skipped', 'completed']);
  assert.equal((await editor()).pendingPane, nodes[3]!.id);
  await kernel.router.dispatch('editor.replacePane', { replaceId: nodes[0]!.id }, caller);
  const second = await resume(first.id);
  assert.deepEqual(second.steps.map(step => step.status), ['completed', 'waiting', 'completed']);
  assert.equal((await editor()).pendingPane, nodes[4]!.id);
  await kernel.router.dispatch('editor.replacePane', { replaceId: nodes[1]!.id }, caller);
  assert.equal((await resume(first.id)).status, 'completed');
  assert.deepEqual((await editor()).openPanes, [nodes[3]!.id, nodes[4]!.id, nodes[2]!.id]);
});

test('a completed dynamic operation stays completed when its owner stops before a later confirmation resumes', async t => {
  let calls = 0;
  const extension: PluginDefinition = {
    manifest: defineManifest('prefix-owner', 'prefix-owner', { commands: ['prefix.run'], actions: ['prefix.action'], permissions: ['ui.action.register'] }),
    start(context) {
      context.commands.register({ type: 'prefix.run', handle: () => { calls++; return {}; } });
      context.ui.action({ id: 'prefix.action', command: 'prefix.run', label: '一次前置', category: '测试',
        localTool: { version: 1, effect: 'workspace', inputSchema: { type: 'null' }, resultMode: 'returned' } });
    },
  };
  const { kernel, run, resume } = await setup(t, [extension]);
  await run('stopped-prefix', [{ id: 'prefix', action: 'registered:prefix-owner:prefix.action' }, { id: 'choose', action: 'file.choose' }]);
  await kernel.plugins.stop('prefix-owner');
  assert.equal((await resume('stopped-prefix')).status, 'waiting'); assert.equal(calls, 1);
});

test('caller and plan identities cannot collide through colon-separated names or latest-receipt prefix matching', async t => {
  const { kernel } = await setup(t);
  const first = { version: 1, id: 'b:c', steps: [{ id: 'first', action: 'selection.read' }] };
  const second = { version: 1, id: 'c', steps: [{ id: 'second', action: 'selection.read' }] };
  await kernel.router.dispatch('workspace.plan.run@1', first, 'core.a');
  await kernel.router.dispatch('workspace.plan.run@1', second, 'core.a:b');
  const latest = await kernel.router.ask<{ plan: WorkspacePlan }>('workspace.plan.latest@1', undefined, 'core.a');
  assert.equal(latest.plan.id, 'b:c');
  assert.equal((await kernel.router.ask<WorkspacePlanReceipt>('workspace.plan.receipt@1', { id: 'c' }, 'core.a:b')).steps[0]?.id, 'second');
  assert.equal(await kernel.router.ask('workspace.plan.receipt@1', { id: 'c' }, 'core.a'), undefined);
});

test('editing the source while a confirmed file is parsed prevents replacement of the newer canvas', async t => {
  const { kernel, create } = await setup(t);
  const node = await create('原书');
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, caller);
  const blob = await serializeProject(source);
  const file = new File([blob], '缓慢打开.e8');
  let entered = false; let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const stream = file.stream.bind(file);
  Object.defineProperty(file, 'stream', { value: () => new ReadableStream<Uint8Array>({
    async start(controller) {
      entered = true; await gate;
      const reader = stream().getReader();
      while (true) { const value = await reader.read(); if (value.done) break; controller.enqueue(value.value); }
      controller.close();
    },
  }) });
  const task = await kernel.router.dispatch<{ taskId: string }>('file.openProjectFromLibrary', { file }, caller);
  await eventually(async () => entered ? true : undefined);
  await kernel.router.dispatch('node.rename', { id: node.id, title: '不能丢失的新修改' }, caller);
  release();
  const result = await eventually(async () => {
    const value = await kernel.capabilities.request<LocalFileTaskResult>('file.operationResult@1', { taskId: task.taskId });
    return value.state === 'running' ? undefined : value;
  });
  assert.equal(result.state, 'error'); assert.match(result.message ?? '', /当前画布已变化/u);
  assert.equal((await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(item => item.id === node.id)?.title, '不能丢失的新修改');
});

test('the serialized replacement boundary rejects changed revisions, changed document identities and unauthorized callers', async t => {
  const unprivileged: PluginDefinition = { manifest: defineManifest('no-replace-permission', 'no-replace-permission', {
    dispatches: ['system.document.replaceChecked@1'],
  }), start() {} };
  const { kernel, create } = await setup(t);
  assert.throws(() => kernel.plugins.register(unprivileged), /permission|denied/iu);
  const node = await create('边界原文');
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, caller);
  const project = await parseProject(await serializeProject(source));
  const expectedCurrent = await kernel.router.ask<{ revision: number; identity: { version: 1; epoch: number } }>('system.document.revision', undefined, caller);
  assert.equal(kernel.plugins.canDispatch('no-replace-permission', 'system.document.replaceChecked@1'), false);
  const newer = kernel.router.dispatch('node.rename', { id: node.id, title: '队列中排在前面的修改' }, caller);
  const stale = kernel.router.dispatch('system.document.replaceChecked@1', { ...project, expectedCurrent }, caller);
  await newer; await assert.rejects(stale, /当前画布已变化/u);
  const current = await kernel.router.ask<{ revision: number; identity: { version: 1; epoch: number } }>('system.document.revision', undefined, caller);
  await assert.rejects(kernel.router.dispatch('system.document.replaceChecked@1', { ...project,
    expectedCurrent: { revision: current.revision, identity: { version: 1, epoch: current.identity.epoch + 1 } },
  }, caller), /当前画布已变化/u);
  await assert.rejects(kernel.router.dispatch('system.document.replaceChecked@1', { ...project,
    expectedCurrent: { revision: current.revision, identity: { version: 1, epoch: current.identity.epoch, injected: true } },
  }, caller), /Invalid.*payload/iu);
  await kernel.router.dispatch('system.document.replaceChecked@1', { ...project, expectedCurrent: current }, caller);
  assert.equal((await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(item => item.id === node.id)?.title, '边界原文');
});

test('an edit made after picker confirmation invalidates its overwrite authorization and asks again', async t => {
  const { kernel, create, files } = await setup(t);
  const node = await create('选择器之前');
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, caller);
  const file = new File([await serializeProject(source)], '旧确认.e8');
  await kernel.router.dispatch('file.requestOpenProject', undefined, caller);
  const authorization = await kernel.router.dispatch<{ authorizationId: string }>('file.proceedPendingOpen', undefined, caller);
  await kernel.router.dispatch('node.rename', { id: node.id, title: '选择器打开时的新修改' }, caller);
  const result = await kernel.router.dispatch<{ pending: boolean }>('file.openProject', { file, authorizationId: authorization.authorizationId }, caller);
  assert.equal(result.pending, true); assert.equal((await files()).pendingOpen?.phase, 'needs-decision');
  assert.equal((await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(item => item.id === node.id)?.title, '选择器打开时的新修改');
});

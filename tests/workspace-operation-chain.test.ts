import assert from 'node:assert/strict';
import test,{ type TestContext } from 'node:test';
import { isRecord,type PluginDefinition } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAnnotationsPlugin } from '../src/plugins/annotations/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createPalettePlugin } from '../src/plugins/palette/model.ts';
import { createRetrievalSettingsPlugin } from '../src/plugins/retrieval-settings/model.ts';
import { createSearchReplacePlugin } from '../src/plugins/search-replace/model.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createWorkspaceActionsPlugin } from '../src/plugins/workspace-actions/model.ts';
import type { AppearanceReadContribution } from '../src/protocols/appearance.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { TextFormattingSnapshot } from '../src/protocols/formatting.ts';
import { DEFAULT_TEXT_DOCUMENT_FORMAT } from '../src/protocols/formatting.ts';
import type { SearchOperationReceipt,SearchOperationReference } from '../src/protocols/search.ts';
import type { WorkspaceActionIndex,WorkspacePlanReceipt,WorkspacePlanStep } from '../src/protocols/workspace-actions.ts';
import { indexWorkspaceActions } from '../src/services/workspace-action-index.ts';

const caller = 'core.operation-tests';
async function setup(t: TestContext, extra: PluginDefinition[] = [], omit: string[] = []) {
  const definitions = [createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(), createAnnotationsPlugin(),
    createPalettePlugin(), createSearchReplacePlugin(), createRetrievalSettingsPlugin(), ...extra, createWorkspaceActionsPlugin()]
    .filter(plugin => !omit.includes(plugin.manifest.id));
  const kernel = new ApplicationKernel(definitions, { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  t.after(async () => {
    for (const definition of [...definitions].reverse()) if (kernel.plugins.isActive(definition.manifest.id)) {
      await kernel.plugins.stop(definition.manifest.id);
    }
    kernel.workers.dispose();
  });
  const run = (id: string, steps: WorkspacePlanStep[]) => kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.run@1', {
    version: 1, id, steps,
  }, caller);
  const create = (title: string, text = '') => kernel.router.dispatch<{ id: string }>('node.create', { title, body: text }, caller);
  const index = () => kernel.router.ask<WorkspaceActionIndex>('workspace.actions@1', undefined, caller);
  return { kernel, run, create, index };
}

async function eventually<T>(read: () => Promise<T | undefined>): Promise<T> {
  const deadline = Date.now() + 5000;
  do {
    const result = await read();
    if (result !== undefined) return result;
    await new Promise(resolve => setTimeout(resolve, 5));
  } while (Date.now() < deadline);
  throw new Error('Expected owner result did not arrive');
}

test('payload-free owner commands expose one canonical action and reject retired execution names', async t => {
  const { kernel, run, index } = await setup(t, [createCanvasControlPlugin()]);
  const actions = (await index()).actions;
  const canonical = actions.find(action => action.id === 'canvasControl.open')!;
  const alias = 'registered:canvas-control:canvas-control.open-action';
  assert.equal(Object.hasOwn(canonical, 'aliases'), false);
  assert.equal(actions.some(action => action.id === alias), false);
  assert.equal(indexWorkspaceActions(actions).get(alias), undefined);
  await assert.rejects(run('retired-alias', [{ id: 'open', action: alias }]), /不可用|未知/u);
  const receipt = await run('current-name', [{ id: 'open', action: canonical.id }]);
  assert.equal(receipt.status, 'completed');
  assert.equal(receipt.steps[0]?.action, canonical.id);
  await kernel.plugins.stop('canvas-control');
  assert.equal((await index()).actions.find(action => action.id === 'canvasControl.open')?.status, 'inactive');
  await assert.rejects(run('stopped-current', [{ id: 'open', action: canonical.id }]), /不可用/u);
  assert.throws(() => indexWorkspaceActions([{ id: 'same' }, { id: 'same' }]), /重复/u);
});

test('direct adapter preflight calls the actual owner validator before earlier workspace side effects', async t => {
  let calls = 0;
  const owner: PluginDefinition = {
    manifest: defineManifest('restricted-retrieval', 'restricted-retrieval', { commands: ['retrieval.configure@1'] }),
    start(context) { context.commands.register({ type: 'retrieval.configure@1',
      validate: (value): value is { mode: string } => isRecord(value) && value.mode === 'keyword',
      handle: () => { calls++; return {}; },
    }); },
  };
  // The semantic owner is active, but another plugin cannot impersonate its command.
  const semantic = { manifest: defineManifest('retrieval-settings', 'semantic-owner'), start() {} };
  const { kernel, run, index } = await setup(t, [owner, semantic], ['retrieval-settings']);
  kernel.plugins.register(semantic);
  await kernel.plugins.start('retrieval-settings');
  assert.equal((await index()).actions.find(action => action.id === 'settings.retrieval.configure')?.status, 'inactive');
  assert.deepEqual(await kernel.router.ask('system.command.validate@1', {
    owner: 'retrieval-settings', command: 'retrieval.configure@1', arguments: { mode: 'keyword' },
  }, caller), { valid: false });
  await assert.rejects(run('foreign-owner', [{ id: 'clear', action: 'selection.clear' },
    { id: 'mode', action: 'settings.retrieval.configure', arguments: { mode: 'keyword' } }]), /不可用/u);
  assert.equal(calls, 0);
});

test('native schema rejection prevents a prefix operation even when adapter fields are valid', async t => {
  let calls = 0;
  const { kernel, run, create } = await setup(t, [], ['retrieval-settings']);
  kernel.plugins.register({ manifest: defineManifest('retrieval-settings', 'strict-owner', { commands: ['retrieval.configure@1'] }),
    start(context) { context.commands.register({ type: 'retrieval.configure@1',
      validate: (value): value is { mode: string } => isRecord(value) && value.mode === 'keyword',
      handle: () => { calls++; return {}; },
    }); },
  });
  await kernel.plugins.start('retrieval-settings');
  t.after(() => kernel.plugins.stop('retrieval-settings'));
  const node = await create('selected');
  await kernel.router.dispatch('selection.set', { ids: [node.id] }, caller);
  await assert.rejects(run('native-validation', [{ id: 'clear', action: 'selection.clear' },
    { id: 'mode', action: 'settings.retrieval.configure', arguments: { mode: 'local' } }]), /参数无效/u);
  assert.equal(calls, 0);
  assert.deepEqual((await kernel.capabilities.request<{ ids: string[] }>('selection.read@1')).ids, [node.id]);
  await assert.rejects(kernel.router.ask('system.command.validate@1', {
    owner: 'text-node', command: 'node.create', arguments: {}, extra: true,
  }, caller), /Invalid query payload/u);
});

test('retrieval mode configuration reads back the owner and stays outside document history', async t => {
  const { kernel, run } = await setup(t);
  const before = kernel.history.getState();
  const result = await run('mode', [{ id: 'set', action: 'settings.retrieval.configure', arguments: { mode: 'keyword' } },
    { id: 'read', action: 'settings.retrieval.read' }]);
  assert.equal(result.status, 'completed');
  assert.equal((result.steps[1]?.result as { mode: string }).mode, 'keyword');
  assert.deepEqual(kernel.history.getState(), before);
  await assert.rejects(run('bad-mode', [{ id: 'set', action: 'settings.retrieval.configure', arguments: { mode: 'invented' } }]), /参数无效/u);
  await assert.rejects(kernel.router.dispatch('retrieval.configure@1', { mode: 'keyword', extra: true }, caller), /Invalid command payload/u);
});

test('focusing an annotation resolves the requested annotation and leaves the payload-free legacy command intact', async t => {
  const { kernel, run, create } = await setup(t);
  const node = await create('annotation target');
  const annotation = await kernel.router.dispatch<{ id: string }>('annotation.create', {
    target: { kind: 'text-node', targetId: node.id }, body: 'note',
  }, caller);
  await kernel.router.dispatch('annotation.close', undefined, caller);
  const before = kernel.history.getState();
  const result = await run('focus-annotation', [{ id: 'focus', action: 'annotation.focus', arguments: { id: annotation.id } }]);
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.deepEqual(result.steps[0]?.result, { id: annotation.id, focused: true });
  assert.equal(await kernel.router.dispatch('annotation.focus', undefined, caller), true);
  assert.deepEqual(kernel.history.getState(), before);
});

test('clearing format uses the revision-checked content owner and restores every mark in one undo', async t => {
  const { kernel, run, create } = await setup(t);
  const node = await create('format target', '正文原句');
  const read = () => kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: node.id, start: 0, length: 4 });
  const first = await read();
  await kernel.router.dispatch('content.setRangeFormat', { nodeId: node.id, expectedRevision: first.revision,
    expectedContentRevision: first.contentRevision, start: 0, end: 2, scope: 'selection', patch: { fontWeight: 900 } }, caller);
  const formatted = await read();
  const count = kernel.history.getState().undoCount;
  const args = { target: { id: node.id }, expectedRevision: formatted.revision, expectedContentRevision: formatted.contentRevision };
  assert.equal((await run('clear-format', [{ id: 'clear', action: 'format.clear', arguments: args }])).status, 'completed');
  const clear = await read();
  assert.deepEqual(clear.format, DEFAULT_TEXT_DOCUMENT_FORMAT);
  assert.equal(clear.marks.length, 0);
  assert.equal(kernel.history.getState().undoCount, count + 1);
  assert.equal((await run('stale-format', [{ id: 'clear', action: 'format.clear', arguments: args }])).status, 'failed');
  assert.equal(kernel.history.getState().undoCount, count + 1);
  await kernel.router.dispatch('history.undo', undefined, caller);
  assert.deepEqual((await read()).marks, formatted.marks);
});

test('explicit movement validates the complete batch and resets colors in a separate atomic owner operation', async t => {
  const { kernel, run, create } = await setup(t);
  const a = await create('a'), b = await create('b');
  const read = () => kernel.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1', { nodeIds: [a.id, b.id] });
  const before = await read();
  const positions = before.map((node, index) => ({ id: node.id, x: 100 + index * 400, y: 200, expectedRevision: node.nodeRevision! }));
  const count = kernel.history.getState().undoCount;
  assert.equal((await run('move', [{ id: 'move', action: 'selection.move', arguments: { positions } }])).status, 'completed');
  assert.equal(kernel.history.getState().undoCount, count + 1);
  const moved = await read();
  assert.deepEqual(moved.map(node => [node.x, node.y]), [[100, 200], [500, 200]]);
  const partlyStale = positions.map((position, index) => ({ ...position, y: 500,
    expectedRevision: index === 0 ? moved[index]!.nodeRevision! : position.expectedRevision }));
  assert.equal((await run('stale-move', [{ id: 'move', action: 'selection.move', arguments: { positions: partlyStale } }])).status, 'failed');
  assert.deepEqual(await read(), moved);
  const targets = (await kernel.capabilities.requestAll<AppearanceReadContribution>('appearance.read@1', { mode: 'selection', selectedIds: [a.id, b.id] }))
    .flatMap(contribution => contribution.targets).find(target => target.kind === 'node-title')!;
  await kernel.router.dispatch('palette.applyAppearance', { kind: targets.kind, color: '#c05070', entities: targets.entities }, caller);
  const colored = await read();
  const reset = await run('reset-colors', [{ id: 'reset', action: 'appearance.reset' }]);
  assert.equal(reset.status, 'completed');
  assert.ok((reset.steps[0]?.result as { changed: number }).changed > 0);
  await kernel.router.dispatch('history.undo', undefined, caller);
  assert.deepEqual((await read()).map(node => node.titleColor), colored.map(node => node.titleColor));
});

test('search completion is caller-bound and resumes dependent steps without a file provider', async t => {
  const { kernel, run, create } = await setup(t);
  await create('search target', '命中词和命中词');
  const result = await run('search', [{ id: 'search', action: 'search.run', arguments: {
    query: '命中词', scope: 'canvas', matchCase: false, wholeWord: false,
  } }, { id: 'read', action: 'search.read', dependsOn: ['search'] }]);
  assert.equal(result.status, 'waiting');
  const reference = result.steps[0]?.result as SearchOperationReference;
  await eventually(async () => {
    const receipt = await kernel.router.ask<SearchOperationReceipt | undefined>('search.operationResult@1', reference, 'workspace-actions');
    return receipt?.state === 'ready' ? receipt : undefined;
  });
  assert.equal(await kernel.router.ask('search.operationResult@1', reference, 'core.other-caller'), undefined);
  const completed = await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'search' }, caller);
  assert.equal(completed.status, 'completed', JSON.stringify(completed));
  assert.equal((completed.steps[0]?.result as SearchOperationReceipt).count, 2);
  assert.equal(completed.steps[1]?.status, 'completed');
  assert.equal(JSON.stringify(completed.steps[0]?.result).includes('命中词'), false);
});

test('a completed search cannot be resumed as the result of a newer query', async t => {
  const { kernel, run, create } = await setup(t);
  await create('search target', '甲乙');
  const search = async (id: string, query: string) => {
    const result = await run(id, [{ id: 'search', action: 'search.run', arguments: { query, scope: 'canvas', matchCase: false, wholeWord: false } }]);
    const reference = result.steps[0]?.result as SearchOperationReference;
    await eventually(async () => {
      const receipt = await kernel.router.ask<SearchOperationReceipt | undefined>('search.operationResult@1', reference, 'workspace-actions');
      return receipt?.state === 'ready' ? receipt : undefined;
    });
    return reference;
  };
  const first = await search('first-query', '甲');
  await search('second-query', '乙');
  const old = await kernel.router.ask<SearchOperationReceipt>('search.operationResult@1', first, 'workspace-actions');
  assert.equal(old.state, 'invalidated');
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'first-query' }, caller)).status, 'failed');
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'second-query' }, caller)).status, 'completed');
});

test('cancelling a waiting search stops only its own task and never invokes file cancellation', async t => {
  const { kernel, run } = await setup(t);
  const started: Array<() => void> = [];
  let aborted = 0;
  const release = kernel.capabilities.register('core.search-fixture', { key: 'content.search@2', priority: 100,
    invoke: (_input, signal) => new Promise((resolve, reject) => {
      const abort = () => { aborted++; reject(new DOMException('Aborted', 'AbortError')); };
      signal?.addEventListener('abort', abort, { once: true });
      started.push(() => { signal?.removeEventListener('abort', abort); resolve({ hits: [], scannedNodes: 0, truncated: false }); });
    }),
  });
  t.after(release);
  const launch = (id: string) => run(id, [{ id: 'find', action: 'search.run', arguments: {
    query: id, scope: 'canvas', matchCase: false, wholeWord: false,
  } }]);
  const first = await launch('cancel-search');
  await eventually(async () => started.length === 1 ? true : undefined);
  const cancelled = await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.cancel@1', { id: 'cancel-search' }, caller);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(aborted, 1);
  const second = await launch('next-search');
  await eventually(async () => started.length === 2 ? true : undefined);
  const firstReference = first.steps[0]?.result as SearchOperationReference;
  assert.deepEqual(await kernel.router.dispatch('search.cancelOperation@1', firstReference, 'workspace-actions'), { requested: false });
  const secondReference = second.steps[0]?.result as SearchOperationReference;
  assert.deepEqual(await kernel.router.dispatch('search.cancelOperation@1', secondReference, 'core.other-caller'), { requested: false });
  assert.equal(aborted, 1);
  started[1]!();
  await eventually(async () => {
    const receipt = await kernel.router.ask<SearchOperationReceipt | undefined>('search.operationResult@1', secondReference, 'workspace-actions');
    return receipt?.state === 'ready' ? true : undefined;
  });
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'next-search' }, caller)).status, 'completed');
});

test('search stop/restart drops old receipts and cannot report a previous result as completed', async t => {
  const { kernel, run } = await setup(t);
  const result = await run('before-stop', [{ id: 'find', action: 'search.run', arguments: {
    query: 'empty', scope: 'canvas', matchCase: false, wholeWord: false,
  } }]);
  const reference = result.steps[0]?.result as SearchOperationReference;
  await eventually(async () => {
    const receipt = await kernel.router.ask<SearchOperationReceipt | undefined>('search.operationResult@1', reference, 'workspace-actions');
    return receipt?.state === 'ready' ? true : undefined;
  });
  await kernel.plugins.stop('search-replace');
  assert.equal(kernel.resources.count('search-replace'), 0);
  await assert.rejects(kernel.router.dispatch('workspace.plan.resume@1', { id: 'before-stop' }, caller), /不可用/u);
  await kernel.plugins.start('search-replace');
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'before-stop' }, caller)).status, 'failed');
});

for (const effect of ['query', 'workspace', 'document', 'file'] as const) test(`an unrelated ${effect} extension task is never guessed to use another owner's continuation`, async t => {
  let fileCalls = 0;
  const extension: PluginDefinition = {
    manifest: defineManifest('pending-extension', 'pending-extension', { commands: ['pending.run'], actions: ['pending.action'], permissions: ['ui.action.register'] }),
    start(context) {
      context.commands.register({ type: 'pending.run', handle: () => ({ result: {
        taskId: 'foreign-task', workspaceTaskId: 'not-a-workspace-task', reviewId: 'not-a-canvas-review',
      } }) });
      context.ui.action({ id: 'pending.action', label: 'pending', category: '测试', command: 'pending.run',
        localTool: { version: 1, effect, resultMode: 'waiting', inputSchema: { type: 'null' } } });
    },
  };
  const { kernel, run } = await setup(t, [extension]);
  const release = kernel.capabilities.register('core.file-trap', { key: 'file.operationResult@1', invoke: () => { fileCalls++; return undefined; } });
  t.after(release);
  await run('pending', [{ id: 'pending', action: 'registered:pending-extension:pending.action' }]);
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.resume@1', { id: 'pending' }, caller)).status, 'waiting');
  assert.equal((await kernel.router.dispatch<WorkspacePlanReceipt>('workspace.plan.cancel@1', { id: 'pending' }, caller)).status, 'cancelled');
  assert.equal(fileCalls, 0);
});

test('manual UI actions from another owner are retained even when their target command already has an adapter', async t => {
  const extension: PluginDefinition = {
    manifest: defineManifest('another-history-ui', 'another-history-ui', { actions: ['another.undo'], dispatches: ['history.undo'],
      permissions: ['ui.action.register', 'history.manage'] }),
    start(context) { context.ui.action({ id: 'another.undo', label: '扩展撤销入口', category: '扩展', command: 'history.undo' }); },
  };
  const { index, run } = await setup(t, [extension]);
  const action = (await index()).actions.find(action => action.id === 'manual:another-history-ui:another.undo');
  assert.equal(action?.status, 'manual');
  await assert.rejects(run('manual-is-not-authority', [{ id: 'undo', action: 'manual:another-history-ui:another.undo' }]), /不可用/u);
});

test('connection property actions open the exact owner record and close without document history', async t => {
  const { kernel, run, create } = await setup(t);
  const a = await create('from'), b = await create('to');
  const edge = await kernel.router.dispatch<{ id: string }>('connection.create', {
    from: { nodeId: a.id, side: 'right' }, to: { nodeId: b.id, side: 'left' },
  }, caller);
  const before = kernel.history.getState();
  const result = await run('properties', [{ id: 'open', action: 'connection.properties.open', arguments: { id: edge.id } },
    { id: 'read', action: 'connection.properties.read' }, { id: 'close', action: 'connection.properties.close' }]);
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal((result.steps[1]?.result as { id: string }).id, edge.id);
  assert.equal(await kernel.router.ask('connection.properties@1', undefined, caller), undefined);
  assert.deepEqual(kernel.history.getState(), before);
});

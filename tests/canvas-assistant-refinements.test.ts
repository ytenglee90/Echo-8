import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { preservesKnownWorkspaceActions } from '../src/plugins/ai-assistant/language/workspace-known-actions.ts';
import { compileWorkspaceLanguage } from '../src/plugins/ai-assistant/language/workspace-language.ts';
import { readWorkspaceSequence } from '../src/plugins/ai-assistant/language/workspace-sequence-intent.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { decomposeSemanticRequest } from '../src/plugins/ai-assistant/semantic-decomposition.ts';
import { bindWorkspaceLanguage,prepareCatalogIntent } from '../src/plugins/ai-assistant/workspace-language-runtime.ts';
import { positionControlCreations } from '../src/plugins/canvas-control/creation-layout.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { workspaceActionsPlugin } from '../src/plugins/workspace-actions/model.ts';
import type { AIGenerateRequest,AIPreparedContext } from '../src/protocols/ai.ts';
import type { CanvasControlPlan,CanvasControlState,CanvasControlStateV2 } from '../src/protocols/canvas-control.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { workspaceRequirements } from '../src/services/workspace-semantic-plan.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

const signal = () => new AbortController().signal;
async function harness(t: { after(callback: () => Promise<void>): void }, workspace = false) {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(), createGroupsPlugin(),
    createCanvasControlPlugin(), ...(workspace ? [createEditorPlugin(), createAIAssistantPlugin(), workspaceActionsPlugin] : [])]);
  await kernel.start();
  t.after(async () => { for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id); });
  const nodes = () => kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
  const view = () => kernel.router.ask<CanvasControlStateV2>('canvasControl.state@2', undefined, 'core.test');
  return { kernel, nodes, view };
}

test('compound splitting shares quoted names and coordinate pairs, including conjunctions before location clauses', () => {
  assert.deepEqual(workspaceRequirements('把「甲，和关闭地图」移动到（100,200），并在它右边添加文本框；最后打开小地图').map(req => req.text),
    ['把「甲，和关闭地图」移动到（100,200）', '在它右边添加文本框', '打开小地图']);
  assert.deepEqual(compileWorkspaceLanguage('打开「甲」的正文，然后给它添加标注「保留，原文」')?.[1]?.arguments,
    { target: { title: '甲' }, body: '保留，原文' });
  assert.deepEqual(compileWorkspaceLanguage('打开「甲」的正文，然后把它改名为「乙」')?.[1]?.arguments,
    { target: { title: '甲' }, title: '乙' });
  assert.deepEqual(compileWorkspaceLanguage('打开「甲」的正文，然后打开「它」的正文')?.[1]?.arguments,
    { target: { title: '它' } });
  assert.equal(compileWorkspaceLanguage('打开「甲」和「乙」的正文，然后进入它的沉浸写作'), undefined);
  assert.deepEqual(compileWorkspaceLanguage('打开「甲」和「乙」的正文，然后进入后者的沉浸写作')?.[2]?.arguments,
    { target: { title: '乙' } });
  assert.deepEqual(compileWorkspaceLanguage('打开「甲」和「乙」的正文，然后把前者用虚线连接到后者')?.[2]?.arguments,
    { from: { title: '甲' }, to: { title: '乙' }, line: 'dashed' });
});

test('pair references survive real-title revalidation and execute the original owner without a model', async t => {
  const { kernel } = await harness(t, true);
  const a = await kernel.router.dispatch<{ id: string }>('node.create', { title: '甲' }, 'core.test');
  const b = await kernel.router.dispatch<{ id: string }>('node.create', { title: '乙' }, 'core.test');
  const intent = readWorkspaceSequence('打开「甲」和「乙」的正文，然后进入后者的沉浸写作').intent;
  assert.ok(intent);
  const context = ({ queries: { ask: (key: string, input?: unknown) => kernel.router.ask(key, input, 'core.test') },
    capabilities: testCapabilities({ request: (key: string, input?: unknown, abort?: AbortSignal) => kernel.capabilities.request(key, input, abort) }) } as unknown as PluginContext);
  const prepared = await prepareCatalogIntent(context, intent, 'session', undefined, [], signal());
  assert.ok(prepared.steps, prepared.clarify);
  const steps = await bindWorkspaceLanguage(context, prepared.steps, [], signal());
  assert.ok(steps.every(step => !Object.hasOwn(step, 'literalTargets')));
  const receipt = await kernel.router.dispatch<{ status: string }>('workspace.plan.run@1', { version: 1, id: 'pair-reference', steps }, 'core.test');
  assert.equal(receipt.status, 'completed');
  const state = await kernel.router.ask<{ openPanes: string[]; immersivePane?: string }>('editor.state', undefined, 'core.test');
  assert.ok(state.openPanes.includes(a.id));
  assert.ok(state.openPanes.includes(b.id));
  assert.equal(state.immersivePane, b.id);
});

test('semantic correction preserves explicit operands, numerical values and repeated action multiplicity', async () => {
  const known = compileWorkspaceLanguage('画布缩放到60%，打开「甲」的正文')!;
  assert.equal(preservesKnownWorkspaceActions(known, compileWorkspaceLanguage('画布缩放到80%，打开「乙」的正文')!), false);
  assert.equal(preservesKnownWorkspaceActions(compileWorkspaceLanguage('打开「甲」和「乙」的正文')!, compileWorkspaceLanguage('打开「甲」的正文')!), false);
  let calls = 0;
  const context = ({ signals: { emit() {} }, capabilities: testCapabilities({ request: async (_key: string, request: AIGenerateRequest) => {
    calls++;
    assert.doesNotMatch(JSON.stringify(request), /private body|nodes|connections/u);
    return { provider: 'fixture', model: 'semantic', text: JSON.stringify({ version: 1,
      intents: [{ id: 'a', kind: 'control', request: `画布缩放到${calls === 1 ? '80' : '60'}%`, objects: [], dependsOn: [] },
        { id: 'b', kind: 'control', request: '打开「甲」的正文', objects: [{ role: 'target', name: '甲' }], dependsOn: [] }],
      coverage: [{ requirementId: 'r1', intentIds: ['a'] }, { requirementId: 'r2', intentIds: ['b'] }], clarification: '' }) };
  } }) } as unknown as PluginContext);
  const result = await decomposeSemanticRequest(context, { id: 'known', sessionId: 's', prompt: '画布缩放到60%，打开「甲」的正文' } as AIPreparedContext, undefined, signal());
  assert.equal(result.calls, 2);
  assert.match(result.graph.intents[0]!.request, /60/u);
});

test('automatic diagram layout follows edges, honors unequal sizes and avoids existing geometry deterministically', () => {
  const plan: CanvasControlPlan = { version: 1, actions: [
    { type: 'create-node', ref: 'a', title: 'A', width: 600, height: 500 },
    { type: 'create-node', ref: 'b', title: 'B', width: 240, height: 120 },
    { type: 'create-node', ref: 'c', title: 'C', width: 360, height: 300 },
    { type: 'create-connection', ref: 'ab', from: 'a', to: 'b', line: 'solid' },
    { type: 'create-connection', ref: 'ac', from: 'a', to: 'c', line: 'solid' },
  ] };
  const occupied = [{ x: 0, y: 0, width: 2000, height: 800 }];
  const placed = positionControlCreations(plan, { x: 0, y: 0 }, occupied);
  assert.deepEqual(placed, positionControlCreations(plan, { x: 0, y: 0 }, occupied));
  const [a, b, c] = placed.actions.filter(action => action.type === 'create-node');
  assert.ok(a && b && c && b.x! >= a.x! + a.width! + 60 && c.x === b.x);
  assert.ok(c.y! >= b.y! + b.height! + 80 && a.y! > 800);
  assert.equal('x' in plan.actions[0]!, false);
  const cyclic: CanvasControlPlan = { ...plan, actions: [...plan.actions, { type: 'create-connection', ref: 'ba', from: 'b', to: 'a', line: 'solid' }] };
  assert.equal(positionControlCreations(cyclic, { x: 0, y: 0 }, []).actions.length, 6);
  const partial: CanvasControlPlan = { version: 1, actions: [
    { type: 'create-node', ref: 'fixed', title: 'fixed', x: 0, y: 0 },
    { type: 'create-node', ref: 'auto', title: 'auto', x: 0 },
  ] };
  const partialNodes = positionControlCreations(partial, { x: 0, y: 0 }, []).actions.filter(action => action.type === 'create-node');
  assert.equal(partialNodes[0]!.y, 0);
  assert.equal(partialNodes[1]!.x, 0);
  assert.ok(partialNodes[1]!.y! > 220);
});

test('400 automatic creations avoid 2000 existing nodes with bounded geometry work', { timeout: 5000 }, () => {
  const occupied = Array.from({ length: 2000 }, (_, i) => ({ x: i % 40 * 500, y: Math.floor(i / 40) * 350, width: 340, height: 220 }));
  const plan: CanvasControlPlan = { version: 3, actions: Array.from({ length: 400 }, (_, i) => ({ type: 'create-node', ref: 'new-' + i, title: '新节点' + i, width: 220 + i % 5 * 40, height: 120 + i % 7 * 40 })) };
  const result = positionControlCreations(plan, { x: 0, y: 0 }, occupied).actions.filter(action => action.type === 'create-node');
  const rectangles = result.map(node => ({ x: node.x!, y: node.y!, width: node.width!, height: node.height! }));
  const overlaps = (a: typeof rectangles[number], b: typeof rectangles[number]) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  for (const [i, rect] of rectangles.entries()) {
    assert.ok(!occupied.some(other => overlaps(rect, other)));
    assert.ok(!rectangles.slice(i + 1).some(other => overlaps(rect, other)));
  }
});

test('review v2 freezes geometry, shows before metadata and tracks commit undo redo without changing v1 or book data', async t => {
  const { kernel, nodes, view } = await harness(t);
  await kernel.router.dispatch('canvasControl.execution@1', { execution: 'review' }, 'core.test');
  const existing = await kernel.router.dispatch<{ id: string }>('node.create', { title: '旧目标', body: '正文不可进入元数据预览', x: 80, y: 90 }, 'core.test');
  await kernel.router.dispatch('selection.set', { ids: [existing.id] }, 'core.test');
  const admission = { preparationId: 'v2-preview', sessionId: 's', prompt: '@画布操作 修改并创建' };
  await kernel.capabilities.request('canvasControl.context@1', admission);
  const plan: CanvasControlPlan = { version: 1, actions: [
    { type: 'update-node', id: existing.id, title: '新目标', y: 400 },
    { type: 'create-node', ref: 'new', title: '新建目标', text: '真正生成的正文' },
  ] };
  await kernel.router.dispatch('canvasControl.offer@1', { ...admission, text: JSON.stringify(plan), complete: true }, 'core.test');
  const review = (await view()).reviews.at(-1)!;
  assert.equal(review.executionStatus, 'pending');
  assert.equal(review.before[existing.id]!.title, '旧目标');
  assert.equal(review.before[existing.id]!.y, 90);
  assert.doesNotMatch(JSON.stringify(review.before), /正文不可进入/u);
  const previewNode = review.actions.find(action => action.type === 'create-node')!;
  assert.ok(previewNode.type === 'create-node' && Number.isFinite(previewNode.x) && Number.isFinite(previewNode.y));
  const legacy = await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  assert.equal(Object.hasOwn(legacy.reviews.at(-1)!, 'before'), false);
  await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  const applied = (await view()).reviews.at(-1)!;
  assert.equal(applied.executionStatus, 'applied');
  assert.equal(applied.verification?.status, 'verified');
  const created = (await nodes()).find(node => node.title === '新建目标')!;
  assert.deepEqual([created.x, created.y], [previewNode.x, previewNode.y]);
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  const reopened = await parseProject(await serializeProject(source));
  assert.doesNotMatch(JSON.stringify(reopened), /v2-preview|executionStatus|canvasControlUI/u);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await view()).reviews.at(-1)!.executionStatus, 'undone');
  assert.equal((await nodes()).find(node => node.id === existing.id)!.title, '旧目标');
  await kernel.router.dispatch('history.redo', undefined, 'core.test');
  assert.equal((await view()).reviews.at(-1)!.executionStatus, 'applied');
  await kernel.router.dispatch('node.moveMany', { positions: [{ id: created.id, x: created.x + 10, y: created.y }] }, 'core.test');
  assert.equal((await view()).reviews.at(-1)!.executionStatus, 'changed');
});

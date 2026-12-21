import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { classifyAITurn } from '../src/plugins/ai-assistant/turn-route.ts';
import { referencedGroup } from '../src/plugins/canvas-control/group-references.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { prepareNativeCanvasAction } from '../src/plugins/canvas-control/native-actions.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CanvasControlPlan,CanvasControlState } from '../src/protocols/canvas-control.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { GroupRecord } from '../src/protocols/groups.ts';

async function harness(t: { after(callback: () => Promise<void>): void }) {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(), createGroupsPlugin(), createCanvasControlPlugin()]);
  await kernel.start();
  t.after(async () => { for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id); });
  const nodes = () => kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
  const groups = () => kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  const ids: string[] = [];
  for (const title of ['空白1', '空白2', '空白3']) ids.push((await kernel.router.dispatch<{ id: string }>('node.create', { title }, 'core.test')).id);
  let sequence = 0;
  const offer = async (prompt: string) => {
    const route = classifyAITurn(prompt);
    assert.ok(route.local, prompt);
    assert.ok(!route.catalogIntent && !route.workspaceSteps && !route.native, 'the complete local owner plan handles ' + prompt);
    const admission = { preparationId: 'group:' + ++sequence, sessionId: 'groups', prompt };
    const local = await kernel.capabilities.request<{ handled: boolean; text: string }>('canvasControl.localPlan@1', admission);
    assert.ok(local.handled);
    const plan = JSON.parse(local.text) as CanvasControlPlan;
    await kernel.router.dispatch('canvasControl.offer@1', { ...admission, text: local.text, complete: true }, 'core.test');
    const review = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1);
    return { plan, review };
  };
  const group = async (members = ids) => {
    await kernel.router.dispatch('selection.set', { ids: members }, 'core.test');
    const created = await kernel.router.dispatch<{ id: string }>('group.create', { title: '自定义人物组' }, 'core.test');
    await kernel.router.dispatch('selection.clear', undefined, 'core.test');
    return created.id;
  };
  return { kernel, ids, nodes, groups, offer, group };
}

test('reported focus-center phrases dispatch the actual canvas center without changing selection or requesting a model', async () => {
  const invoked: Array<{ command: string; input: unknown }> = [];
  const context = { capabilities: testCapabilities({ requestAll: async (key: string) => {
    assert.equal(key, 'selection.entities@1');
    return [{ entities: [{ id: 'a', kind: 'text-node', bounds: { x: -200, y: 30, width: 400, height: 100 } },
      { id: 'b', kind: 'text-node', bounds: { x: 800, y: 300, width: 200, height: 500 } },
      { id: 'g', kind: 'group', bounds: { x: -10000, y: -10000, width: 20000, height: 20000 } }] }];
  } }), commands: { invoke: async (command: string, input: unknown) => { invoked.push({ command, input }); } } } as unknown as PluginContext;
  for (const prompt of ['聚焦到所有节点中间', '聚焦到节点中间']) {
    const intent = classifyAITurn(prompt).native;
    assert.deepEqual(intent, { kind: 'view', action: 'focus-all' });
    const action = await prepareNativeCanvasAction(context, { preparationId: prompt, sessionId: 's', prompt }, intent!);
    assert.match(await action.apply(), /已聚焦到 2 个节点/u);
  }
  assert.deepEqual(invoked, Array.from({ length: 2 }, () => ({ command: 'canvas.viewport.set@1', input: { center: { x: 400, y: 415 } } })));
  assert.notEqual(classifyAITurn('聚焦到「节点中间」').native?.kind, 'view');
});

test('reported selected/all grouping phrases bind the correct scope locally and create one undoable group', async t => {
  const h = await harness(t);
  for (const prompt of ['群组选中节点', '选中节点群组', '群组所有节点']) {
    await h.kernel.router.dispatch('selection.set', { ids: h.ids.slice(0, 2) }, 'core.test');
    const { plan, review } = await h.offer(prompt);
    const create = plan.actions[0];
    assert.equal(create?.type, 'create-group', prompt + ': ' + plan.answer);
    if (create?.type !== 'create-group') throw new Error('missing group');
    const expected = prompt.includes('所有') ? h.ids : h.ids.slice(0, 2);
    assert.deepEqual([...create.members].sort(), [...expected].sort());
    assert.ok(review);
    await h.kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
    assert.equal((await h.groups()).length, 1);
    await h.kernel.router.dispatch('history.undo', undefined, 'core.test');
    assert.equal((await h.groups()).length, 0);
  }
});

test('reported ungroup phrases resolve actual numbered or sole groups and preserve every node', async t => {
  const h = await harness(t);
  const groupId = await h.group();
  const original = await h.nodes();
  for (const prompt of ['解除群组1', '解除群组']) {
    const { plan, review } = await h.offer(prompt);
    assert.deepEqual(plan.actions, [{ type: 'delete', ids: [groupId] }]);
    await h.kernel.router.dispatch('canvasControl.apply@1', { id: review!.id }, 'core.test');
    assert.equal((await h.groups()).length, 0);
    assert.deepEqual(await h.nodes(), original);
    await h.kernel.router.dispatch('history.undo', undefined, 'core.test');
    assert.equal((await h.groups())[0]!.id, groupId);
  }
  const groups = await h.groups();
  assert.equal(referencedGroup(groups, '群组1')?.id, groupId);
  assert.equal(referencedGroup(groups, '自定义人物组')?.id, groupId);
  assert.equal(referencedGroup(groups, '群组2'), undefined);
});

test('reported kick-out phrases change only real membership, undo once and dissolve a two-member group without deleting nodes', async t => {
  const h = await harness(t);
  const groupId = await h.group();
  for (const prompt of ['空白2踢出群组1', '空白2踢出群组']) {
    const { plan, review } = await h.offer(prompt);
    assert.deepEqual(plan.actions, [{ type: 'update-group', id: groupId, members: [h.ids[0], h.ids[2]] }]);
    await h.kernel.router.dispatch('canvasControl.apply@1', { id: review!.id }, 'core.test');
    assert.deepEqual((await h.groups())[0]!.memberIds, [h.ids[0], h.ids[2]]);
    assert.ok((await h.nodes()).some(node => node.id === h.ids[1]));
    await h.kernel.router.dispatch('history.undo', undefined, 'core.test');
  }
  await h.kernel.router.dispatch('group.membership.remove', { groupId, nodeIds: [h.ids[2]!] }, 'core.test');
  const before = await h.nodes();
  const { plan, review } = await h.offer('空白2踢出群组1');
  assert.deepEqual(plan.actions, [{ type: 'delete', ids: [groupId] }]);
  await h.kernel.router.dispatch('canvasControl.apply@1', { id: review!.id }, 'core.test');
  assert.equal((await h.groups()).length, 0);
  assert.deepEqual(await h.nodes(), before);
});

test('local membership review preserves concurrent body edits while rejecting changed object metadata', async t => {
  const h = await harness(t);
  await h.group();
  const { review } = await h.offer('空白2踢出群组1');
  await h.kernel.router.dispatch('content.applyDelta', { nodeId: h.ids[1]!, start: 0, deleteCount: 0, insert: '并发编辑的正文' }, 'core.test');
  await h.kernel.router.dispatch('canvasControl.apply@1', { id: review!.id }, 'core.test');
  const body = () => h.kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: h.ids[1]!, start: 0, length: 100 });
  assert.equal((await body()).text, '并发编辑的正文');
  await h.kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await h.groups())[0]!.memberIds.length, 3);
  assert.equal((await body()).text, '并发编辑的正文');
  const next = await h.offer('空白2踢出群组1');
  await h.kernel.router.dispatch('node.rename', { id: h.ids[1]!, title: '已改名的节点' }, 'core.test');
  await assert.rejects(h.kernel.router.dispatch('canvasControl.apply@1', { id: next.review!.id }, 'core.test'), /已经变化/u);
});

test('add-to variants resolve the real numbered group with a local undoable plan', async t => {
  const h = await harness(t);
  const groupId = await h.group(h.ids.slice(0, 2));
  for (const prompt of ['空白3添加到群组1', '把空白3添加进群组1', '空白3加入群组1']) {
    const { plan, review } = await h.offer(prompt);
    assert.deepEqual(plan.actions, [{ type: 'update-group', id: groupId, members: h.ids }]);
    await h.kernel.router.dispatch('canvasControl.apply@1', { id: review!.id }, 'core.test');
    assert.deepEqual((await h.groups())[0]!.memberIds, h.ids);
    await h.kernel.router.dispatch('history.undo', undefined, 'core.test');
    assert.deepEqual((await h.groups())[0]!.memberIds, h.ids.slice(0, 2));
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { compoundGenerateRequest,readCompoundOutput } from '../src/plugins/ai-assistant/compound-turn.ts';
import { interpretLocalTurn } from '../src/plugins/ai-assistant/local-turn-routing.ts';
import { classifyAITurn } from '../src/plugins/ai-assistant/turn-route.ts';
import { createAIProviderPlugin } from '../src/plugins/ai-provider/model.ts';
import { buildProviderRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { prepareNativeCanvasAction } from '../src/plugins/canvas-control/native-actions.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIPreparedContext } from '../src/protocols/ai.ts';
import type { CanvasCompoundPreparation,CanvasControlAction,CanvasControlAdmission,CanvasControlContextV2,CanvasControlGroupPlan,CanvasControlReceipt,CanvasControlState,CanvasControlTaskState } from '../src/protocols/canvas-control.ts';
import type { ConnectionGraphSnapshot } from '../src/protocols/connections.ts';
import { isTitleConnection } from '../src/protocols/connections.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { GroupRecord } from '../src/protocols/groups.ts';
import { naturalCanvasOperation } from '../src/services/ai-task-route.ts';
import { parseCanvasControlPlan } from '../src/services/canvas-control-validation.ts';
import { nativeCanvasIntent } from '../src/services/native-canvas-intent.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

async function harness(execution: 'direct' | 'review' = 'review') {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(), createGroupsPlugin(), createCanvasControlPlugin()]);
  await kernel.start();
  assert.equal(kernel.plugins.isActive('canvas-control'), true);
  if (execution === 'review') await kernel.router.dispatch('canvasControl.execution@1', { execution }, 'core.test');
  return kernel;
}
let sequence = 0;

test('compound prose, rename, edge and deletion are one reviewed transaction and one undo', async () => {
  const kernel = await harness('direct');
  const [a, b, c, unrelated] = await Promise.all(['A', 'B', 'C', 'D'].map(title =>
    kernel.router.dispatch<{ id: string }>('node.create', { title, body: title === 'B' ? '原文' : '' }, 'core.test')));
  const oldEdge = await kernel.router.dispatch<{ id: string }>('connection.create', {
    from: { nodeId: c!.id, side: 'right' }, to: { nodeId: unrelated!.id, side: 'left' },
  }, 'core.test');
  const prompt = '把 A 的标题改成「序章」，给 B 写一段介绍，把 A 连到 B，最后删除 C';
  const route = classifyAITurn(prompt);
  assert.ok(route.compound && !route.compound.clarification);
  const input = { preparationId: 'compound-ok', sessionId: 'compound', prompt };
  const preparation = await kernel.capabilities.request<CanvasCompoundPreparation>('canvasControl.prepareCompound@1',
    { ...input, steps: route.compound.steps });
  assert.ok(preparation.targets, preparation.clarification);
  assert.deepEqual(preparation.targets?.map(target => target.title), ['B']);
  const request = compoundGenerateRequest({ sessionId: input.sessionId, sources: [] } as unknown as AIPreparedContext, route.compound.requests, preparation.targets!);
  const body = JSON.stringify(request.messages);
  assert.doesNotMatch(body, /序章|删除 C|连到 B/u);
  assert.throws(() => readCompoundOutput('{"texts":["正文"],"actions":[]}', 1), /画布尚未修改/u);
  const final = await kernel.capabilities.request<{ text: string }>('canvasControl.completeCompound@1',
    { ...input, texts: readCompoundOutput('{"texts":["人物介绍"]}', 1) });
  await kernel.router.dispatch('canvasControl.offer@1', { ...input, ...final, complete: true }, 'core.test');
  const view = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
  assert.equal(view.status, 'pending');
  assert.equal(view.actions.length, 4);
  assert.equal(view.affectedConnections?.length, 1);
  assert.ok((await nodes(kernel)).some(node => node.id === c!.id));
  await kernel.router.dispatch('canvasControl.apply@1', { id: view.id }, 'core.test');
  const text = async () => (await kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: b!.id })).text;
  assert.match(await text(), /^原文\s*人物介绍$/u);
  assert.equal((await nodes(kernel)).find(item => item.id === a!.id)?.title, '序章');
  assert.ok(!(await nodes(kernel)).some(item => item.id === c!.id));
  assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections[0]?.from.nodeId, a!.id);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal(await text(), '原文');
  assert.equal((await nodes(kernel)).find(item => item.id === a!.id)?.title, 'A');
  assert.ok((await nodes(kernel)).some(item => item.id === c!.id));
  assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections[0]?.id, oldEdge.id);
  await kernel.plugins.stop('canvas-control');
});

test('reported creation creates exactly six cards, groups the four blanks and connects role to person in one undo', async () => {
  const kernel = await harness('direct');
  const before = await nodes(kernel);
  const beforeIds = new Set(before.map(card => card.id));
  const signal = new AbortController().signal;
  const language = { capabilities: testCapabilities({ request() { throw new Error('classifier must stay unused'); } }),
    diagnostics: { warn() { throw new Error('classifier must stay unused'); } } } as unknown as PluginContext;
  const prompt = '造一张角色，一张人物，4张空白卡，空白卡群组，角色连接到人物。';
  const instructions = (await interpretLocalTurn(language, prompt, classifyAITurn(prompt), signal)).instructions!;
  const admission = { preparationId: 'reported-group', sessionId: 'reported-group', prompt };
  const local = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@2', { ...admission, instructions }, signal);
  const offer = await kernel.router.dispatch<{ directPlanId: string }>('canvasControl.offer@1', { ...admission, text: local.text, complete: true }, 'core.test');
  assert.ok(offer.directPlanId);
  await kernel.router.dispatch('canvasControl.generate@1', { id: offer.directPlanId }, 'core.test');
  const cards = (await nodes(kernel)).filter(card => !beforeIds.has(card.id));
  assert.deepEqual(cards.map(card => card.title).sort(), ['角色', '人物', '空白 1', '空白 2', '空白 3', '空白 4'].sort());
  const blanks = cards.filter(card => /^空白 [1-4]$/u.test(card.title)).map(card => card.id).sort();
  const groups = await kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0]!.memberIds.slice().sort(), blanks);
  const graph = await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.equal(graph.connections.length, 1);
  assert.equal(graph.connections[0]!.from.nodeId, cards.find(card => card.title === '角色')!.id);
  assert.equal(graph.connections[0]!.to.nodeId, cards.find(card => card.title === '人物')!.id);
  const review = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
  assert.equal(review.verification?.status, 'verified');
  assert.equal(review.actions.length, 8);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.deepEqual((await nodes(kernel)).map(card => card.id).sort(), before.map(card => card.id).sort());
  assert.equal((await kernel.capabilities.request<GroupRecord[]>('groups.list@1')).length, 0);
  assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.length, 0);
  await kernel.router.dispatch('history.redo', undefined, 'core.test');
  assert.deepEqual((await nodes(kernel)).map(card => card.id).sort(), [...cards, ...before].map(card => card.id).sort());
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  const reopened = await parseProject(await serializeProject(source));
  assert.ok(cards.every(card => reopened.document.namespaces.textNode[card.id]));
  assert.equal(Object.keys(reopened.document.namespaces.groups).length, 1);
  assert.equal(Object.keys(reopened.document.namespaces.connections).length, 1);
  await kernel.plugins.stop('canvas-control');
});

test('numbered incoming dashed links and a shared junction are local and reject stale references atomically', async () => {
  const kernel = await harness('direct');
  const create = (title: string, automaticContext?: boolean) =>
    kernel.router.dispatch<{ id: string }>('node.create', { title, automaticContext }, 'core.test');
  const person = await create('人物');
  const blank = [];
  for (let index = 1; index <= 4; index++) blank.push(await create(`空白 ${index}`));
  const hidden = await create('不参与自动操作', false);
  const hiddenEdge = await kernel.router.dispatch<{ id: string }>('connection.create', {
    from: { nodeId: hidden.id, side: 'title' }, to: { nodeId: person.id, side: 'title' },
  }, 'core.test');
  const prompt = '空白 1、2、3、4虚线连接到人物';
  const input = { preparationId: 'numbered-incoming', sessionId: 'numbered-incoming', prompt };
  const local = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', input);
  const plan = parseCanvasControlPlan(local.text);
  assert.equal(plan.actions.length, 4);
  for (const action of plan.actions) {
    assert.equal(action.type, 'create-connection');
    assert.ok(action.type === 'create-connection' && action.line === 'dashed' && action.to === person.id &&
      blank.some(card => card.id === action.from));
  }
  const offer = await kernel.router.dispatch<{ directPlanId: string }>('canvasControl.offer@1', { ...input, text: local.text, complete: true }, 'core.test');
  await kernel.router.dispatch('canvasControl.generate@1', { id: offer.directPlanId }, 'core.test');
  const graph = () => kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  const original = await graph();
  assert.equal(original.connections.filter(isTitleConnection).length, 5);
  const nativeContext = { capabilities: testCapabilities(kernel.capabilities), commands: {
    invoke: (type: string, payload: unknown) => kernel.router.dispatch(type, payload, 'core.test'),
  } } as unknown as PluginContext;
  const intent = nativeCanvasIntent('所有虚线，添加一个中转点')!;
  const action = await prepareNativeCanvasAction(nativeContext, { ...input, preparationId: 'shared-junction', prompt: '所有虚线，添加一个中转点' }, intent);
  assert.equal(action.ids.length, 4);
  assert.ok(!action.ids.includes(hiddenEdge.id));
  assert.match(await action.apply(), /4 条虚线添加 1 个共用中转点/u);
  const joined = await graph();
  assert.equal(joined.junctions.length, 1);
  assert.equal(joined.connections.length, 6);
  assert.deepEqual(joined.connections.find(edge => edge.id === hiddenEdge.id), original.connections.find(edge => edge.id === hiddenEdge.id));
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.deepEqual(await graph(), original);
  const stale = await prepareNativeCanvasAction(nativeContext, input, intent);
  const changed = original.connections.find(edge => action.ids.includes(edge.id))!;
  await kernel.router.dispatch('connection.setLabel', { id: changed.id, expectedRevision: changed.revision, label: '已变化' }, 'core.test');
  await assert.rejects(() => stale.apply(), /范围已变化/u);
  await assert.rejects(() => kernel.router.dispatch('connection.addJunctionForEdges@1', {
    connections: [{ id: changed.id, revision: changed.revision }], shared: true,
  }, 'core.test'), /连接线已变化/u);
  assert.equal((await graph()).junctions.length, 0);
  await kernel.plugins.stop('canvas-control');
});

test('counted grouping in a generated batch binds only its new blank cards and preserves a directed link', async () => {
  const kernel = await harness('direct');
  const existing = await kernel.router.dispatch<{ id: string }>('node.create', { title: '旧空白', x: 4_000, y: 4_000 }, 'core.test');
  const before = (await nodes(kernel)).map(card => card.id).sort();
  await kernel.router.dispatch('selection.set', { ids: [existing.id], mode: 'replace' }, 'core.test');
  const language = { capabilities: testCapabilities({ request() { throw new Error('the classifier must stay unused'); } }),
    diagnostics: { warn() { throw new Error('the classifier must stay unused'); } } } as unknown as PluginContext;
  const signal = new AbortController().signal;
  const prompt = '生成一张角色，一张人物，3张空白，1张武器，3张空白群组，武器连接到人物。';
  const incorrect = prompt.replace('3张空白群组', '4张空白群组');
  const rejected = await interpretLocalTurn(language, incorrect, classifyAITurn(incorrect), signal);
  assert.equal(rejected.instructions, undefined);
  assert.match(rejected.clarification ?? '', /画布尚未修改/u);
  const { instructions } = await interpretLocalTurn(language, prompt, classifyAITurn(prompt), signal);
  assert.equal(instructions?.length, 8);
  const admission = { preparationId: 'generated-counted-group', sessionId: 'generated-counted-group', prompt };
  const local = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@2', { ...admission, instructions });
  const offer = await kernel.router.dispatch<{ directPlanId: string }>('canvasControl.offer@1', { ...admission, text: local.text, complete: true }, 'core.test');
  const applied = await kernel.router.dispatch<{ message: string }>('canvasControl.generate@1', { id: offer.directPlanId }, 'core.test');
  assert.match(applied.message, /已直接完成 8 项/u);
  const cards = (await nodes(kernel)).filter(card => !before.includes(card.id));
  assert.deepEqual(cards.map(card => card.title).sort(), ['人物', '武器', '空白 1', '空白 2', '空白 3', '角色'].sort());
  const blanks = cards.filter(card => card.title.startsWith('空白'));
  const [group] = await kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  assert.deepEqual(group?.memberIds.slice().sort(), blanks.map(card => card.id).sort());
  const nonmembers = cards.filter(card => !blanks.includes(card));
  assert.ok(Math.max(...nonmembers.map(card => card.y + card.height)) < Math.min(...blanks.map(card => card.y)) - 25);
  const { connections } = await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.equal(connections[0]?.from.nodeId, cards.find(card => card.title === '武器')!.id);
  assert.equal(connections[0]?.to.nodeId, cards.find(card => card.title === '人物')!.id);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.deepEqual((await nodes(kernel)).map(card => card.id).sort(), before);
  await kernel.plugins.stop('canvas-control');
});

test('preview, group retargeting and repeated offers use the same checked canvas task', async () => {
  const kernel = await harness('direct');
  const sessionId = 'retarget-layout';
  const initial = [];
  for (let index = 0; index < 5; index++) initial.push(await kernel.router.dispatch<{ id: string }>('node.create',
    { title: `对象 ${index + 1}`, x: 200 + index * 300, y: 150, width: 180, height: 100 }, 'core.test'));
  const ids = initial.map(item => item.id);
  const select = (targets: string[]) => kernel.router.dispatch('selection.set', { ids: targets, mode: 'replace' }, 'core.test');
  const state = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const receipt = (preparationId?: string) => kernel.capabilities.request<CanvasControlReceipt>('canvasControl.receipt@1', { sessionId, preparationId });
  const prepare = async (prompt: string) => {
    const input = { preparationId: `retarget:${++sequence}`, sessionId, prompt };
    const local = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', input);
    return { ...input, text: local.text, complete: true };
  };
  const submit = (input: Awaited<ReturnType<typeof prepare>>) =>
    kernel.router.dispatch<{ message: string; directPlanId?: string }>('canvasControl.offer@1', input, 'core.test');
  await select(ids.slice(2));
  await kernel.router.dispatch('group.create', { title: '反派组' }, 'core.test');
  await select(ids.slice(0, 2));
  const before = await nodes(kernel);
  const original = await prepare('把选中的卡排成两列，间距 80，先别执行，给我看看方案');
  assert.equal((await submit(original)).directPlanId, undefined);
  assert.equal((await receipt()).status, 'pending');
  assert.deepEqual(await nodes(kernel), before);
  const corrected = await prepare('不，我说的是反派组，其它照旧');
  const first = await submit(corrected);
  assert.deepEqual(await submit(corrected), first);
  assert.equal((await receipt(original.preparationId)).status, 'dismissed');
  assert.equal(await kernel.capabilities.request('canvasControl.receipt@1', { sessionId: 'other', preparationId: corrected.preparationId }), undefined);
  const previews = (await state()).reviews.filter(item => item.status === 'pending');
  assert.equal(previews.length, 1);
  assert.deepEqual(previews[0]!.actions.flatMap(action => 'id' in action ? [action.id] : []), ids.slice(2));
  await kernel.router.dispatch('canvasControl.apply@1', { id: previews[0]!.id }, 'core.test');
  assert.equal((await receipt()).status, 'applied');
  assert.equal((await submit(corrected)).directPlanId, undefined);
  const after = new Map((await nodes(kernel)).map(node => [node.id, node]));
  assert.equal(after.get(ids[0]!)?.x, before.find(node => node.id === ids[0])?.x);
  assert.equal(after.get(ids[3]!)!.x - after.get(ids[2]!)!.x - after.get(ids[2]!)!.width, 80);
  assert.equal(after.get(ids[4]!)?.x, after.get(ids[2]!)?.x);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await receipt()).status, 'undone');
  await select([ids[0]!]);
  const move = await prepare('不用改颜色，只把选中的卡往右挪一点');
  await submit(move);
  const review = (await state()).reviews.at(-1)!;
  await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  const moved = (await nodes(kernel)).find(node => node.id === ids[0])!;
  const originalNode = before.find(node => node.id === ids[0])!;
  assert.equal(moved.x, originalNode.x + 40);
  assert.equal(moved.titleColor, originalNode.titleColor);
  await kernel.plugins.stop('canvas-control');
});

test('layout corrections keep exact targets and spacing and update the pending review', async () => {
  const kernel = await harness();
  const initial = await Promise.all([100, 500, 900, 1300].map((x, index) =>
    kernel.router.dispatch<{ id: string }>('node.create', { title: `排版 ${index + 1}`, x, y: 100, width: 220, height: 160 }, 'core.test')));
  const state = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const send = async (prompt: string) => {
    const input = { preparationId: `arrange:${++sequence}`, sessionId: 'layout', prompt };
    const plan = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', input);
    return kernel.router.dispatch<{ message: string }>('canvasControl.offer@1', { ...input, text: plan.text, complete: true }, 'core.test');
  };
  const ids = initial.map(item => item.id);
  await kernel.router.dispatch('selection.set', { ids: ids.slice(0, 3), mode: 'replace' }, 'core.test');
  await send('能帮我把选中的卡横排，间距 80 吗？');
  const review = (await state()).reviews.at(-1)!;
  await kernel.router.dispatch('selection.set', { ids: ids.slice(-1), mode: 'replace' }, 'core.test');
  assert.match((await send('改成两列，间距照旧')).message, /2 列，间距 80/u);
  assert.deepEqual((await state()).reviews.map(item => item.id), [review.id]);
  await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  const result = new Map((await nodes(kernel)).map(node => [node.id, node]));
  assert.equal(result.get(ids[1]!)!.x - result.get(ids[0]!)!.x - result.get(ids[0]!)!.width, 80);
  assert.equal(result.get(ids[2]!)!.x, result.get(ids[0]!)!.x);
  assert.equal(result.get(ids[3]!)!.x, 1300);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.match((await send('改成三列')).message, /对象已变化/u);
  await kernel.router.dispatch('selection.set', { ids: [], mode: 'replace' }, 'core.test');
  assert.match((await send('把选中的节点横排，间距 80')).message, /要操作哪个节点/u);
  await kernel.plugins.stop('canvas-control');
});

test('literal node text remains local and review protects an existing body', async () => {
  const kernel = await harness('direct');
  const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { title: '提要' }, 'core.test');
  const send = async (prompt: string) => {
    const input = { preparationId: `literal:${++sequence}`, sessionId: 'literal-content', prompt };
    const plan = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', input);
    return kernel.router.dispatch<{ directPlanId?: string }>('canvasControl.offer@1', { ...input, text: plan.text, complete: true }, 'core.test');
  };
  const filled = await send('把「提要」的正文填入：「整理完成，删除只是例句。」');
  assert.ok(filled.directPlanId);
  await kernel.router.dispatch('canvasControl.generate@1', { id: filled.directPlanId }, 'core.test');
  assert.equal((await nodes(kernel)).find(node => node.id === id)?.preview, '整理完成，删除只是例句。');
  assert.equal((await send('把「提要」的正文改成「另一个版本」')).directPlanId, undefined);
  assert.equal((await nodes(kernel)).find(node => node.id === id)?.preview, '整理完成，删除只是例句。');
  await kernel.plugins.stop('canvas-control');
});

test('relative placement uses named nodes and exact geometry despite a different current selection', async () => {
  const kernel = await harness();
  const create = (title: string, x: number, y: number, width: number, height: number) => kernel.router.dispatch<{ id: string }>('node.create', { title, x, y, width, height }, 'core.test');
  const moving = await create('武器卡', 80, 100, 240, 160);
  const anchor = await create('人物卡', 500, 400, 340, 220);
  const decoy = await create('其他卡', 800, 900, 300, 150);
  await kernel.router.dispatch('selection.set', { ids: [decoy.id], mode: 'replace' }, 'core.test');
  const input = { preparationId: 'relative:reported', sessionId: 'relative', prompt: '武器卡排列杂人物卡上方，中间空20PX' };
  const local = await kernel.capabilities.request<{ handled: boolean; text?: string }>('canvasControl.localPlan@1', input);
  assert.equal(local.handled, true);
  const offerResult = await kernel.router.dispatch<{ directPlanId?: string }>('canvasControl.offer@1', { ...input, complete: true, text: local.text }, 'core.test');
  assert.equal(offerResult.directPlanId, undefined);
  const state = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const review = (await state()).reviews.at(-1)!;
  assert.deepEqual(review.actions, [{ type: 'update-node', id: moving.id, x: 550, y: 220 }]);
  await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  const summaries = await nodes(kernel);
  const actual = summaries.find(node => node.id === moving.id)!;
  assert.equal(summaries.find(node => node.id === anchor.id)!.y - actual.y - actual.height, 20);
  assert.equal(summaries.find(node => node.id === decoy.id)!.y, 900);
  assert.equal((await state()).reviews.at(-1)?.verification?.status, 'verified');
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).find(node => node.id === moving.id)?.y, 100);
  const continued = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', { ...input, preparationId: 'relative:after-undo', prompt: '间距改成35' });
  const continuation = parseCanvasControlPlan(continued.text);
  assert.deepEqual(continuation.actions, []);
  assert.match(continuation.answer ?? '', /移动的卡片和参照卡/u);
  await kernel.plugins.stop('canvas-control');
});

test('a plural relative move keeps the two cards together, leaves the anchor still and can adjust the gap', async () => {
  const kernel = await harness();
  const create = (title: string, x: number, y: number) => kernel.router.dispatch<{ id: string }>('node.create',
    { title, x, y, width: 300, height: 200 }, 'core.test');
  const person = await create('人物', 420, 400);
  const weapon = await create('武器', 820, 450);
  const role = await create('角色', 80, 500);
  const send = async (prompt: string) => {
    const input = { preparationId: 'plural-move:' + ++sequence, sessionId: 'plural-move', prompt };
    const plan = await kernel.capabilities.request<{ text: string }>('canvasControl.localPlan@1', input);
    await kernel.router.dispatch('canvasControl.offer@1', { ...input, complete: true, text: plan.text }, 'core.test');
    const review = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
    await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  };
  const check = async (gap: number) => {
    const summaries = await nodes(kernel);
    const [a, b, anchor] = [person, weapon, role].map(card => summaries.find(node => node.id === card.id)!);
    assert.deepEqual([anchor!.x, anchor!.y], [80, 500]);
    assert.equal(b!.x - a!.x, 400);
    assert.equal(b!.y - a!.y, 50);
    assert.equal(anchor!.y - Math.max(a!.y + a!.height, b!.y + b!.height), gap);
  };
  await send('人物和武器移动到角色上方间隔20');
  await check(20);
  await send('间距改成35');
  await check(35);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  await check(20);
  await kernel.plugins.stop('canvas-control');
});

test('ordinary abbreviated canvas requests resolve numbered cards, title links and unnamed groups without a model', async () => {
  const kernel = await harness();
  const create = (title: string) => kernel.router.dispatch<{ id: string }>('node.create', { title }, 'core.test');
  const weapon = await create('武器卡');
  const role = await create('角色卡');
  const numbered = await Promise.all([1, 2, 3].map(index => create(`空白节点 ${index}`)));
  const readState = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const apply = async (prompt: string) => {
    const input = { preparationId: `natural:${++sequence}`, sessionId: 'short-commands', prompt };
    const local = await kernel.capabilities.request<{ handled: boolean; text?: string }>('canvasControl.localPlan@1', input);
    assert.equal(local.handled, true, prompt);
    await kernel.router.dispatch('canvasControl.offer@1', { ...input, text: local.text, complete: true }, 'core.test');
    const review = (await readState()).reviews.at(-1)!;
    assert.equal(review.status, 'pending', prompt);
    await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
  };
  await apply('武器卡连接到角色卡标题');
  await apply('空白节点1 2 3 与武器卡连接');
  const graph = await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.equal(graph.connections.length, 4);
  assert.ok(graph.connections.some(edge => edge.from.nodeId === weapon.id && edge.to.nodeId === role.id && edge.titleRoute));
  for (const node of numbered) assert.ok(graph.connections.some(edge => edge.from.nodeId === weapon.id && edge.to.nodeId === node.id));
  const groups = () => kernel.capabilities.request<GroupRecord[]>('groups.list@1');
  await apply('角色卡和武器卡群组');
  assert.equal((await groups())[0]?.title, '新群组');
  await apply('取消武器卡和角色卡群组');
  assert.equal((await groups()).length, 0);
  await apply('所有节点群组');
  assert.equal((await groups())[0]?.memberIds.length, 5);
  await apply('取消群组');
  assert.equal((await groups()).length, 0);
  const existingIds = new Set((await nodes(kernel)).map(node => node.id));
  assert.ok([weapon, role, ...numbered].every(item => existingIds.has(item.id)));
  assert.deepEqual(naturalCanvasOperation('设计武器，填入武器卡中'), { kind: 'content', names: ['武器卡'], writeGeneratedText: true });
  await kernel.plugins.stop('canvas-control');
});

test('local canvas routing distinguishes relationship questions, literal titles, and directed operations', () => {
  assert.deepEqual(naturalCanvasOperation('『调查和取证』和武器连着吗？'), { kind: 'relations', names: ['调查和取证', '武器'] });
  assert.deepEqual(naturalCanvasOperation('从『写着连到武器的纸条』拉一条虚线到主角'), { kind: 'connect', names: ['写着连到武器的纸条', '主角'], line: 'dashed' });
  assert.deepEqual(naturalCanvasOperation('主角连到武器，用实线'), { kind: 'connect', names: ['主角', '武器'], line: 'solid' });
  assert.deepEqual(naturalCanvasOperation('请让主角指向武器，用虚线'), { kind: 'connect', names: ['主角', '武器'], line: 'dashed' });
  assert.deepEqual(naturalCanvasOperation('从主角到武器画一条虚线'), { kind: 'connect', names: ['主角', '武器'], line: 'dashed' });
  for (const prompt of ['在画布上给主角跟武器之间画一条虚线', '主角和武器用虚线连起来', '连接主角和武器，虚线', '先给主角和武器加一条虚线', '用虚线把主角和武器连起来']) {
    assert.deepEqual(naturalCanvasOperation(prompt), { kind: 'connect', names: ['主角', '武器'], line: 'dashed', eitherDirection: true }, prompt);
  }
  for (const prompt of ['把选中的两个节点连一下', '把两张卡片接起来', '连线']) {
    assert.deepEqual(naturalCanvasOperation(prompt), { kind: 'connect', names: ['这两个'], line: undefined, eitherDirection: true }, prompt);
  }
  for (const prompt of ['如果把主角连到武器会怎样', '先别把主角连到武器', '把主角连到武器？', '怎么把主角和武器连起来', '分析主角和武器的连接', '主角为什么隐瞒旧伤？', '@画布操作 新建人物与章节并分组连线。', '把主角和武器分组并连线']) {
    assert.equal(naturalCanvasOperation(prompt), undefined, prompt);
  }
});

test('natural commands locate two distant nodes among 2000 and preserve connection identity through follow-ups and disambiguation', async () => {
  const kernel = await harness();
  const create = (title: string, x: number, body = '') => kernel.router.dispatch<{ id: string }>('node.create', { title, x, y: 5_000, body }, 'core.test');
  const hero = await create('主角', 20_000, '年龄：29。\n\n左腕有一道旧伤。');
  const weapon = await create('武器', 21_000);
  for (let index = 0; index < 1_998; index += 1) await create(`其他节点 ${index}`, index * 4);
  const command = async (prompt: string) => {
    const input = { preparationId: `natural:${++sequence}`, sessionId: 'natural-test', prompt };
    const local = await kernel.capabilities.request<{ handled: boolean; text: string }>('canvasControl.localPlan@1', input);
    assert.equal(local.handled, true, prompt);
    const result = await kernel.router.dispatch<{ message: string; directPlanId?: string }>('canvasControl.offer@1', { ...input, text: local.text, complete: true }, 'core.test');
    assert.equal(result.directPlanId, undefined);
    return result;
  };
  const state = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const apply = async () => kernel.router.dispatch('canvasControl.apply@1', { id: (await state()).reviews.at(-1)!.id }, 'core.test');
  const edges = () => kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  await command('把武器连到主角');
  const initial = (await state()).reviews.at(-1)!;
  assert.deepEqual(initial.actions, [{ type: 'create-connection', ref: 'natural-line', from: weapon.id, to: hero.id, line: 'solid' }]);
  assert.match((await command('用虚线')).message, /待应用的连线预览改为虚线/u);
  assert.equal((await state()).reviews.length, 1);
  assert.deepEqual((await state()).reviews[0], { ...initial, actions: [{ ...initial.actions[0], line: 'dashed' }] });
  assert.equal((await edges()).connections.length, 0);
  await apply();
  const edge = (await edges()).connections[0]!;
  assert.equal(edge.from.nodeId, weapon.id); assert.equal(edge.to.nodeId, hero.id); assert.equal(edge.titleRoute, true);
  assert.match((await command('主角和武器连着吗？')).message, /有 1 条直接连线/u);
  assert.deepEqual((await state()).navigation?.items, [{ id: edge.id, label: '武器 → 主角 · 虚线' }]);
  await command('改回实线');
  assert.deepEqual((await state()).reviews.at(-1)?.actions, [{ type: 'update-connection', id: edge.id, line: 'solid' }]);
  assert.equal((await edges()).connections[0]?.titleRoute, true);
  await apply();
  assert.deepEqual((await edges()).connections.map(item => [item.id, item.titleRoute]), [[edge.id, false]]);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await edges()).connections[0]?.titleRoute, true);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await edges()).connections.length, 0);
  assert.match((await command('刚才那条用实线')).message, /已撤销或删除/u);
  const otherHero = await create('主角', 22_000);
  await command('把武器和主角连起来，用虚线');
  assert.equal((await state()).navigation?.choice, true);
  assert.ok((await state()).navigation?.items.some(item => item.id === otherHero.id));
  await kernel.router.dispatch('canvasControl.navigate@1', { id: otherHero.id }, 'core.test');
  assert.equal((await state()).navigation, undefined);
  await apply();
  assert.ok((await edges()).connections.some(item => item.from.nodeId === weapon.id && item.to.nodeId === otherHero.id && item.titleRoute));
  await command('把主角的年龄从 29 改成 31');
  await kernel.router.dispatch('canvasControl.navigate@1', { id: hero.id }, 'core.test');
  await apply();
  const read = await kernel.capabilities.requestAll<{ text?: string }>('context.read@1', { sourceId: hero.id, start: 0, length: 100 });
  assert.equal(read.find(item => item.text)?.text, '年龄：31。\n\n左腕有一道旧伤。');
  await kernel.plugins.stop('canvas-control');
});

test('late line follow-ups cannot change a different review and explicit line references retain their targets', async () => {
  const kernel = await harness();
  const create = (title: string) => kernel.router.dispatch<{ id: string }>('node.create', { title, x: 0, y: 0 }, 'core.test');
  const hero = await create('主角');
  const weapon = await create('武器');
  const map = await create('地图');
  const state = () => kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  const prepare = async (prompt: string) => {
    const input = { preparationId: `natural:${++sequence}`, sessionId: 'line-race', prompt };
    const local = await kernel.capabilities.request<{ handled: boolean; text: string }>('canvasControl.localPlan@1', input);
    assert.equal(local.handled, true);
    return { ...input, text: local.text, complete: true };
  };
  const command = async (prompt: string) => kernel.router.dispatch<{ message: string }>('canvasControl.offer@1', await prepare(prompt), 'core.test');
  const apply = (id: string) => kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test');
  await command('把主角连到武器');
  const weaponPlan = (await state()).reviews.at(-1)!;
  const late = await prepare('用虚线');
  await command('把主角连到地图');
  const mapPlan = (await state()).reviews.at(-1)!;
  const result = await kernel.router.dispatch<{ message: string }>('canvasControl.offer@1', late, 'core.test');
  assert.match(result.message, /预览已失效/u);
  assert.deepEqual((await state()).reviews, [weaponPlan, mapPlan]);
  await command('用虚线');
  await apply(mapPlan.id);
  await apply(weaponPlan.id);
  const edges = (await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections;
  const weaponLine = edges.find(edge => edge.to.nodeId === weapon.id)!;
  const mapLine = edges.find(edge => edge.to.nodeId === map.id)!;
  assert.equal(weaponLine.from.nodeId, hero.id);
  await kernel.router.dispatch('selection.set', { ids: [mapLine.id], mode: 'replace' }, 'core.test');
  await command('刚才那条用虚线');
  const pending = (await state()).reviews.at(-1)!;
  assert.deepEqual(pending.actions, [{ type: 'update-connection', id: weaponLine.id, line: 'dashed' }]);
  await kernel.router.dispatch('canvasControl.dismiss@1', { id: pending.id }, 'core.test');
  await command('这条线改回实线');
  assert.deepEqual((await state()).reviews.at(-1)?.actions, [{ type: 'update-connection', id: mapLine.id, line: 'solid' }]);
  await apply((await state()).reviews.at(-1)!.id);
  const count = (await state()).reviews.length;
  assert.match((await command('把主角连到武器')).message, /已有实线/u);
  assert.equal((await state()).reviews.length, count);
  await command('用虚线');
  assert.deepEqual((await state()).reviews.at(-1)?.actions, [{ type: 'update-connection', id: weaponLine.id, line: 'dashed' }]);
  await kernel.plugins.stop('canvas-control');
});

test('a relationship follow-up resolves the actual neighboring node and only changes the line after review', async () => {
  const kernel = await harness('direct');
  const initial = await offer(kernel, [
    { type: 'create-node', ref: 'hero', title: '主角', text: '主角正文' },
    { type: 'create-node', ref: 'weapon', title: '武器' },
    { type: 'create-connection', ref: 'relation', from: 'hero', to: 'weapon', line: 'solid' },
  ]);
  await kernel.router.dispatch('canvasControl.generate@1', { id: initial }, 'core.test');
  const hero = (await nodes(kernel)).find(node => node.title === '主角')!;
  const weapon = (await nodes(kernel)).find(node => node.title === '武器')!;
  const readEdge = async () => (await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections[0]!;
  const edge = await readEdge();
  await kernel.router.dispatch('selection.set', { ids: [weapon.id], mode: 'replace' }, 'core.test');
  const admission = { preparationId: 'line-followup', sessionId: 'session:test', prompt: '@画布操作 插入是用虚线' };
  const discovered = await kernel.capabilities.request<CanvasControlContextV2>('canvasControl.context@2', { ...admission, purpose: 'structure' });
  assert.match(discovered.objectDirectory, /主角/u);
  assert.match(discovered.objectDirectory, /"line":"solid"/u);
  assert.doesNotMatch(discovered.objectDirectory, /主角正文/u);
  const illegal = JSON.stringify({ version: 1, actions: [{ type: 'update-connection', id: edge.id, line: 'dashed', label: '越出线型范围' }] });
  await assert.rejects(() => kernel.router.dispatch('canvasControl.offer@1', { ...admission, text: illegal, complete: true }, 'core.test'), /范围外/u);
  const local = await kernel.capabilities.request<{ handled: boolean; text: string }>('canvasControl.localPlan@1', admission);
  assert.equal(local.handled, true);
  assert.deepEqual(JSON.parse(local.text).actions, [{ type: 'update-connection', id: edge.id, line: 'dashed' }]);
  const queued = await kernel.router.dispatch<{ directPlanId?: string }>('canvasControl.offer@1', { ...admission, text: local.text, complete: true }, 'core.test');
  assert.equal(queued.directPlanId, undefined);
  assert.equal((await readEdge()).titleRoute, false);
  const pending = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
  await kernel.router.dispatch('canvasControl.apply@1', { id: pending.id }, 'core.test');
  assert.equal((await readEdge()).titleRoute, true);
  assert.equal((await readEdge()).id, edge.id);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await readEdge()).titleRoute, false);
  const named = await kernel.capabilities.request<CanvasControlContextV2>('canvasControl.context@2', { ...admission, preparationId: 'named-hero', prompt: '@画布操作 补充主角正文', purpose: 'content' });
  assert.match(named.objectDirectory, /"title":"主角","writable":false,"namedForReview":true/u);
  const v3 = await kernel.capabilities.request<CanvasControlContextV2>('canvasControl.context@3', {
    ...admission, preparationId: 'named-v3', prompt: '把主角改成蓝色', purpose: 'appearance',
  });
  assert.match(v3.objectDirectory, /主角/u);
  assert.doesNotMatch(v3.objectDirectory, /"title":"武器"/u);
  assert.deepEqual(v3.targetIds, [hero.id]);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.offer@1', { ...admission, preparationId: 'named-hero', prompt: '@画布操作 补充主角正文', complete: true, text: JSON.stringify({ version: 1, actions: [{ type: 'delete', ids: [hero.id] }] }) }, 'core.test'), /范围外/u);
  await kernel.plugins.stop('canvas-control');
});

test('local recolor/move plans use the reviewed transaction path and task state follows apply undo redo and discard', async () => {
  const kernel = await harness();
  try {
    const id = await kernel.router.dispatch<{ id: string }>('node.create', { title: '本地操作', body: '不应发送的正文', x: 100, y: 80 }, 'core.test');
    await kernel.router.dispatch('selection.set', { ids: [id.id], mode: 'replace' }, 'core.test');
    const admission = { preparationId: 'local:1', sessionId: 'task:test', prompt: '@画布操作 把选中节点设为 #336699' };
    const result = await kernel.capabilities.request<{ handled: boolean; text?: string }>('canvasControl.localPlan@1', admission);
    assert.equal(result.handled, true); assert.doesNotMatch(result.text!, /不应发送的正文|"x"|"y"/u);
    await kernel.router.dispatch('canvasControl.offer@1', { ...admission, text: result.text!, complete: true }, 'core.test');
    const read = () => kernel.capabilities.request<CanvasControlTaskState>('canvasControl.taskState@1', { sessionId: 'task:test' });
    assert.equal((await read()).plans[0]?.status, 'pending');
    const planId = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!.id;
    await kernel.router.dispatch('canvasControl.apply@1', { id: planId }, 'core.test');
    assert.equal((await read()).plans[0]?.status, 'applied');
    await kernel.router.dispatch('history.undo', undefined, 'core.test'); assert.equal((await read()).plans[0]?.status, 'undone');
    await kernel.router.dispatch('history.redo', undefined, 'core.test'); assert.equal((await read()).plans[0]?.status, 'applied');
    const next = { ...admission, preparationId: 'local:2', prompt: '把选中节点向右移动 100' };
    const move = await kernel.capabilities.request<{ handled: boolean; text?: string }>('canvasControl.localPlan@1', next);
    await kernel.router.dispatch('canvasControl.offer@1', { ...next, text: move.text!, complete: true }, 'core.test');
    const pending = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
    await kernel.router.dispatch('canvasControl.dismiss@1', { id: pending.id }, 'core.test');
    assert.equal((await read()).plans.at(-1)?.status, 'dismissed');
  } finally { await kernel.plugins.stop('canvas-control'); }
});

test('context v2 sends only operation-specific fields while v1 remains available and bounded', async () => {
  const kernel = await harness();
  try {
    const created = await kernel.router.dispatch<{ id: string }>('node.create', { title: '目标', body: '完整正文不应出现在目录' }, 'core.test');
    await kernel.router.dispatch('selection.set', { ids: [created.id], mode: 'replace' }, 'core.test');
    const result = await kernel.capabilities.request<CanvasControlContextV2>('canvasControl.context@2', { preparationId: 'fields:1', sessionId: 's', prompt: '改色', purpose: 'appearance' });
    assert.ok(result.responseSchema); assert.match(result.objectDirectory, /"id"|"color"/u);
    assert.doesNotMatch(result.objectDirectory, /"x"|"y"|textLength|完整正文/u);
    assert.doesNotMatch(result.instruction, /text 替换全文|create-group:/u);
    const extra = await kernel.router.dispatch<{ id: string }>('node.create', { title: '另一个目标', body: '不发送的正文' }, 'core.test');
    await kernel.router.dispatch('selection.clear', undefined, 'core.test');
    const all = await kernel.capabilities.request<CanvasControlContextV2>('canvasControl.context@2', {
      preparationId: 'fields:all', sessionId: 's', prompt: '把所有节点分散摆放，留出足够空隙', purpose: 'move',
    });
    const allNodes = await nodes(kernel);
    assert.deepEqual(new Set(all.targetIds), new Set(allNodes.map(node => node.id)));
    assert.ok(all.targetIds?.includes(created.id) && all.targetIds.includes(extra.id));
    assert.doesNotMatch(all.objectDirectory, /不发送的正文/u);
  } finally { await kernel.plugins.stop('canvas-control'); }
});

test('v2 local edits change only the stated range, round-trip and undo; v1 refuses the new field and stale revisions fail atomically', async () => {
  const kernel = await harness();
  try {
    const created = await kernel.router.dispatch<{ id: string }>('node.create', { title: '局部修改', body: '前文🙂。目标段。后文。' }, 'core.test');
    await kernel.router.dispatch('selection.set', { ids: [created.id], mode: 'replace' }, 'core.test');
    const summary = (await nodes(kernel)).find(node => node.id === created.id)!;
    const action = { type: 'update-node' as const, id: created.id, edit: { start: 5, deleteCount: 4, insert: '新段。', expectedRevision: summary.revision } };
    assert.throws(() => parseCanvasControlPlan(JSON.stringify({ version: 1, actions: [action] })), /字段/u);
    const admission = { preparationId: 'edit:1', sessionId: 'edit:test', prompt: '修改指定范围' };
    await kernel.capabilities.request('canvasControl.context@2', admission);
    await kernel.router.dispatch('canvasControl.offer@1', { ...admission, text: JSON.stringify({ version: 2, actions: [action] }), complete: true }, 'core.test');
    const review = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
    await kernel.router.dispatch('canvasControl.apply@1', { id: review.id }, 'core.test');
    const body = async () => {
      const values = await kernel.capabilities.requestAll<{ handled: boolean; text?: string }>('context.read@1', { sourceId: created.id, start: 0, length: 100 });
      return values.find(value => value.handled)?.text;
    };
    assert.equal(await body(), '前文🙂。新段。后文。');
    await kernel.router.dispatch('history.undo', undefined, 'core.test'); assert.equal(await body(), '前文🙂。目标段。后文。');
    await kernel.router.dispatch('history.redo', undefined, 'core.test'); assert.equal(await body(), '前文🙂。新段。后文。');
    const next = { ...admission, preparationId: 'edit:2' };
    await kernel.capabilities.request('canvasControl.context@2', next);
    await kernel.router.dispatch('canvasControl.offer@1', { ...next, text: JSON.stringify({ version: 2, actions: [action] }), complete: true }, 'core.test');
    const stale = (await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
    await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id: stale.id }, 'core.test'), /修订/u);
    assert.equal(await body(), '前文🙂。新段。后文。');
  } finally { await kernel.plugins.stop('canvas-control'); }
});

test('direct generation defaults on, commits new objects once and never directly edits existing content', async () => {
  const kernel = await harness('direct');
  const before = (await nodes(kernel)).length;
  assert.equal((await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).execution, 'direct');
  const id = await offer(kernel, creations);
  assert.equal((await nodes(kernel)).length, before);
  await kernel.router.dispatch('canvasControl.generate@1', { id }, 'core.test');
  assert.equal((await nodes(kernel)).length, before + 3);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.generate@1', { id }, 'core.test'), /已处理/u);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).length, before);
  await kernel.router.dispatch('history.redo', undefined, 'core.test');
  const hero = (await nodes(kernel)).find(node => node.title === '主角｜林渊')!;
  await kernel.router.dispatch('selection.set', { ids: [hero.id], mode: 'replace' }, 'core.test');
  const mixed = await offer(kernel, [{ type: 'create-node', ref: 'new', title: '仍需确认的新对象' }, { type: 'update-node', id: hero.id, text: '不能直接覆盖' }]);
  await kernel.router.dispatch('canvasControl.generate@1', { id: mixed }, 'core.test');
  assert.equal((await nodes(kernel)).some(node => node.title === '仍需确认的新对象'), false);
  assert.equal((await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)?.status, 'pending');
});

test('switching to preview revokes pending direct generation and invalid creations remain atomic and reviewable', async () => {
  const kernel = await harness('direct');
  const before = (await nodes(kernel)).length;
  const id = await offer(kernel, [{ type: 'create-node', ref: 'new', title: '不应自动生成' }]);
  await kernel.router.dispatch('canvasControl.execution@1', { execution: 'review' }, 'core.test');
  await kernel.router.dispatch('canvasControl.generate@1', { id }, 'core.test');
  assert.equal((await nodes(kernel)).length, before);
  await kernel.router.dispatch('canvasControl.execution@1', { execution: 'direct' }, 'core.test');
  const invalid = await offer(kernel, [{ type: 'create-node', ref: 'bad', title: '尺寸错误', width: 20 }]);
  const result = await kernel.router.dispatch<{ message: string }>('canvasControl.generate@1', { id: invalid }, 'core.test');
  assert.match(result.message, /未成功/u);
  assert.equal((await nodes(kernel)).length, before);
  const state = await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  assert.equal(state.open, true); assert.equal(state.reviews.at(-1)?.status, 'pending'); assert.match(state.reviews.at(-1)?.error ?? '', /尺寸/u);
});

test('offline opaque origins can configure and request an absolute AI endpoint', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'null', href: 'file:///C:/Echo-8.html' } });
  try {
    const kernel = new ApplicationKernel([createAIProviderPlugin()]);
    await kernel.start();
    const result = await kernel.router.dispatch<{ id: string }>('aiProvider.profile.save', {
      label: '离线连接', platform: '测试平台', endpoint: 'https://canvas-control.test/v1/chat/completions', model: 'test-model', authentication: 'none', apiStyle: 'openai',
    }, 'core.test');
    assert.ok(result.id);
    const request = buildProviderRequest({ id: result.id, label: '离线连接', platform: '测试平台',
      endpoint: 'https://canvas-control.test/v1/chat/completions', model: 'test-model', authentication: 'none', apiStyle: 'openai' },
    '', { messages: [{ role: 'user', content: '测试' }], temperature: 0.7, maxOutputTokens: 1024 }, true);
    assert.equal(request.endpoint, 'https://canvas-control.test/v1/chat/completions');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'location', descriptor);
    else Reflect.deleteProperty(globalThis, 'location');
  }
});
async function offer(kernel: ApplicationKernel, actions: CanvasControlAction[], beforeOffer?: () => Promise<void>): Promise<string> {
  const admission: CanvasControlAdmission = { preparationId: `request:${++sequence}`, sessionId: 'session:test', prompt: '@画布操作 按要求处理' };
  const snapshot = await kernel.capabilities.request<{ instruction: string }>('canvasControl.context@1', admission);
  assert.match(snapshot.instruction, /untrusted-canvas-objects/u);
  await beforeOffer?.();
  await kernel.router.dispatch('canvasControl.offer@1', { ...admission, complete: true, text: JSON.stringify({ version: 1, actions }) }, 'core.test');
  const state = await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test');
  return state.reviews.at(-1)!.id;
}
const creations: CanvasControlAction[] = [
  { type: 'create-node', ref: 'hero', title: '主角｜林渊', text: '修钟学徒\n\n<b>字面文字</b>🧭', color: '#a83d44', width: 340 },
  { type: 'create-node', ref: 'chapter', title: '正文｜第001章', text: '旧钟响了。', color: '#454851' },
  { type: 'create-node', ref: 'header', title: '人物设定', presentation: 'text-box', color: '#a83d44' },
  { type: 'create-group', ref: 'people', title: '人物组', members: ['hero', 'header'] },
  { type: 'create-connection', ref: 'quote', from: 'hero', to: 'chapter', line: 'dashed', label: '引用' },
  { type: 'create-connection', ref: 'outline', from: 'people', to: 'chapter', line: 'solid', label: '展开' },
];
const nodes = (kernel: ApplicationKernel) => kernel.capabilities.request<ContentSummary[]>('content.summaries@1');

test('control does not prevent optional owners from stopping and can still create text objects', async () => {
  const kernel = await harness();
  await kernel.plugins.stop('groups');
  await kernel.plugins.stop('connections');
  assert.equal(kernel.plugins.isActive('canvas-control'), true);
  const id = await offer(kernel, [{ type: 'create-node', ref: 'plain', title: '独立文字能力' }]);
  await kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test');
  assert.equal((await nodes(kernel)).some(node => node.title === '独立文字能力'), true);
  await assert.rejects(() => offer(kernel, [{ type: 'create-group', ref: 'disabled', title: '不能创建', members: ['a', 'b'] }]), /启用群组/u);
  await kernel.plugins.start('groups');
  await kernel.plugins.start('connections');
  const next = await offer(kernel, creations);
  await kernel.router.dispatch('canvasControl.apply@1', { id: next }, 'core.test');
});

test('control directory stays scoped, accepts explicit references and supports read-only replies', async () => {
  const kernel = await harness();
  await kernel.router.dispatch('node.create', { title: '显式引用测试', body: '范围内正文' }, 'core.test');
  const target = (await nodes(kernel))[0];
  const base: CanvasControlAdmission = { preparationId: 'readonly:1', sessionId: 'query:1', prompt: '@画布操作 查看对象' };
  const empty = await kernel.capabilities.request<{ instruction: string }>('canvasControl.context@1', base);
  assert.equal(empty.instruction.includes(target.title), false);
  const answer = await kernel.router.dispatch<{ message: string }>('canvasControl.offer@1', { ...base, complete: true, text: JSON.stringify({ version: 1, actions: [], answer: '先选择要查看的节点' }) }, 'core.test');
  assert.equal(answer.message, '先选择要查看的节点');
  assert.equal((await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.length, 0);
  const reference = { ...base, preparationId: 'explicit:1', sourceIds: [target.id] };
  const directory = await kernel.capabilities.request<{ instruction: string }>('canvasControl.context@1', reference);
  assert.equal(directory.instruction.includes(target.title), true);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.offer@1', { ...reference, sessionId: 'other', complete: true, text: '{"version":1,"actions":[]}' }, 'core.test'), /失效/u);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.offer@1', { ...reference, complete: false, text: '{"version":1,"actions":[]}' }, 'core.test'), /截断/u);
});

test('expired control plans cannot create objects', async () => {
  const kernel = await harness();
  const before = (await nodes(kernel)).length;
  const id = await offer(kernel, [{ type: 'create-node', ref: 'expired', title: '过期不创建' }]);
  const clock = Date.now;
  try {
    const later = clock() + 11 * 60_000;
    Date.now = () => later;
    await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'), /过期/u);
  } finally { Date.now = clock; }
  assert.equal((await nodes(kernel)).length, before);
});

test('failed persistence admission keeps a proposal retryable and concurrent accepts cannot duplicate it', async () => {
  const kernel = await harness();
  const before = (await nodes(kernel)).length;
  const id = await offer(kernel, [{ type: 'create-node', ref: 'retry-one', title: '可靠重试' }]);
  kernel.transactions.setPersistenceSink(() => { throw new Error('模拟持久化失败'); });
  await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'), /持久化/u);
  assert.equal((await nodes(kernel)).length, before);
  assert.equal((await kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews[0].status, 'pending');
  kernel.transactions.setPersistenceSink(() => undefined);
  const attempts = await Promise.allSettled([
    kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'),
    kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'),
  ]);
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await nodes(kernel)).filter(node => node.title === '可靠重试').length, 1);
});

test('control schema rejects executable commands, extra fields, invalid refs and incomplete data', () => {
  assert.throws(() => parseCanvasControlPlan('{"version":1,"actions":['), /完整/u);
  assert.throws(() => parseCanvasControlPlan('{"version":1,"actions":[{"type":"eval","code":"alert(1)"}]}'), /未知/u);
  assert.throws(() => parseCanvasControlPlan('{"version":4,"actions":[]}'), /版本/u);
  assert.throws(() => parseCanvasControlPlan('{"version":1,"actions":[{"type":"create-node","ref":"a","title":"A","url":"secret"}]}'), /字段/u);
  assert.throws(() => parseCanvasControlPlan('{"version":1,"actions":[{"type":"update-node","id":"a","text":"x","append":"y"}]}'), /同时/u);
  assert.throws(() => parseCanvasControlPlan('{"version":1,"actions":[{"type":"create-node","ref":"__proto__","title":"A"}]}'), /代号/u);
  assert.deepEqual(parseCanvasControlPlan('```json\n{"version":1,"actions":[],"answer":"没有需要修改的对象"}\n```').actions, []);
});

test('a mixed plan stays inert until accepted and commits as one undoable native book change', async () => {
  const kernel = await harness();
  const before = await nodes(kernel);
  const id = await offer(kernel, creations);
  assert.equal((await nodes(kernel)).length, before.length);
  const applied = await kernel.router.dispatch<{ createdIds: string[] }>('canvasControl.apply@1', { id }, 'core.test');
  assert.equal(applied.createdIds.length, 6);
  const after = await nodes(kernel);
  assert.equal(after.length, before.length + 3);
  const hero = after.find(node => node.title === '主角｜林渊')!;
  assert.equal(hero.titleColor, '#a83d44');
  const body = await kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: hero.id });
  assert.equal(body.text, '修钟学徒\n\n<b>字面文字</b>🧭');
  assert.equal(after.find(node => node.title === '人物设定')?.presentation, 'text-box');
  const graph = await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.equal(graph.connections.length, 2);
  assert.equal(graph.connections.filter(edge => edge.titleRoute).length, 1);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'), /已处理/u);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).length, before.length);
  assert.equal((await kernel.capabilities.request<GroupRecord[]>('groups.list@1')).length, 0);
  await kernel.router.dispatch('history.redo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).length, before.length + 3);
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  const reopened = await parseProject(await serializeProject(source));
  assert.equal(Object.keys(reopened.document.namespaces.connections).length, 2);
  assert.equal(JSON.stringify(reopened.document).includes('canvasControlUI'), false);
  await kernel.plugins.stop('canvas-control');
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).length, before.length);
});

test('node metadata and body edits compose with group and connection updates without dropping content', async () => {
  const kernel = await harness();
  await kernel.router.dispatch('canvasControl.apply@1', { id: await offer(kernel, creations) }, 'core.test');
  const current = await nodes(kernel), hero = current.find(node => node.title === '主角｜林渊')!, chapter = current.find(node => node.title === '正文｜第001章')!;
  const group = (await kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0];
  const edge = (await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.find(item => item.label === '引用')!;
  const memberIds = [hero.id, chapter.id];
  const groupPreview = await kernel.capabilities.request<CanvasControlGroupPlan>('canvasControl.groupsPlan@1', {
    actions: [{ type: 'update-group', id: group.id, title: '人物组新版', color: '#7354a3', members: memberIds }],
    expected: [group], nodes: await nodes(kernel),
  });
  assert.deepEqual(groupPreview.events, [
    { type: 'group.members.changed', payload: { groupId: group.id, added: [chapter.id], removed: group.memberIds.filter(id => id !== hero.id) } },
    { type: 'group.appearance.changed', payload: { ids: [group.id] } },
  ]);
  await kernel.router.dispatch('selection.set', { ids: [group.id, chapter.id], mode: 'replace' }, 'core.test');
  const id = await offer(kernel, [
    { type: 'update-node', id: hero.id, title: '主角｜林渊新版', append: '\n新动机', x: 250, y: 310, color: '#3568a8', width: 400, height: 240 },
    { type: 'update-group', id: group.id, title: '人物组新版', color: '#7354a3', members: memberIds },
    { type: 'update-connection', id: edge.id, label: '推动剧情', color: '#a83d44', line: 'solid' },
  ]);
  await kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test');
  const updated = (await nodes(kernel)).find(node => node.id === hero.id)!;
  assert.equal(updated.title, '主角｜林渊新版'); assert.equal(updated.x, 250); assert.equal(updated.width, 400);
  assert.equal((await kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: hero.id })).text, '修钟学徒\n\n<b>字面文字</b>🧭\n新动机');
  assert.equal((await kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0].title, '人物组新版');
  assert.deepEqual((await kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0].memberIds, memberIds);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).find(node => node.id === hero.id)?.title, '主角｜林渊');
  assert.equal((await kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0].title, '人物组');
});

test('out-of-scope and stale plans fail before changing any object', async () => {
  const kernel = await harness();
  await kernel.router.dispatch('node.create', { title: '修订测试', body: '保留原文' }, 'core.test');
  const target = (await nodes(kernel))[0];
  await assert.rejects(() => offer(kernel, [{ type: 'update-node', id: target.id, text: '不应写入' }]), /范围外/u);
  await kernel.router.dispatch('selection.set', { ids: [target.id], mode: 'replace' }, 'core.test');
  const id = await offer(kernel, [
    { type: 'create-node', ref: 'new-one', title: '绝不部分创建' },
    { type: 'update-node', id: target.id, text: '旧计划' },
  ]);
  await kernel.router.dispatch('node.rename', { id: target.id, title: '用户已经修改' }, 'core.test');
  await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id }, 'core.test'), /已经变化/u);
  assert.equal((await nodes(kernel)).some(node => node.title === '绝不部分创建'), false);
  assert.equal((await nodes(kernel)).find(node => node.id === target.id)?.title, '用户已经修改');
});

test('owner planning failure rolls back the whole batch and deletes clean references with undo', async () => {
  const kernel = await harness();
  const before = (await nodes(kernel)).length;
  const invalid = await offer(kernel, [
    { type: 'create-node', ref: 'bad-one', title: '不会留下', width: 20 },
    { type: 'create-node', ref: 'bad-two', title: '也不会留下' },
  ]);
  await assert.rejects(() => kernel.router.dispatch('canvasControl.apply@1', { id: invalid }, 'core.test'), /尺寸/u);
  assert.equal((await nodes(kernel)).length, before);
  await kernel.router.dispatch('canvasControl.apply@1', { id: await offer(kernel, creations) }, 'core.test');
  const hero = (await nodes(kernel)).find(node => node.title === '主角｜林渊')!;
  await kernel.router.dispatch('selection.set', { ids: [hero.id], mode: 'replace' }, 'core.test');
  await kernel.router.dispatch('canvasControl.apply@1', { id: await offer(kernel, [{ type: 'delete', ids: [hero.id] }]) }, 'core.test');
  assert.equal((await nodes(kernel)).some(node => node.id === hero.id), false);
  assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.some(edge => edge.from.nodeId === hero.id || edge.to.nodeId === hero.id), false);
  await kernel.router.dispatch('history.undo', undefined, 'core.test');
  assert.equal((await nodes(kernel)).some(node => node.id === hero.id), true);
});

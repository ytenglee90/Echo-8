import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test,{ type TestContext } from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { workspaceCatalogIntent } from '../src/plugins/ai-assistant/language/workspace-catalog-intent.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { prepareCatalogIntent } from '../src/plugins/ai-assistant/workspace-language-runtime.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createPalettePlugin } from '../src/plugins/palette/model.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { operationSearchText } from '../src/plugins/shortcut-center/operation-rows.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createWorkspaceActionsPlugin } from '../src/plugins/workspace-actions/model.ts';
import type { CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AppearanceReadContribution,AppearanceTarget,PalettePanelState } from '../src/protocols/appearance.ts';
import type { AssistantCanvasAttachment,AssistantCreated } from '../src/protocols/assistant-operations.ts';
import type { CanvasOverviewEntityV2 } from '../src/protocols/canvas.ts';
import type { WorkspaceActionIndex,WorkspacePlanReceipt,WorkspacePlanStep } from '../src/protocols/workspace-actions.ts';
import { nativeCanvasIntent } from '../src/services/native-canvas-intent.ts';

async function setup(t: TestContext) {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),
    createPalettePlugin(), createAIAssistantPlugin(), createWorkspaceActionsPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  t.after(async () => {
    for (const p of kernel.plugins.list().reverse()) if (p.status === 'active') await kernel.plugins.stop(p.id);
    kernel.workers.dispose();
  });
  const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
  const state = () => kernel.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
  const run = (id: string, steps: WorkspacePlanStep[]) => dispatch<WorkspacePlanReceipt>('workspace.plan.run@1', { version: 1, id, steps });
  const appearance = async (id: string) => (await kernel.capabilities.requestAll<AppearanceReadContribution>(
    'appearance.read@1', { mode: 'selection', selectedIds: [id], selectedItems: [{ id, kind: 'assistant' }] },
  )).flatMap(x => x.targets).find(x => x.kind === 'assistant-fill')!;
  return { kernel, dispatch, state, run, appearance };
}

test('create and attach compose through real results, replay once and retain document undo', async t => {
  const h = await setup(t);
  const steps: WorkspacePlanStep[] = [{ id: 'new', action: 'assistant.create' },
    { id: 'card', action: 'assistant.collaboration.add', arguments: { assistantId: { $step: 'new', path: ['assistantId'] } } }];
  const receipt = await h.run('create-attach', steps);
  assert.equal(receipt.status, 'completed');
  const created = receipt.steps[0]!.result as AssistantCreated, attached = receipt.steps[1]!.result as AssistantCanvasAttachment;
  assert.equal(attached.assistantId, created.assistantId);
  assert.equal(attached.sessionId, created.sessionId);
  assert.equal((await h.state()).graph.cards[0]!.id, attached.cardId);
  assert.deepEqual(await h.run('create-attach', steps), receipt);
  assert.equal((await h.kernel.router.ask<{ assistants: unknown[] }>('ai.state', undefined, 'core.test')).assistants.length, 1);
  await h.dispatch('history.undo'); assert.equal((await h.state()).graph.cards.length, 0);
  await h.dispatch('history.redo'); assert.equal((await h.state()).graph.cards[0]!.id, attached.cardId);
  const index = await h.kernel.router.ask<WorkspaceActionIndex>('workspace.actions@1', undefined, 'core.test');
  const row = index.actions.find(x => x.id === 'assistant.create')!;
  assert.equal(row.status, 'available');
  assert.equal(index.actions.filter(x => x.label === '新开独立 AI 助手').length, 1);
  await h.kernel.plugins.stop('ai-assistant');
  assert.equal((await h.kernel.router.ask<WorkspaceActionIndex>('workspace.actions@1', undefined, 'core.test')).actions.find(x => x.id === 'assistant.create')?.status, 'inactive');
});

test('the current-assistant operation uses focus, reuses an existing card and rejects missing windows', async t => {
  const h = await setup(t);
  await assert.rejects(h.dispatch('ai.collaboration.addCurrent@1'), /聚焦/u);
  const first = await h.dispatch<AssistantCreated>('ai.assistant.openNew');
  const second = await h.dispatch<AssistantCreated>('ai.assistant.openNew');
  await h.dispatch('ai.assistant.focus', { assistantId: first.assistantId });
  const one = await h.dispatch<AssistantCanvasAttachment>('ai.collaboration.addCurrent@1');
  assert.equal(one.sessionId, first.sessionId);
  assert.deepEqual(await h.dispatch('ai.collaboration.addCurrent@1'), one);
  await h.dispatch('ai.assistant.focus', { assistantId: second.assistantId });
  const two = await h.dispatch<AssistantCanvasAttachment>('ai.collaboration.addCurrent@1');
  assert.equal(two.sessionId, second.sessionId); assert.notEqual(one.cardId, two.cardId);
  assert.equal((await h.state()).graph.cards.length, 2);
  for (const command of ['ai.assistant.openNew', 'ai.collaboration.addCurrent@1']) {
    assert.equal(h.kernel.ui.listActions().filter(x => x.command === command).length, 1);
    assert.equal(h.kernel.ui.listShortcuts().filter(x => x.command === command).length, 1);
  }
});

test('assistant default color inherits without book writes, invalidates stale pickers and preserves explicit overrides', async t => {
  const h = await setup(t), assistant = await h.dispatch<AssistantCreated>('ai.assistant.openNew');
  const id = await h.dispatch<string>('ai.collaboration.add@1', { assistantId: assistant.assistantId });
  const original = structuredClone((await h.state()).graph), before = h.kernel.history.getState().undoCount;
  const old = await h.appearance(id); assert.equal(old.color, '#ffffff');
  await h.dispatch('palette.setPreferences', { assistantBackground: '#123456' });
  assert.deepEqual((await h.state()).graph, original);
  assert.equal(h.kernel.history.getState().undoCount, before);
  assert.equal((await h.appearance(id)).color, '#123456');
  const overview = (await h.kernel.capabilities.requestAll<CanvasOverviewEntityV2[]>('canvas.overview@2')).flat();
  assert.equal(overview.find(x => x.id === id)?.color, '#123456');
  const apply = (target: AppearanceTarget) => h.dispatch('palette.applyAppearance', { kind: 'assistant-fill', color: '#abcdef', entities: target.entities });
  await assert.rejects(apply(old), /已经变化/u);
  await apply(await h.appearance(id));
  await h.dispatch('palette.setPreferences', { assistantBackground: '#654321' });
  assert.equal((await h.appearance(id)).color, '#abcdef');
  await h.dispatch('history.undo'); assert.equal((await h.appearance(id)).color, '#654321');
  await h.dispatch('history.redo'); assert.equal((await h.appearance(id)).color, '#abcdef');
  await h.kernel.plugins.stop('palette'); assert.equal((await h.appearance(id)).color, '#abcdef');
  await h.kernel.plugins.start('palette');
  assert.equal((await h.kernel.capabilities.request<PalettePanelState>('palette.state@1')).preferences.assistantBackground, '#654321');
});

test('assistant operation phrases and shortcut search normalize names without executing quoted or negated requests', () => {
  for (const text of ['新开独立AI助手', '新开独立 AI 助手']) {
    assert.equal(operationSearchText(text), operationSearchText('新开独立 AI 助手'));
    assert.equal(workspaceCatalogIntent(text)?.steps[0]?.action, 'assistant.create');
  }
  assert.equal(workspaceCatalogIntent('加入协作画布')?.binding, 'assistant');
  assert.equal(workspaceCatalogIntent('把助手卡底色设置为#123456')?.steps[0]?.arguments?.assistantBackground, '#123456');
  assert.deepEqual(nativeCanvasIntent('把助手卡底色设置为蓝色'), { kind: 'preferences', property: 'assistantBackground', color: '#3568a8', label: '助手卡底色' });
  for (const text of ['不要新开独立AI助手', '如何加入协作画布？', '只解释一下新开独立AI助手']) {
    assert.equal(workspaceCatalogIntent(text), undefined, text);
  }
});

test('chat attachment binds the sending assistant even when another window currently has focus', async t => {
  const h = await setup(t);
  const sender = await h.dispatch<AssistantCreated>('ai.assistant.openNew');
  const focused = await h.dispatch<AssistantCreated>('ai.assistant.openNew');
  const context = { queries: { ask: (type: string, input: unknown) => h.kernel.router.ask(type, input, 'core.test') },
    capabilities: testCapabilities(h.kernel.capabilities) } as unknown as PluginContext;
  const bound = await prepareCatalogIntent(context, workspaceCatalogIntent('加入协作画布')!, sender.sessionId,
    sender.assistantId, [], new AbortController().signal);
  assert.equal(bound.steps?.[0]?.arguments?.assistantId, sender.assistantId);
  assert.equal((await h.run('sender-card', bound.steps!)).status, 'completed');
  const cards = (await h.state()).graph.cards;
  assert.equal(cards.length, 1); assert.equal(cards[0]!.sessionId, sender.sessionId);
  assert.notEqual(cards[0]!.sessionId, focused.sessionId);
});

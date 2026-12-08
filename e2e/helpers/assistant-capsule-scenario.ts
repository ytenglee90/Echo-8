import { expect, test, type Page } from '@playwright/test';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../../src/plugins/groups/model.ts';
import { createCanvasControlPlugin } from '../../src/plugins/canvas-control/model.ts';
import { createAIAssistantPlugin } from '../../src/plugins/ai-assistant/model.ts';
import { serializeProject } from '../../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import type { CollaborationGraph } from '../../src/protocols/ai-collaboration.ts';
import { waitForCanvasCommands } from './canvas-ready.ts';

async function fixture() {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),
    createGroupsPlugin(), createCanvasControlPlugin(), createAIAssistantPlugin()]);
  await kernel.start();
  try {
    const initial = await kernel.capabilities.request<Array<{ id: string }>>('content.summaries@1');
    await kernel.router.dispatch('selection.set', { ids: initial.map(node => node.id) }, 'core.test');
    await kernel.router.dispatch('selection.delete', undefined, 'core.test');
    const nodes: string[] = [];
    for (const x of [60, 400]) nodes.push((await kernel.router.dispatch<{ id: string }>('node.create',
      { title: `概览资料${x}`, body: '保留原有节点和群组', x, y: 60 }, 'core.test')).id);
    await kernel.router.dispatch('selection.set', { ids: nodes }, 'core.test');
    await kernel.router.dispatch('group.create', undefined, 'core.test');
    const graph = await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1', {
      version: 1, expectedRevision: 0, concurrency: 1,
      tasks: ['整理助手', '校对助手'].map((name, index) => ({ ref: `a${index}`, name,
        instruction: '按连接资料完成任务', upstreamRefs: [], inputNodeIds: [], memorySourceIds: [],
        outputTitles: ['成果'], autoPublish: true, agentOptions: { version: 1, mode: 'auto', skillIds:['builtin/task-execution'] } })),
    }, 'core.test');
    for (const [index, card] of graph.cards.entries()) await kernel.router.dispatch('ai.collaboration.move@1',
      { cardId: card.id, x: 240 + index * 430, y: 330 }, 'core.test');
    const project = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
    const stored = project.document.namespaces.aiCollaboration.graph as CollaborationGraph;
    stored.cards[0].color = '#557fa9';
    return { graph, buffer: Buffer.from(await (await serializeProject(project)).arrayBuffer()) };
  } finally {
    for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id);
  }
}

async function command(page: Page, name: string) {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await palette.getByRole('textbox', { name: '搜索命令' }).fill(name);
  await palette.getByRole('option', { name: new RegExp(`^${name}`, 'u') }).first().click();
}

export function assistantCapsuleScenario(url: string) {
  test('assistant cards and minimap capsules share shape, colors, selection, navigation and owner lifecycle', async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const { graph, buffer } = await fixture();
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({
      name: '助手胶囊.e8', mimeType: 'application/octet-stream', buffer,
    });
    await waitForCanvasCommands(page);
    const ruleNotice = page.getByRole('button', { name: '取消导入纠错规则（Esc）', exact: true });
    if (url.startsWith('file:')) { await expect(ruleNotice).toBeVisible(); await ruleNotice.click(); }
    await page.getByRole('button', { name: '打开小地图', exact: true }).click();
    const map = page.locator('.canvas-minimap');
    await expect(map.locator('[data-map-node]')).toHaveCount(2);
    await expect(map.locator('[data-map-group]')).toHaveCount(1);
    await expect(map.locator('[data-map-assistant]')).toHaveCount(2);
    const id = graph.cards[0].id;
    const capsule = map.locator(`[data-map-assistant="${id}"]`);
    const card = page.locator(`[data-card-id="${id}"]`);
    await expect(capsule).toHaveAttribute('fill', '#557fa9');
    await expect(capsule).toHaveAttribute('aria-label', '聚焦助手：整理助手');
    expect(await capsule.evaluate(element => {
      const rect = element as SVGRectElement;
      return rect.rx.baseVal.value * 2 === rect.height.baseVal.value && rect.ry.baseVal.value === rect.rx.baseVal.value;
    })).toBe(true);
    await capsule.click();
    await expect(card).toHaveClass(/selected/u);
    const assertShape = async () => {
      const shape = await card.evaluate(element => {
        const css = getComputedStyle(element), ring = getComputedStyle(element, '::after');
        return { height: parseFloat(css.height), width: parseFloat(css.width), radius: parseFloat(css.borderTopLeftRadius),
          ringRadius: parseFloat(ring.borderTopLeftRadius), ringInset: parseFloat(ring.top) };
      });
      // Render edges snap to device pixels; at 40% that permits 2.5 world units.
      expect(Math.abs(shape.width - 300)).toBeLessThanOrEqual(2.5);
      expect(Math.abs(shape.height - 96)).toBeLessThanOrEqual(2.5);
      expect(shape.radius).toBeCloseTo(shape.height / 2, 1);
      expect(shape.ringRadius).toBeCloseTo(shape.radius - shape.ringInset, 1);
    };
    await assertShape();
    await expect.poll(async () => {
      const box = await card.boundingBox(), host = await page.locator('.canvas-host').boundingBox();
      return Math.abs(box!.x + box!.width / 2 - host!.x - host!.width / 2);
    }).toBeLessThan(2);
    const before = await capsule.getAttribute('x');
    const box = await card.boundingBox();
    await page.mouse.move(box!.x + 65, box!.y + 23); await page.mouse.down();
    await page.mouse.move(box!.x + 155, box!.y + 48, { steps: 10 }); await page.mouse.up();
    await expect.poll(() => capsule.getAttribute('x')).not.toBe(before);
    await page.keyboard.press('Control+z'); await expect(capsule).toHaveAttribute('x', before!);
    const zoom = page.locator('.canvas-zoom-status input');
    await zoom.fill('40'); await zoom.press('Enter');
    await expect(card).toHaveClass(/is-compact/u);
    await assertShape();
    await page.screenshot({ path: info.outputPath('assistant-capsules-40.png') });
    await zoom.fill('100'); await zoom.press('Enter');
    await expect(card).not.toHaveClass(/is-compact/u);
    await capsule.focus(); await capsule.press('Enter');
    await expect(card).toHaveClass(/selected/u);
    await page.screenshot({ path: info.outputPath('assistant-capsules-100.png') });
    await card.focus(); await page.keyboard.press('Delete');
    await expect(capsule).toHaveCount(0);
    await page.keyboard.press('Control+z'); await expect(capsule).toHaveCount(1);
    await command(page, '设置中心');
    await page.getByRole('navigation', { name: '设置分类' }).getByRole('button', { name: '插件', exact: true }).click();
    const owner = page.locator('.plugin-row').filter({ has: page.getByRole('switch', { name: '停用AI 助手', exact: true }) });
    await owner.getByRole('switch').click();
    await expect(map.locator('[data-map-assistant]')).toHaveCount(0);
    await expect(map.locator('[data-map-group]')).toHaveCount(1);
    await page.getByRole('switch', { name: '启用AI 助手', exact: true }).click();
    await expect(map.locator('[data-map-assistant]')).toHaveCount(2);
    expect(errors).toEqual([]);
  });
}

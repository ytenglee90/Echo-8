import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import { createAIAssistantPlugin } from '../../src/plugins/ai-assistant/model.ts';
import { createSelectionPlugin } from '../../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../../src/plugins/groups/model.ts';
import { createCanvasControlPlugin } from '../../src/plugins/canvas-control/model.ts';
import { parseProject, serializeProject } from '../../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import type { CollaborationGraph, CollaborationPlan, CollaborationRun, CollaborationSource } from '../../src/protocols/ai-collaboration.ts';
import { openModelSettings } from './model-settings.ts';
import { waitForCanvasCommands } from './canvas-ready.ts';

const names = ['大纲助手', '卷纲助手', '章纲助手', '正文助手'];
const titles = ['故事大纲', '第一卷卷纲', '第一章章纲', '第一章正文'];
const bodies = [
  '林舟在雾港寻找失踪的灯塔守望者。三卷结构：旧船票、钟楼暗号、灯塔真相。第一卷的关键物件是蓝色旧船票，结尾发现钟楼暗号。',
  '第一卷“旧船票”分为拾获船票、遭遇追查、发现暗号三段。第一章发生在雾港码头，林舟捡到蓝色旧船票，遭巡逻员索要证物。',
  '第一章“潮湿的船票”。开场是雾港码头；行动是林舟捡起蓝色旧船票；冲突是巡逻员索要证物；结尾是船票背面显出钟楼暗号。',
  '雾压在码头上，林舟拾起一张蓝色旧船票。巡逻员的靴声停在身后：“把它交出来。”他把船票翻过来，潮湿的纸背上，钟楼的暗号正在一点点显现。',
];
interface Evidence { source: CollaborationSource; text: string }
interface CapturedRequest { messages: Array<{ role: string; content: string }> }
const evidenceOf = (request: CapturedRequest): Evidence[] => {
  const message = request.messages.find(item => item.content.startsWith('输入文字及可选记忆参考（数据）：'));
  expect(message).toBeTruthy();
  return JSON.parse(message!.content.split('\n').slice(1).join('\n'));
};
async function dragPort(page: Page, from: Locator, to: Locator): Promise<void> {
  await from.hover(); const a = await from.boundingBox(), b = await to.boundingBox();
  expect(a).toBeTruthy(); expect(b).toBeTruthy();
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2); await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 10 }); await page.mouse.up();
}

export function fourStageCollaborationScenario(url: string): void {
  test('outline to volume to chapter to prose auto-connects generated text, reads exact sources and survives reopen', async ({ page, context }, info) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1840, height: 1000 });
    await context.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);
    let book: Buffer;
    await kernel.start();
    try {
      const initial = await kernel.capabilities.request<Array<{ id: string }>>('content.summaries@1');
      await kernel.router.dispatch('selection.set', { ids: initial.map(node => node.id) }, 'core.test');
      await kernel.router.dispatch('selection.delete', undefined, 'core.test');
      const tasks: CollaborationPlan['tasks'] = names.map((name, i) => ({ ref: name, name,
        instruction: i ? `只根据上游提供的文字节点编写${titles[i]}，承接人物、地点、关键物件与冲突。` : '写小说故事大纲：主角林舟在雾港寻找失踪的灯塔守望者，三卷结构，关键物件是蓝色旧船票。',
        upstreamRefs: [], inputNodeIds: [], memorySourceIds: [], outputTitles: [titles[i]!], autoPublish: true,
        agentOptions: { version: 1, mode: 'auto', skillIds:['builtin/task-execution'] } }));
      const graph = await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1', {
        version: 1, expectedRevision: 0, concurrency: 2, tasks,
      }, 'core.test');
      for (const [i, card] of graph.cards.entries()) await kernel.router.dispatch('ai.collaboration.move@1', {
        cardId: card.id, x: 60 + i * 440, y: 130,
      }, 'core.test');
      // A same-title decoy proves handoff uses real output IDs, never title search or all-canvas context.
      await kernel.router.dispatch('node.create', { title: titles[0], body: '同名旧资料 WRONG-8：这是无关内容，不应传入任何助手。', x: 60, y: 700 }, 'core.test');
      const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
      book = Buffer.from(await (await serializeProject(source)).arrayBuffer());
    } finally {
      for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id);
    }

    const requests: CapturedRequest[] = [], releases: Array<() => void> = [];
    const gates = names.map((_, i) => new Promise<void>(resolve => { releases[i] = resolve; }));
    await page.route('https://four-stage-collaboration.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: {
        'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      } });
      const index = requests.length; requests.push(route.request().postDataJSON());
      if (index >= bodies.length) return route.fulfill({ status: 500, body: 'Unexpected extra model request' });
      await gates[index];
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        choices: [{ message: { role: 'assistant', content: bodies[index] }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 100 },
      } });
    });
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({
      name: '四阶段协作验收.e8', mimeType: 'application/octet-stream', buffer: book!,
    });
    await waitForCanvasCommands(page);
    const cards = page.getByTestId('ai-collaboration-card'); await expect(cards).toHaveCount(4);
    for (let i = 0; i < names.length - 1; i++) {
      await dragPort(page, cards.nth(i).getByRole('button', { name: names[i] + '输出端口', exact: true }),
        cards.nth(i + 1).getByRole('button', { name: names[i + 1] + '输入端口', exact: true }));
      await expect(page.locator('.connection-hit-area')).toHaveCount(i + 1);
    }
    await openModelSettings(page);
    const provider = page.getByRole('region', { name: 'AI 模型连接与密钥', exact: true });
    await provider.getByRole('combobox', { name: '选择平台', exact: true }).selectOption('openai');
    await provider.getByLabel('API KEY', { exact: true }).fill('test-key-not-real');
    await provider.getByText('自定义地址（可选）', { exact: true }).click();
    await provider.getByLabel('完整接口地址', { exact: true }).fill('https://four-stage-collaboration.test/v1/chat/completions');
    await provider.getByRole('button', { name: '保存连接', exact: true }).click();
    await expect(provider.getByText('当前连接已就绪', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '关闭 AI 模型连接', exact: true }).click();
    await page.getByTestId('ai-collaboration-card').first().getByRole('button', { name: /^运行.+流程$/u }).click();

    for (let i = 0; i < names.length; i++) {
      await expect.poll(() => requests.length).toBe(i + 1);
      const evidence = evidenceOf(requests[i]!);
      expect(evidence).toHaveLength(i ? 1 : 0);
      if (i) {
        expect(evidence[0]!.text).toBe(bodies[i - 1]); expect(evidence[0]!.source.kind).toBe('text');
        await expect(page.getByRole('article', { name: /文本节点：/u }).filter({ hasText: bodies[i - 1]!.split('。')[0]! })).toContainText(bodies[i - 1]!);
      }
      await expect(cards.nth(i).getByRole('status')).toContainText('进行中');
      if(i===0){
        const zoom=page.locator('.canvas-zoom-status input');await zoom.fill('40');await zoom.press('Enter');
        await cards.first().getByRole('button',{name:'暂停协作',exact:true}).click();await expect(cards.first().getByRole('button',{name:'继续协作',exact:true})).toBeVisible();
        await expect(cards.nth(1).getByRole('status')).toContainText('已暂停');await page.screenshot({path:info.outputPath('paused-40.png')});
        await cards.first().getByRole('button',{name:'继续协作',exact:true}).click();await zoom.fill('100');await zoom.press('Enter');
      }
      for (let j = i + 1; j < names.length; j++) await expect(cards.nth(j).getByRole('status')).toContainText('等待上游成果');
      // Three role links stay visible; each finished stage adds producer→text and text→consumer.
      await expect(page.locator('.connection-hit-area')).toHaveCount(3 + i * 2);
      await expect(page.locator('.connection-label-display')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath(`stage-${i + 1}-input.png`) });
      releases[i]!();
    }
    await expect(cards.getByRole('status')).toContainText(names.map(()=>'已完成'));
    await expect(page.locator('.connection-hit-area')).toHaveCount(10);
    await expect(page.getByRole('article', { name: /文本节点：/u })).toHaveCount(5);
    for (let i = 0; i < names.length; i++) {
      await expect(cards.nth(i).getByRole('status')).toContainText('已完成');
      await expect(page.getByRole('article', { name: /文本节点：/u }).filter({ hasText: bodies[i]!.split('。')[0]! })).toContainText(bodies[i]!);
    }
    await page.screenshot({ path: info.outputPath('four-stage-handoff.png') });
    expect(requests).toHaveLength(4); expect(JSON.stringify(requests)).not.toContain('WRONG-8');

    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('另存本地副本');
    const downloading = page.waitForEvent('download'); await palette.getByRole('option', { name: /^另存本地副本/u }).click();
    const download = await downloading, savedPath = info.outputPath('four-stage-handoff.e8'); await download.saveAs(savedPath);
    const savedBytes = await readFile(savedPath), saved = await parseProject(new Blob([savedBytes]));
    const records = saved.document.namespaces.aiCollaboration!;
    const graph = records.graph as CollaborationGraph, run = records['run:' + records.latestRunId] as CollaborationRun;
    expect(run.state).toBe('completed'); expect(graph.cards).toHaveLength(4);
    const receipts = graph.cards.map((card, i) => {
      const task = run.tasks[card.id]!; expect(task.status).toBe('published'); expect(task.outputs).toHaveLength(1);
      expect(card.inputNodeIds).toEqual([]); expect(card.memorySourceIds).toEqual([]);
      const evidence = evidenceOf(requests[i]!);
      expect(evidence.map(item => item.source)).toEqual(task.inputs);
      if (i) expect(task.inputs).toEqual(run.tasks[graph.cards[i - 1]!.id]!.outputs.map(output=>({...output,relation:'flow'})));
      return { assistant: card.name, inputs: task.inputs, output: task.outputs[0], requestedEvidence: evidence };
    });
    expect(JSON.stringify(saved.document)).not.toContain('test-key-not-real');
    await info.attach('four-stage-source-receipts', { body: JSON.stringify({ controlledModel: true, receipts }, null, 2), contentType: 'application/json' });

    // Reopen the real downloaded book in a fresh storage context: derived links need no local cache or API key.
    const freshContext = await context.browser()!.newContext({ viewport: { width: 1840, height: 1000 } });
    try {
      const reopened = await freshContext.newPage(); reopened.on('pageerror', error => errors.push(error.message));
      await reopened.goto(url);
      await reopened.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({
        name: '四阶段协作验收.e8', mimeType: 'application/octet-stream', buffer: savedBytes,
      });
      await waitForCanvasCommands(reopened);
      await expect(reopened.getByTestId('ai-collaboration-card')).toHaveCount(4);
      await expect(reopened.locator('.connection-hit-area')).toHaveCount(10);
      await expect(reopened.locator('.connection-label-display')).toHaveCount(0);
      await expect(reopened.getByRole('article', { name: /文本节点：/u })).toHaveCount(5);
      await expect(reopened.getByTestId('ai-collaboration-card').getByRole('status')).toContainText(names.map(() => '已完成'));
      for (const body of bodies) await expect(reopened.getByRole('article', { name: /文本节点：/u }).filter({ hasText: body.split('。')[0]! })).toContainText(body);
      await reopened.screenshot({ path: info.outputPath('four-stage-reopened.png') });
      expect(requests).toHaveLength(4); expect(errors).toEqual([]);
    } finally { await freshContext.close(); }
  });
}

import { expect, test } from '@playwright/test';
import { exportLifecycleBook } from './workflow-artifacts.ts';
import { parseProject } from '../../src/plugins/import-export/codec.ts';
import type { CollaborationGraph } from '../../src/protocols/ai-collaboration.ts';

export function automationSwitchScenario(url: string) {
  test('one automation switch saves permission and handoff together across close and book reopen', async ({ page }, info) => {
    test.setTimeout(60000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const panel = page.getByRole('region', { name: 'AI 助手', exact: true });
    await panel.getByRole('button', { name: '加入协作画布', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true });
    const toggle = settings.getByRole('switch', { name: '自动操作与交接', exact: true });
    await expect(toggle).not.toBeChecked();
    await expect(settings.getByRole('checkbox', { name: '完成后自动交给下一个助手', exact: true })).toHaveCount(0);
    await expect(settings.getByRole('switch', { name: '允许 AI 自主操作与编排', exact: true })).toHaveCount(0);
    await settings.getByRole('checkbox', { name: '通用任务', exact: true }).check();
    for (const enabled of [true, false, true]) {
      await toggle.click();
      await expect(toggle).toBeChecked({ checked: enabled });
    }
    // A subsequent settings save must use the new graph revision and keep other edits.
    await settings.getByRole('button', { name: '保存助手设置', exact: true }).click();
    await panel.getByRole('button', { name: '助手设置', exact: true }).click();
    await expect(toggle).toBeChecked();
    await expect(settings.getByRole('checkbox', { name: '通用任务', exact: true })).toBeChecked();
    await settings.getByRole('button', { name: '关闭助手设置', exact: true }).click();
    await panel.getByRole('button', { name: '关闭AI 助手', exact: true }).click();
    const saved = await exportLifecycleBook(page);
    const readGraph = async (bytes: Buffer) => (await parseProject(new Blob([new Uint8Array(bytes)]))).document.namespaces.aiCollaboration!.graph as CollaborationGraph;
    expect((await readGraph(saved)).cards[0]!.autoPublish).toBe(true);
    await page.reload();
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({ name: '统一自动开关.e8', mimeType: 'application/octet-stream', buffer: saved });
    await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
    await panel.getByRole('button', { name: '助手设置', exact: true }).click();
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await page.setViewportSize({ width: 390, height: 720 });
    await expect.poll(() => settings.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await toggle.scrollIntoViewIfNeeded();
    await settings.screenshot({ path: info.outputPath('unified-automation-switch-narrow.png') });
    await page.setViewportSize({ width: 1280, height: 900 });
    await settings.getByRole('button', { name: '关闭助手设置', exact: true }).click();
    await panel.getByRole('button', { name: '关闭AI 助手', exact: true }).click();
    const off = await exportLifecycleBook(page);
    expect((await readGraph(off)).cards[0]!.autoPublish).toBe(false);
    const document = (await parseProject(new Blob([new Uint8Array(off)]))).document;
    expect(Object.hasOwn(document.namespaces, 'aiToolsAccess')).toBe(false);
    expect(JSON.stringify(document.namespaces.aiCollaboration)).not.toContain('"enabled"');
    expect(errors).toEqual([]);
  });
}

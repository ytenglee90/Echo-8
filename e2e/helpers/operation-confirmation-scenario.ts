import { expect, test } from '@playwright/test';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import { serializeProject } from '../../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';

export function operationConfirmationScenario(url: string): void {
  test('compound editor confirmations resume the original plan one at a time and a cancelled file chooser stays cancelled', async ({ page }) => {
    await page.setViewportSize({ width: 2400, height: 1200 });
    const external: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const origin = new URL(url, test.info().project.use.baseURL).origin;
    await page.route('**/*', route => {
      const request = new URL(route.request().url());
      if (request.pathname === '/api/cloud/status') return route.fulfill({ json: { configured: false, authenticated: false, accounts: [], installations: [] } });
      if (['http:', 'https:'].includes(request.protocol) && (request.origin !== origin || request.pathname.startsWith('/api/'))) {
        external.push(request.origin + request.pathname); return route.abort();
      }
      return route.continue();
    });
    const fixture = new ApplicationKernel([createTextNodePlugin()], { persistenceLaunchPolicy: 'memory-only' });
    await fixture.start();
    const titles = ['确认甲', '确认乙', '确认丙', '确认丁', '确认戊'];
    for (const [index, title] of titles.entries()) await fixture.router.dispatch('node.create', { title, body: title + '的原始正文', x: index * 260, y: 100 }, 'core.test');
    const book = await serializeProject(await fixture.router.ask<ProjectSource>('system.project.source', undefined, 'core.test'));
    await fixture.plugins.stop('text-node'); fixture.workers.dispose();
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '确认链路.e8', mimeType: 'application/octet-stream', buffer: Buffer.from(await book.arrayBuffer()) });
    await expect(library).toHaveCount(0);
    for (const title of titles.slice(0, 3)) await page.getByRole('article', { name: '文本节点：' + title, exact: true }).getByRole('paragraph').dispatchEvent('dblclick', { shiftKey: true });
    await expect(page.locator('.editor-writing-area')).toHaveCount(3);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const composer = ai.locator('.ai-composer textarea');
    await composer.fill('打开「确认丁」和「确认戊」的正文'); await composer.press('Enter');
    const dialog = page.getByRole('dialog', { name: '已达三个编辑区上限' });
    await expect(dialog).toContainText('确认丁');
    await dialog.getByRole('button').filter({ hasText: '确认甲' }).click();
    await expect(page.locator('.editor-writing-area').filter({ hasText: '确认丁的原始正文' })).toHaveCount(1);
    const retry = ai.getByRole('button', { name: '重试上一次发送', exact: true });
    await expect(retry).toBeVisible(); await retry.click();
    await expect(dialog).toContainText('确认戊');
    await dialog.getByRole('button').filter({ hasText: '确认乙' }).click();
    await expect(retry).toBeVisible(); await retry.click();
    await expect(ai.getByRole('status')).toContainText(/完成/u);
    await expect(page.locator('.editor-writing-area')).toHaveCount(3);
    for (const title of ['确认丙', '确认丁', '确认戊']) await expect(page.locator('.editor-writing-area').filter({ hasText: title + '的原始正文' })).toHaveCount(1);
    await expect(dialog).toHaveCount(0);
    await composer.fill('打开项目文件选择器'); await composer.press('Enter');
    await expect(page.getByRole('button', { name: '取消打开书籍', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '取消打开书籍', exact: true }).click();
    await expect(retry).toBeVisible(); await retry.click();
    await expect(ai).toContainText('本次书籍选择已取消');
    await expect(page.getByRole('button', { name: '取消打开书籍', exact: true })).toHaveCount(0);
    expect(external).toEqual([]); expect(errors).toEqual([]);
  });
}

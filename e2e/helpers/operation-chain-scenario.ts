import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import type { TextFormattingSnapshot } from '../../src/protocols/formatting.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import { parseProject, serializeProject } from '../../src/plugins/import-export/codec.ts';

export function operationChainScenario(url: string): void {
  test('local operation routing clears actual formatting, undoes once and configures retrieval without a model request', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    const external: string[] = [];
    const origin = new URL(url, test.info().project.use.baseURL).origin;
    await page.route('**/*', route => {
      const requested = new URL(route.request().url());
      if (requested.pathname === '/api/cloud/status') return route.fulfill({ json: {
        configured: false, authenticated: false, accounts: [], installations: [],
      } });
      if (['http:', 'https:'].includes(requested.protocol) &&
        (requested.origin !== origin || requested.pathname.startsWith('/api/'))) {
        external.push(requested.origin + requested.pathname);
        return route.abort();
      }
      return route.continue();
    });
    const fixture = new ApplicationKernel([createTextNodePlugin()], { persistenceLaunchPolicy: 'memory-only' });
    await fixture.start();
    const node = await fixture.router.dispatch<{ id: string }>('node.create', { title: '审校稿', body: '这里是需要保留的原句。' }, 'core.test');
    const format = await fixture.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: node.id });
    await fixture.router.dispatch('content.setDocumentFormat', { nodeId: node.id, expectedRevision: format.revision,
      patch: { fontSize: 36, fontWeight: 900 } }, 'core.test');
    const source = await fixture.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
    const book = await serializeProject(source);
    await fixture.plugins.stop('text-node');
    fixture.workers.dispose();
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '动作链路.e8', mimeType: 'application/octet-stream',
      buffer: Buffer.from(await book.arrayBuffer()) });
    await expect(library).toHaveCount(0);
    await page.getByRole('article', { name: '文本节点：审校稿', exact: true }).getByRole('paragraph').dispatchEvent('dblclick');
    const editor = page.locator('.editor-writing-area').first();
    await expect(editor).toContainText('这里是需要保留的原句。');
    await expect(page.getByLabel('字号', { exact: true })).toHaveCount(0);
    const exportedFontSize = async () => {
      const download = page.waitForEvent('download');
      await page.keyboard.press('Control+s');
      const path = await (await download).path();
      const project = await parseProject(new Blob([new Uint8Array(await readFile(path!))]));
      return (project.document.namespaces.textFormat[node.id] as { format: { fontSize: number } }).format.fontSize;
    };
    expect(await exportedFontSize()).toBe(36);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const composer = ai.locator('.ai-composer textarea');
    await composer.fill('清除「审校稿」的全部正文格式');
    await composer.press('Enter');
    await expect(ai.getByRole('status')).toContainText(/完成/u);
    expect(await exportedFontSize()).toBe(15);
    await expect(editor).toContainText('这里是需要保留的原句。');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    expect(await exportedFontSize()).toBe(36);
    await composer.fill('把检索方式改为仅关键词');
    await composer.press('Enter');
    await expect(ai.getByRole('status')).toContainText(/完成/u);
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('打开检索设置');
    await palette.getByRole('option', { name: /^打开检索设置/u }).click();
    await expect(page.getByRole('combobox', { name: '检索方式', exact: true })).toHaveValue('keyword');
    expect(external).toEqual([]);
  });
}

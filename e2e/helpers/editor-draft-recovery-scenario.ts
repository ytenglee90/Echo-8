import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { parseProject } from '../../src/plugins/import-export/codec.ts';

async function saveText(page: Page, info: TestInfo, name: string) {
  const downloaded = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const target = info.outputPath(name + '.e8');
  await (await downloaded).saveAs(target);
  const project = await parseProject(new Blob([await readFile(target)]));
  const namespaces = project.document.namespaces;
  const node = Object.values(namespaces.textNode).find(value =>
    (value as { placement?: string }).placement !== 'system') as { contentId: string };
  const content = namespaces.textContent[node.contentId] as { chunkIds: string[] };
  return content.chunkIds.map(id => (namespaces.textContentChunk[id] as { text: string }).text).join('');
}

export function editorDraftRecoveryScenarios(url: string) {
  async function open(page: Page, info: TestInfo) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true });
      const clone = window.structuredClone.bind(window);
      window.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
        if (Reflect.get(window, '__failEditorDraft') && value && typeof value === 'object' &&
          'text' in value && typeof value.text === 'string' && value.text.includes('保留的输入')) {
          Reflect.set(window, '__failEditorDraft', false);
          throw new DOMException('模拟正文提交失败', 'QuotaExceededError');
        }
        return clone(value, options);
      }) as typeof window.structuredClone;
    });
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    await page.locator('.text-node-card').getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
    await page.locator('.editor-writing-area').fill('已保存原文');
    expect(await saveText(page, info, 'initial')).toBe('已保存原文');
    await page.evaluate(() => Reflect.set(window, '__failEditorDraft', true));
    await page.locator('.editor-writing-area').fill('已保存原文，保留的输入');
    await expect(page.getByRole('group', { name: '恢复未保存输入' })).toBeVisible();
    await expect(page.locator('.editor-error')).toContainText('输入已保留');
    expect(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(false);
  }

  test('failed edits remain visible, accept further input, retry once and enter ordinary undo history', async ({ page }, info) => {
    await open(page, info);
    const editor = page.locator('.editor-writing-area');
    await editor.press('End');
    await page.keyboard.insertText('，继续输入');
    await expect(editor).toHaveText('已保存原文，保留的输入，继续输入');
    expect(await saveText(page, info, 'while-failed')).toBe('已保存原文');
    await page.getByRole('button', { name: '关闭编辑器', exact: true }).click();
    await expect(page.getByRole('button', { name: '确认放弃输入', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '保留输入', exact: true }).click();
    await page.getByRole('button', { name: '重试保存输入', exact: true }).click();
    await expect(page.getByRole('group', { name: '恢复未保存输入' })).toHaveCount(0);
    expect(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true);
    expect(await saveText(page, info, 'recovered')).toBe('已保存原文，保留的输入，继续输入');
    await editor.focus();
    await page.keyboard.press('Control+z');
    await expect(editor).toHaveText('已保存原文');
    await page.keyboard.press('Control+y');
    await expect(editor).toHaveText('已保存原文，保留的输入，继续输入');
  });

  test('draft retry pauses on a changed authority and discarding requires a separate confirmation', async ({ page }, info) => {
    await open(page, info);
    await page.locator('.editor-writing-area').focus();
    await page.keyboard.press('Control+z');
    await page.getByRole('button', { name: '重试保存输入', exact: true }).click();
    await expect(page.locator('.editor-error')).toContainText('正文已发生其他修改');
    await expect(page.locator('.editor-writing-area')).toHaveText('已保存原文，保留的输入');
    await page.getByRole('button', { name: '放弃未保存输入', exact: true }).click();
    await page.getByRole('button', { name: '保留输入', exact: true }).click();
    await expect(page.locator('.editor-writing-area')).toHaveText('已保存原文，保留的输入');
    await page.getByRole('button', { name: '放弃未保存输入', exact: true }).click();
    await page.getByRole('button', { name: '确认放弃输入', exact: true }).click();
    await expect(page.getByRole('group', { name: '恢复未保存输入' })).toHaveCount(0);
    await expect(page.locator('.editor-writing-area')).toHaveText('');
  });
}

import { expect, test } from '@playwright/test';

export function emptyCanvasScenarios(url: string): void {
  test('fresh startup and reload keep an empty canvas through undo and redo', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await expect(page.locator('.text-node-card')).toHaveCount(0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(page.locator('.text-node-card')).toHaveCount(0);
    await page.reload();
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await expect(page.locator('.text-node-card')).toHaveCount(0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(page.locator('.text-node-card')).toHaveCount(0);
  });

  test('an empty canvas creates, edits, deletes, undoes and reopens only user content', async ({ page }, info) => {
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', {
      value: undefined, configurable: true,
    }));
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    const card = page.locator('.text-node-card');
    await expect(card).toHaveCount(1);
    await card.getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
    const editor = page.locator('.editor-writing-area').first();
    await editor.focus();
    await page.keyboard.insertText('空白画布中的用户正文🧭');
    await page.getByRole('button', { name: '关闭编辑器', exact: true }).click();
    await card.locator('header').click();
    await page.keyboard.press('Delete');
    await expect(card).toHaveCount(0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('空白画布中的用户正文🧭');
    const download = page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    const file = await download;
    const path = info.outputPath('empty-canvas-user-content.e8');
    await file.saveAs(path);
    await page.reload();
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles(path);
    await expect(library).toHaveCount(0);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('空白画布中的用户正文🧭');
  });
}

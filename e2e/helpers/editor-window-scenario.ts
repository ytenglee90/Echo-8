import { expect, test, type Page } from '@playwright/test';
import { selectMarkdownRange } from './markdown-editor-scenario.ts';

export function editorWindowScenarios(url: string) {
  async function open(page: Page) {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    await page.locator('.text-node-card').getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
    await page.locator('.editor-writing-area').fill('浮窗正文👩‍🚀');
  }
  async function float(page: Page) {
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: '打开浮窗', exact: true }).click();
    const window = await popup;
    await expect(window.locator('.editor-writing-area')).toBeVisible();
    return window;
  }

  test('ordinary floating editor contains only the writing area and shares edits, formatting and undo', async ({ page }, info) => {
    const errors: string[] = [];
    page.context().on('page', window => window.on('pageerror', error => errors.push(error.message)));
    await open(page);
    const paper = await page.locator('.editor-pane').evaluate(element => getComputedStyle(element).backgroundColor);
    await selectMarkdownRange(page.locator('.editor-writing-area'), 0, 2);
    await page.getByRole('button', { name: 'Markdown 加粗', exact: true }).click();
    await expect(page.getByRole('button', { name: '置顶浮窗', exact: true })).toHaveCount(0);
    const popup = await float(page);
    const editor = popup.locator('.editor-writing-area');
    await expect(page.locator('.editor-writing-area')).toHaveCount(0);
    await expect(editor).toHaveText('**浮窗**正文👩‍🚀');
    await expect(popup.locator('.editor-pane')).toHaveCSS('background-color', paper);
    await expect.poll(() => popup.evaluate(() => getSelection()?.toString())).toBe('浮窗');
    await expect(popup.locator('.editor-title-block, .editor-markdown-controls, .editor-metrics')).toHaveCount(0);
    await expect(popup.getByRole('button')).toHaveCount(0);
    await editor.focus();
    await popup.keyboard.press('Control+z');
    await expect(editor).toHaveText('浮窗正文👩‍🚀');
    await popup.keyboard.press('Control+y');
    await expect(editor).toHaveText('**浮窗**正文👩‍🚀');
    await popup.screenshot({ path: info.outputPath('floating-editor.png') });
    await popup.close({ runBeforeUnload: true });
    await expect(page.locator('.editor-writing-area')).toHaveText('**浮窗**正文👩‍🚀');
    await expect.poll(() => popup.isClosed()).toBe(true);
    expect(errors).toEqual([]);
  });

  test('closing floating window returns its live editor and blocked popups preserve the dock', async ({ page }) => {
    await open(page);
    const popup = await float(page);
    await popup.locator('.editor-writing-area').fill('浮窗修改已保留');
    await popup.close();
    await expect(page.locator('.editor-writing-area')).toHaveText('浮窗修改已保留');
    await page.evaluate(() => { window.open = () => null; });
    await page.getByRole('button', { name: '打开浮窗', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('浮窗被浏览器拦截');
    await expect(page.locator('.editor-writing-area')).toHaveText('浮窗修改已保留');
  });

  test('closing the minimal floating editor restores the dock and preserves content', async ({ page }) => {
    await open(page);
    const popup = await float(page);
    await popup.locator('.editor-writing-area').fill('关闭编辑器前已保存');
    await popup.close({ runBeforeUnload: true });
    await expect.poll(() => popup.isClosed()).toBe(true);
    await expect(page.locator('.editor-pane')).toHaveCount(1);
    await expect(page.locator('.editor-writing-area')).toHaveText('关闭编辑器前已保存');
    const second = await float(page);
    await page.reload();
    await expect.poll(() => second.isClosed()).toBe(true);
  });

  test('split-pane resizing remains available with one editor detached', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    await page.locator('.text-node-card').last().getByRole('paragraph').dispatchEvent('dblclick', { shiftKey: true });
    await expect(page.locator('.editor-pane')).toHaveCount(2);
    const pending = page.waitForEvent('popup');
    await page.getByRole('button', { name: '打开浮窗', exact: true }).first().click();
    const popup = await pending;
    await expect(popup.locator('.editor-writing-area')).toBeVisible();
    const pane = page.locator('.editor-pane');
    const before = await pane.evaluate(element => element.getBoundingClientRect().width);
    const divider = await page.locator('.editor-pane-resize-handle').boundingBox();
    expect(divider).not.toBeNull();
    await page.mouse.move(divider!.x + divider!.width / 2, divider!.y + 80);
    await page.mouse.down();
    await page.mouse.move(divider!.x + 55, divider!.y + 80, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => pane.evaluate(element => element.getBoundingClientRect().width)).not.toBe(before);
    await popup.close({ runBeforeUnload: true });
    await expect(page.locator('.editor-pane')).toHaveCount(2);
  });

  test('narrow floating editors wrap all text without adding application controls', async ({ page }, info) => {
    await open(page);
    const popup = await float(page);
    const writing = popup.locator('.editor-writing-area');
    const text = '手动阀是打发斯蒂芬'.repeat(80);
    await writing.fill(text);
    for (const width of [320, 480, 260, 800, 320]) {
      await popup.setViewportSize({ width, height: 720 });
      await expect.poll(() => writing.evaluate(element => ({
        width: Math.ceil(element.getBoundingClientRect().right), viewport: innerWidth,
        horizontalOverflow: element.scrollWidth > element.clientWidth + 1,
      }))).toEqual({ width, viewport: width, horizontalOverflow: false });
      await expect(popup.getByRole('button')).toHaveCount(0);
      await expect(writing).toHaveText(text);
      await expect(popup.locator('.editor-title-block, .editor-markdown-controls, .editor-metrics')).toHaveCount(0);
    }
    await popup.screenshot({ path: info.outputPath('minimal-floating-320.png') });
    await popup.close({ runBeforeUnload: true });
    await expect(page.locator('.editor-writing-area')).toHaveText(text);
  });

  test('native typing, IME replacement and deletion remain visible after window moves', async ({ page }) => {
    await open(page);
    const popup = await float(page);
    await popup.setViewportSize({ width: 320, height: 720 });
    const writing = popup.locator('.editor-writing-area');
    const original = '原文不能消失。'.repeat(25);
    await writing.fill(original);
    await writing.press('Control+End');
    await writing.pressSequentially('abcdef', { delay: 40 });
    await expect(writing).toHaveText(original + 'abcdef');
    const cdp = await page.context().newCDPSession(popup);
    await cdp.send('Input.imeSetComposition', { text: '继续', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '继续' });
    await expect(writing).toHaveText(original + 'abcdef继续');
    await writing.press('Enter');
    await popup.keyboard.insertText('第二行内容');
    await writing.press('Backspace');
    await expect(writing).toHaveText(original + 'abcdef继续第二行内');
    await writing.press('Control+Home');
    await writing.press('Delete');
    await expect(writing).toHaveText(original.slice(1) + 'abcdef继续第二行内');
    await popup.close({ runBeforeUnload: true });
    await expect(page.locator('.editor-writing-area')).toHaveText(original.slice(1) + 'abcdef继续第二行内');
  });

  test('visible desktop Chromium keeps only editable text and restores it after native close', async ({ playwright, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'Native Chromium window regression');
    const browser = await playwright.chromium.launch({ headless: false });
    try {
      const context = await browser.newContext({ viewport: null, deviceScaleFactor: undefined });
      const page = await context.newPage();
      await page.goto(url === '/' ? String(info.project.use.baseURL) : url);
      await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
      await page.getByRole('button', { name: '新建文本', exact: true }).click();
      await page.locator('.text-node-card').getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
      const popup = await float(page);
      const cdp = await context.newCDPSession(popup);
      const window = await cdp.send('Browser.getWindowForTarget');
      await cdp.send('Browser.setWindowBounds', { windowId: window.windowId, bounds: { width: 340, height: 820 } });
      const text = '桌面中文输入不消失，窄窗自动换行。'.repeat(30);
      const writing = popup.locator('.editor-writing-area');
      await writing.fill(text);
      await expect.poll(() => writing.evaluate(element => element.getBoundingClientRect().right <= innerWidth)).toBe(true);
      await expect(popup.getByRole('button')).toHaveCount(0);
      await writing.press('Control+End');
      await popup.keyboard.insertText('继续输入');
      await expect(writing).toHaveText(text + '继续输入');
      await popup.screenshot({ path: info.outputPath('native-desktop-text-only.png') });
      await popup.close({ runBeforeUnload: true });
      await expect(page.locator('.editor-writing-area')).toHaveText(text + '继续输入');
    } finally { await browser.close(); }
  });

}

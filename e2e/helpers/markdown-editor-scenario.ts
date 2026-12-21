import { expect, test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { parseProject } from '../../src/plugins/import-export/codec.ts';

export async function selectMarkdownRange(editor: Locator, start: number, end = start) {
  await editor.evaluate((root, range) => {
    // A real pointer gesture clears the explicit IME/completion caret first.
    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const locate = (offset: number): [Node, number] => {
      for (const block of root.childNodes) {
        const length = block.textContent?.length ?? 0;
        if (offset <= length) {
          const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            const size = node.textContent?.length ?? 0;
            if (offset <= size) return [node, offset];
            offset -= size;
          }
          return [block, 0];
        }
        offset -= length + 1;
      }
      return [root, root.childNodes.length];
    };
    (root as HTMLElement).focus();
    const selected = document.createRange();
    selected.setStart(...locate(range.start)); selected.setEnd(...locate(range.end));
    getSelection()?.removeAllRanges(); getSelection()?.addRange(selected);
    root.dispatchEvent(new Event('select', { bubbles: true }));
    root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  }, { start, end });
}

export function markdownEditorScenarios(url: string) {
  async function open(page: import('@playwright/test').Page) {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    await page.locator('.text-node-card').getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
    return page.locator('.editor-writing-area').first();
  }

  test('incremental editor keeps unchanged paragraphs through typing, composition, undo and save', async ({ page }, info) => {
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
    const editor=await open(page);
    const body='段落 **中文** 👩‍🚀 alpha123\n'.repeat(1500);
    await editor.fill(body);
    await page.getByRole('button',{name:'命令面板',exact:true}).click();
    await page.getByRole('dialog',{name:'命令面板',exact:true}).press('Escape');
    await selectMarkdownRange(editor,body.length);
    await editor.evaluate(root=>Reflect.set(root,'__incrementalBlocks',[...root.children]));
    await page.keyboard.insertText('尾部输入');
    await expect(editor).toContainText('尾部输入');
    await expect.poll(()=>editor.evaluate(root=>{
      const before=Reflect.get(root,'__incrementalBlocks') as Element[];
      return before.filter((node,index)=>root.children[index]===node).length;
    })).toBe(1500);
    await editor.dispatchEvent('compositionstart');
    await page.keyboard.insertText('组合');
    await editor.dispatchEvent('compositionend',{data:'组合'});
    const expected=body+'尾部输入组合';
    await expect.poll(()=>editor.evaluate(root=>[...root.children].map(node=>node.textContent??'').join('\n'))).toBe(expected);
    await page.keyboard.press('Control+z');
    await expect.poll(()=>editor.evaluate(root=>[...root.children].map(node=>node.textContent??'').join('\n'))).not.toBe(expected);
    await page.keyboard.press('Control+y');
    await expect.poll(()=>editor.evaluate(root=>[...root.children].map(node=>node.textContent??'').join('\n'))).toBe(expected);
    const download=page.waitForEvent('download');await page.keyboard.press('Control+s');
    const path=info.outputPath('incremental-editor.e8');await(await download).saveAs(path);
    const saved=await parseProject(new Blob([await readFile(path)]));
    expect(JSON.stringify(saved.document)).toContain('尾部输入组合');
    expect(errors).toEqual([]);
  });

  test('unified Markdown editing formats selected source, undoes once and survives save/reopen', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    const editor = await open(page);
    await expect(page.getByRole('group', { name: 'Markdown 快捷工具栏', exact: true })).toBeVisible();
    await expect(page.getByLabel('字号', { exact: true })).toHaveCount(0);
    await editor.fill('章名\n正文👩‍🚀');
    await selectMarkdownRange(editor, 3, 5);
    await page.getByRole('button', { name: 'Markdown 加粗', exact: true }).click();
    await expect(editor).toHaveText('章名**正文**👩‍🚀');
    await expect.poll(() => editor.evaluate(() => getSelection()?.toString())).toBe('正文');
    await page.keyboard.press('Control+z');
    await expect(editor).toHaveText('章名正文👩‍🚀');
    await page.keyboard.press('Control+y');
    await expect(editor).toHaveText('章名**正文**👩‍🚀');
    await selectMarkdownRange(editor, 0);
    await page.getByLabel('Markdown 标题', { exact: true }).selectOption('heading-2');
    await expect(editor).toHaveText('## 章名**正文**👩‍🚀');
    await expect(editor.locator('[data-markdown-heading="2"]')).toHaveCSS('font-size', '23.25px');
    await expect(editor.locator('.markdown-bold')).toHaveCSS('font-weight', '700');
    await expect(page.getByRole('button', { name: '预览 Markdown', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Markdown 使用说明', exact: true })).toHaveCount(0);
    await page.locator('.editor-pane').screenshot({ path: info.outputPath('markdown-editor.png') });
    await page.getByRole('button', { name: '关闭编辑器', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    const path = info.outputPath('markdown-writing.e8');
    await (await download).saveAs(path);
    await page.reload();
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles(path);
    await expect(library).toHaveCount(0);
    await page.locator('.text-node-card').getByRole('paragraph').dispatchEvent('dblclick');
    await expect(editor).toHaveText('## 章名**正文**👩‍🚀');
    await expect(editor.locator('.markdown-bold')).toHaveText('正文');
    expect(errors).toEqual([]);
  });

  test('unified Markdown writing styles text while keeping raw HTML and URLs inert', async ({ page }) => {
    const editor = await open(page);
    const source = '# 标题\n\n> 引用\n\n- 项目\n- [x] 完成\n\n1. 第一\n2. 第二\n\n```js\n<script>window.__executed = true</script>\n```\n\n| 名称 | 状态 |\n| --- | --- |\n| 文稿 | 完成 |\n\n**加粗** *斜体* ~~删去~~ `代码` [安全](https://example.com) [危险](javascript:alert(1))\n\n<img src="https://example.invalid/probe.png" onerror="window.__executed=true">';
    await editor.fill(source);
    await expect(editor.locator('[data-markdown-heading="1"]')).toHaveCSS('font-size', '30px');
    await expect(editor.locator('.markdown-line-quote')).toContainText('引用');
    await expect(editor.locator('.markdown-line-task')).toContainText('完成');
    await expect(editor.locator('.markdown-line-code')).toContainText('<script>');
    await expect(editor.locator('.markdown-bold')).toHaveText('加粗');
    await expect(editor.locator('.markdown-italic')).toHaveText('斜体');
    await expect(editor.locator('.markdown-strike')).toHaveText('删去');
    await expect(editor.locator('img, script, iframe, a')).toHaveCount(0);
    expect(await page.evaluate(() => Reflect.get(window, '__executed'))).toBeUndefined();
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(source.split('\n'));
    await editor.fill('\x60\x60a\x60b\x60\x60');
    await expect(editor.locator('.markdown-code')).toHaveText('a\x60b');
  });

  test('Markdown placeholder, paste and IME edits retain exact source', async ({ page }) => {
    const editor = await open(page);
    await editor.fill('甲\n乙');
    await selectMarkdownRange(editor, 0, 3);
    await page.getByRole('button', { name: 'Markdown 待办列表', exact: true }).click();
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(['- [ ] 甲', '- [ ] 乙']);
    await page.keyboard.press('Control+z');
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(['甲', '乙']);
    await selectMarkdownRange(editor, 0);
    await page.getByRole('button', { name: 'Markdown 加粗', exact: true }).click();
    await expect.poll(() => editor.evaluate(() => getSelection()?.toString())).toBe('加粗文字');
    await page.keyboard.insertText('中文');
    await expect(editor).toContainText('**中文**甲');
    await editor.evaluate(root => {
      root.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      const text = root.firstChild?.firstChild?.firstChild as Text;
      text.insertData(0, '输入法');
      const range = document.createRange(); range.setStart(text, 3); range.collapse(true);
      getSelection()?.removeAllRanges(); getSelection()?.addRange(range);
      root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: '输入法' }));
      root.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '输入法' }));
    });
    await expect(editor).toContainText('输入法**中文**甲');
    await selectMarkdownRange(editor, 0);
    await editor.evaluate(root => {
      const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', '# 粘贴\r\n');
      root.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
    });
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(['# 粘贴', '输入法**中文**甲', '乙']);
    await expect(page.locator('.editor-error')).toHaveCount(0);
  });

  test('Markdown includes the first character typed before the next animation frame', async ({ page }) => {
    await page.clock.install();
    const editor = await open(page);
    await editor.focus();
    await editor.pressSequentially('快速输入');
    const italic = page.getByRole('button', { name: 'Markdown 斜体', exact: true });
    // Hold frame delivery while the browser processes the click and the first native edit.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await italic.evaluate(button => (button as HTMLButtonElement).click());
    await page.keyboard.insertText('保');
    await page.clock.runFor(32);
    await page.clock.resume();
    await editor.pressSequentially('持稳定');
    await expect(editor).toHaveText('快速输入*保持稳定*');
    await expect(page.locator('.editor-error')).toHaveCount(0);

    // A click during composition must not reappear as a late edit after compositionend.
    await editor.dispatchEvent('compositionstart');
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await italic.evaluate(button => (button as HTMLButtonElement).click());
    await editor.dispatchEvent('compositionend');
    await page.clock.runFor(32);
    await page.clock.resume();
    await expect(editor).toHaveText('快速输入*保持稳定*');

    // Two toggles on the selected source in one frame must both take effect.
    await selectMarkdownRange(editor, 5, 9);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await italic.evaluate(button => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await page.clock.runFor(32);
    await page.clock.resume();
    await expect(editor).toHaveText('快速输入*保持稳定*');
    await page.keyboard.press('Control+z');
    await expect(editor).toHaveText('快速输入保持稳定');
    await page.keyboard.press('Control+y');
    await expect(editor).toHaveText('快速输入*保持稳定*');
    await expect(page.locator('.editor-error')).toHaveCount(0);
  });

  test('live Markdown formats while typing and reveals only the active line syntax', async ({ page }, info) => {
    const editor = await open(page);
    await expect(editor).toHaveAttribute('data-markdown-view', 'live');
    await editor.focus();
    await page.keyboard.insertText('# 实时标题');
    await expect(editor.locator('[data-markdown-heading="1"]')).toHaveCSS('font-size', '30px');
    await editor.press('End'); await editor.press('Enter');
    await page.keyboard.insertText('**边写边看**');
    await expect(editor.locator('.markdown-bold')).toHaveCSS('font-weight', '700');
    await expect(editor.locator('.markdown-line-heading .markdown-syntax')).toHaveCSS('font-size', '0px');
    await expect(editor.locator('.markdown-line-active .markdown-syntax').first()).not.toHaveCSS('font-size', '0px');
    await page.getByRole('textbox', { name: '节点标题', exact: true }).focus();
    await expect(editor.locator('.markdown-line-active')).toHaveCount(0);
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(['# 实时标题', '**边写边看**']);
    await selectMarkdownRange(editor, 2);
    await expect(editor.locator('.markdown-line-heading')).toHaveClass(/markdown-line-active/u);
    await page.locator('.editor-pane').screenshot({ path: info.outputPath('live-markdown-editing.png') });
    await expect(page.locator('.editor-error')).toHaveCount(0);
  });

  test('Markdown statistics and TXT export exclude formatting without changing source', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    const editor = await open(page);
    const source = '# 标题\n**正文** [链接](https://example.com)';
    await editor.fill(source);
    await expect(page.locator('.editor-metrics')).toContainText('字数 6');
    const urlStart = source.indexOf('https://');
    await selectMarkdownRange(editor, urlStart, source.length - 1);
    await expect(page.locator('.editor-metrics')).toContainText('选中 0');
    await selectMarkdownRange(editor, 5, 7);
    await expect(page.locator('.editor-metrics')).toContainText('选中 0');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /^导出当前文字节点/u }).click();
    const path = await (await download).path();
    const text = (await readFile(path!, 'utf8')).replace(/^\uFEFF/u, '');
    expect(text).toBe('未命名节点\n\n标题\n正文 链接');
    await expect.poll(() => editor.locator(':scope > div').allTextContents()).toEqual(source.split('\n'));
    await page.getByRole('button', { name: '关闭编辑器', exact: true }).click();
    const card = page.locator('.text-node-card');
    await card.locator('header').click();
    await expect(card.locator('.node-count')).toHaveText('6');
    await expect(page.locator('.toolbar-statistics')).toHaveText('1 / 6');
  });

  test('heading options remain readable and unified writing exposes no mode switches or help', async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const editor = await open(page);
    await editor.fill('标题');
    const heading = page.getByLabel('Markdown 标题', { exact: true });
    const colors = await heading.locator('option[value="heading-1"]').evaluate(option => ({
      ink: getComputedStyle(option).color, surface: getComputedStyle(option).backgroundColor,
    }));
    expect(colors.ink).not.toBe(colors.surface);
    expect(colors.surface).not.toBe('rgba(0, 0, 0, 0)');
    await heading.click();
    await page.screenshot({ path: info.outputPath('heading-menu-system-dark.png') });
    await heading.selectOption('heading-2');
    await expect(editor.locator('[data-markdown-heading="2"]')).toHaveText('## 标题');
    await expect(page.getByRole('button', { name: 'Markdown 使用说明', exact: true })).toHaveCount(0);
    await expect(page.locator('.markdown-view-toggle, .markdown-preview-toggle, .markdown-help')).toHaveCount(0);
  });

  test('immersive writing shares Markdown formatting while hiding settings and count bars', async ({ page }, info) => {
    const editor = await open(page);
    await editor.fill('# 标题\n**正文**');
    await page.getByRole('button', { name: '进入沉浸式写作', exact: true }).click();
    const immersive = page.getByRole('region', { name: '沉浸式写作', exact: true });
    const writing = immersive.locator('.editor-writing-area');
    await expect(writing).toHaveAttribute('data-markdown-view', 'live');
    await expect(immersive.getByRole('group', { name: 'Markdown 快捷工具栏', exact: true })).toHaveCount(0);
    await expect(immersive.locator('.editor-markdown-controls')).toHaveCount(0);
    await expect(writing.locator('[data-markdown-heading="1"]')).toHaveCSS('font-size', '30px');
    await expect(immersive.locator('.editor-metrics')).toHaveCount(0);
    const bounds = await writing.boundingBox(); expect(bounds!.height).toBeGreaterThan(300);
    await immersive.screenshot({ path: info.outputPath('immersive-live-markdown.png') });
    await immersive.getByRole('button', { name: '退出沉浸写作', exact: true }).click();
    await expect(editor).toBeVisible();
    await expect(page.locator('.editor-metrics')).toContainText('字数 4');
    await expect(editor).toHaveAttribute('data-markdown-view', 'live');
    await expect(page.locator('.editor-error')).toHaveCount(0);
  });

  test('shortcut center assigns Markdown formats and the same keys work in ordinary and chrome-free immersive writing', async ({ page }, info) => {
    const editor = await open(page);
    await editor.fill('正文');
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板', exact: true });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('打开快捷键中心');
    await palette.getByRole('option', { name: /^打开快捷键中心/u }).click();
    const center = page.getByRole('region', { name: '快捷键中心', exact: true });
    const search = center.getByPlaceholder('搜索操作或分类…');
    await search.fill('Markdown');
    await expect(center.getByRole('heading', { name: /Markdown 写作/u })).toBeVisible();
    await expect(center.locator('.shortcut-row')).toHaveCount(17);
    await search.fill('增大字号'); await expect(center.locator('.shortcut-row')).toHaveCount(0);
    await search.fill('Markdown 加粗');
    const bold = center.getByRole('textbox', { name: '修改Markdown 加粗的快捷键', exact: true });
    await bold.focus(); await page.keyboard.press('Control+Alt+b');
    await expect(bold).toHaveValue(/Ctrl.*Alt.*B/iu);
    await search.fill('Markdown 二级标题');
    const heading = center.getByRole('textbox', { name: '修改Markdown 二级标题的快捷键', exact: true });
    await heading.focus(); await page.keyboard.press('Control+Alt+2');
    await expect(heading).toHaveValue(/Ctrl.*Alt.*2/iu);
    await center.screenshot({ path: info.outputPath('markdown-shortcut-center.png') });
    await center.getByRole('button', { name: '关闭快捷键中心', exact: true }).click();
    await page.locator('.text-node-card').getByRole('paragraph').dispatchEvent('dblclick');
    await selectMarkdownRange(editor, 0, 2); await editor.press('Control+Alt+b');
    await expect(editor).toHaveText('**正文**');
    await editor.press('Control+z'); await expect(editor).toHaveText('正文');
    await selectMarkdownRange(editor, 0); await editor.press('Control+Alt+2');
    await expect(editor).toHaveText('## 正文');
    await page.getByRole('button', { name: '进入沉浸式写作', exact: true }).click();
    const immersive = page.getByRole('region', { name: '沉浸式写作', exact: true });
    const writing = immersive.locator('.editor-writing-area');
    await expect(immersive.locator('.format-strip, .editor-metrics')).toHaveCount(0);
    await selectMarkdownRange(writing, 3, 5); await writing.press('Control+Alt+b');
    await expect(writing).toHaveText('## **正文**');
    await writing.press('Control+z'); await expect(writing).toHaveText('## 正文');
    await immersive.getByRole('button', { name: '退出沉浸写作', exact: true }).click();
    await expect(editor).toHaveText('## 正文');
    await expect(page.locator('.editor-error')).toHaveCount(0);
  });
}

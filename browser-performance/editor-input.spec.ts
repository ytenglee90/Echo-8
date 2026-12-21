import { expect,test,type Page,type TestInfo } from '@playwright/test';
import { measureEditorInput } from './editor-input.ts';

async function verifyInput(page: Page, sourceUnits: number, info: TestInfo) {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto('/');
  const result = await measureEditorInput(page,sourceUnits);
  await info.attach('editor-input',{body:JSON.stringify(result,null,2),contentType:'application/json'});
  expect(result.medianSyncMs).toBeLessThan(sourceUnits === 20_000 ? 8 : 20);
  expect(result.p95SyncMs).toBeLessThan(sourceUnits === 20_000 ? 16 : 35);
  expect(result.p95Ms).toBeLessThan(80);
  if (sourceUnits > 20_000) {
    const editor=page.locator('.editor-writing-area');
    const text=()=>editor.evaluate(root=>[...root.children].map(node=>node.textContent??'').join('\n'));
    const original=await text();
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await editor.press('Control+a');await editor.press('Control+c');
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(original);
    await editor.press('ArrowRight');await editor.press('Control+Home');
    await expect(editor.locator('.markdown-line').first()).toBeInViewport();
    await editor.press('Control+End');
    await expect(editor.locator('.markdown-line').last()).toBeInViewport();
    await editor.press('Control+Home');await page.keyboard.insertText('首');
    await page.getByRole('button',{name:'命令面板',exact:true}).click();
    await page.getByRole('dialog',{name:'命令面板',exact:true}).press('Escape');
    expect(await text()).toBe('首'+original);
    await editor.press('Control+z');await expect.poll(text).toBe(original);
  }
  expect(errors).toEqual([]);
}
test('mounted 20000-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,20_000,info));
test('mounted 262120-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,262_120,info));

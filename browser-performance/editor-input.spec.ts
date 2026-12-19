import { expect,test,type Page,type TestInfo } from '@playwright/test';
import { measureEditorInput } from './editor-input.ts';

async function verifyInput(page: Page, sourceUnits: number, info: TestInfo) {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto('/');
  const result = await measureEditorInput(page,sourceUnits);
  expect(result.medianSyncMs).toBeLessThan(sourceUnits === 20_000 ? 8 : 20);
  expect(result.p95SyncMs).toBeLessThan(sourceUnits === 20_000 ? 16 : 35);
  expect(result.p95Ms).toBeLessThan(80);
  expect(errors).toEqual([]);
  await info.attach('editor-input',{body:JSON.stringify(result,null,2),contentType:'application/json'});
}
test('mounted 20000-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,20_000,info));
test('mounted 262120-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,262_120,info));

import { expect,test,type Page,type TestInfo } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measureEditorInput } from '../browser-performance/editor-input.ts';

// Use the same measurement policy as the hosted benchmark.
test.use({trace:{mode:'retain-on-failure',snapshots:false,screenshots:false},screenshot:'only-on-failure'});

async function verifyInput(page: Page, sourceUnits: number, info: TestInfo) {
  test.setTimeout(90_000);
  const errors: string[] = [], external: string[] = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.route(/^https?:\/\//u,route => { external.push(route.request().url()); return route.abort(); });
  await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);
  const result = await measureEditorInput(page,sourceUnits);
  await info.attach('portable-editor-input',{body:JSON.stringify(result,null,2),contentType:'application/json'});
  expect(result.medianSyncMs).toBeLessThan(sourceUnits === 20_000 ? 8 : 20);
  expect(result.p95SyncMs).toBeLessThan(sourceUnits === 20_000 ? 16 : 35);
  expect(result.p95Ms).toBeLessThan(80);
  expect(errors).toEqual([]); expect(external).toEqual([]);
}
test('portable 20000-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,20_000,info));
test('portable 262120-unit editor input preserves source within the synchronous typing budget', async ({page},info) => verifyInput(page,262_120,info));

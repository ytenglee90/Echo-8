import { chromium, expect } from '@playwright/test';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const bundle=path.resolve(process.argv[2]);
await mkdir('test-results',{recursive:true});
const root = new URL('../test-results/', import.meta.url);
const origin = 'https://echo8.ytenglee90.workers.dev';
const manifest=JSON.parse(await readFile(path.join(bundle,'dist/client/.vite/manifest.json'),'utf8'));
const entry=manifest['src/app/HostedInfiniteCanvasApplication.tsx']?.file;
expect(typeof entry).toBe('string');
const entrySha=createHash('sha256').update(await readFile(path.join(bundle,'dist/client',entry))).digest('hex');
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const errors = [], serverErrors = [], modelRequests = [];
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
context.on('response', response => {
  if (response.url().startsWith(origin) && response.status() >= 500)
    serverErrors.push({ url: response.url(), status: response.status() });
});
context.on('request', request => {
  if (/chat\/completions|generateContent|\/responses(?:\?|$)/u.test(request.url()))
    modelRequests.push(request.url());
});
try {
  const page = await context.newPage();
  const currentEntry=page.waitForResponse(response=>new URL(response.url()).pathname==='/'+entry,{timeout:60_000});
  const [response,entryResponse]=await Promise.all([
    page.goto(origin, { waitUntil: 'networkidle', timeout: 60000 }),currentEntry,
  ]);
  expect(response?.status()).toBe(200);
  expect(entryResponse.status()).toBe(200);
  expect(createHash('sha256').update(await entryResponse.body()).digest('hex')).toBe(entrySha);
  const cloudResponse=await context.request.get(origin+'/api/cloud/status');
  expect(cloudResponse.status()).toBe(200);
  const cloudStatus=await cloudResponse.json();
  expect(cloudStatus.configured).toBe(true);
  expect(cloudStatus.authenticated).toBe(false);
  const oauthResponse=await context.request.get(origin+'/api/cloud/oauth/start',{maxRedirects:0});
  expect(oauthResponse.status()).toBe(302);
  const authorization=new URL(oauthResponse.headers().location);
  expect(authorization.origin).toBe('https://dash.cloudflare.com');
  expect(authorization.pathname).toBe('/oauth2/auth');
  expect(authorization.searchParams.get('response_type')).toBe('code');
  expect(authorization.searchParams.get('redirect_uri')).toBe(origin+'/api/cloud/oauth/callback');
  expect(Boolean(authorization.searchParams.get('client_id'))).toBe(true);
  expect(Boolean(authorization.searchParams.get('state'))).toBe(true);
  await expect(page.getByRole('region', { name: 'Echo-8 书库' })).toBeVisible();
  await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  await page.getByRole('button', { name: '新建文本', exact: true }).click();
  await page.locator('.text-node-card').getByRole('paragraph').dblclick({ position: { x: 60, y: 60 } });
  const text = '发布检查：正文与浮窗👩‍🚀';
  await page.locator('.editor-writing-area').fill(text);
  const pending = page.waitForEvent('popup');
  await page.getByRole('button', { name: '打开浮窗', exact: true }).click();
  const popup = await pending;
  const writing = popup.locator('.editor-writing-area');
  await expect(writing).toHaveText(text);
  await expect(popup.getByRole('button')).toHaveCount(0);
  await popup.setViewportSize({ width: 320, height: 720 });
  await writing.fill(`${text}，浮窗修改已保留`);
  await expect(writing).toHaveText(`${text}，浮窗修改已保留`);
  await popup.close({ runBeforeUnload: true });
  await expect(page.locator('.editor-writing-area')).toHaveText(`${text}，浮窗修改已保留`);
  await page.locator('.editor-writing-area').focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.editor-writing-area')).toHaveText(text);
  await page.keyboard.press('Control+y');
  await expect(page.locator('.editor-writing-area')).toHaveText(`${text}，浮窗修改已保留`);
  await expect.poll(() => popup.isClosed()).toBe(true);
  await page.screenshot({ path: new URL('production-smoke.png', root).pathname.replace(/^\/(?:([A-Za-z]):)/u, '$1:') });
  expect(errors).toEqual([]);
  expect(serverErrors).toEqual([]);
  expect(modelRequests).toEqual([]);
  const result = { origin, time: new Date().toISOString(), status: 'passed', httpStatus: response.status(), buildVerified:true,clientEntry:{url:entryResponse.url(),sha256:entrySha},cloudConfigured:cloudStatus.configured, anonymous:!cloudStatus.authenticated, oauthStart:true,localNode:true, edit:true,floatingWindow:true,undoRedo:true, errors, serverErrors, modelRequests };
  await writeFile(new URL('production-smoke.json', root), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}

import { expect, test } from '@playwright/test';
import { CLOUD_DATA_WORKER_VERSION } from '../src/cloud/contracts.ts';

test('local library and editing work before cloud status resolves and the late account populates its books', async ({ page, baseURL }) => {
  let releaseStatus!: () => void;
  const held = new Promise<void>(resolve => { releaseStatus = resolve; });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/cloud/status', async route => {
    await held;
    await route.fulfill({ json: {
      configured: true, authenticated: true, user: { id: 'late-user', name: '测试账户' }, accounts: [],
      installations: [{ id: 'late-installation', accountId: 'late-account', accountName: '测试账户',
        workerUrl: baseURL, workerVersion: CLOUD_DATA_WORKER_VERSION, latestWorkerVersion: CLOUD_DATA_WORKER_VERSION,
        upgradeAvailable: false, status: 'ready' }],
    } });
  });
  await page.route('**/api/cloud/token', route => route.fulfill({ json: {
    installationId: 'late-installation', workerUrl: baseURL, token: 'test-token', expiresAt: Date.now() + 600_000,
  } }));
  await page.route('**/v1/projects', route => route.fulfill({ json: { projects: [
    { id: 'late-book', name: '延迟连接书', headRevision: 0, createdAt: 1, updatedAt: 1 },
  ] } }));
  await page.route('**/v1/storage', route => route.fulfill({ json: { storage: {
    storageMode: 'd1', usedBytes: 0, quotaBasis: 'unknown', measuredAt: 1,
  } } }));
  await page.route('**/v2/shortcuts', route => route.fulfill({ json: { revision: 0, overrides: [] } }));
  await page.route('**/v2/preferences', route => route.fulfill({ json: route.request().method() === 'PUT'
    ? { revision: 1 } : { revision: 0, preferences: null } }));
  try {
    await page.goto('/');
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await expect(library).toBeVisible({ timeout: 5_000 });
    await expect(library.getByText('正在连接云端书库', { exact: true })).toBeVisible();
    await expect(library).not.toHaveAttribute('aria-busy', 'true');
    await expect(library.locator('.book-library-brand [data-icon="echo-8"]')).not.toHaveClass(/echo-8-sync-mark/u);
    await library.press('Escape');
    await page.getByRole('button', { name: '新建文本', exact: true }).click();
    await expect(page.locator('.text-node-card')).toHaveCount(1);
    await expect(page.getByRole('button', { name: '返回首页', exact: true }).locator('[data-icon="echo-8"]')).not.toHaveClass(/echo-8-sync-mark/u);
    await page.getByRole('button', { name: '返回首页', exact: true }).click();
    await expect(library).toBeVisible();
    releaseStatus();
    await expect(library.getByText('延迟连接书', { exact: true })).toBeVisible();
    await library.press('Escape');
    await expect(page.locator('.text-node-card')).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally { releaseStatus(); }
});

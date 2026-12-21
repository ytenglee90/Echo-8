import { expect, test } from '@playwright/test';
import type {} from '../tests/browser/architecture-fixture.tsx';

test('every registered toolbar operation, settings owner and input-status slot survives both complete layouts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/__echo8_contracts__/');
  await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  const surfaces = await page.evaluate(() => window.__echo8Architecture.moduleSurfaces());
  expect(surfaces.toolbar.length).toBeGreaterThan(0);
  expect(surfaces.pages.length).toBeGreaterThan(5);
  const before = await page.evaluate(() => window.__echo8Architecture.snapshot());
  for (const alternate of [false, true]) {
    await page.evaluate(value => window.__echo8Architecture.swap(value), alternate);
    await expect(page.locator('[data-alternate-shell="true"]')).toHaveCount(alternate ? 1 : 0);
    for (const operation of surfaces.toolbar) {
      await expect(page.locator('.top-bar').getByRole('button', { name: operation.label, exact: true })).toBeVisible();
    }
    for (const status of surfaces.status) {
      await expect(page.locator(`[data-ui-slot="bottom.status"][data-ui-contribution="${status.owner}:${status.id}"]`)).toHaveCount(1);
    }
    for (const owner of surfaces.pages) {
      await page.evaluate(value => window.__echo8Architecture.openModulePage(value.owner, value.id), owner);
      await expect(page.locator(`[data-ui-contribution="${owner.owner}:${owner.id}"]`)).toBeVisible();
      await expect(page.locator('.plugin-error')).toHaveCount(0);
      const after = await page.evaluate(() => window.__echo8Architecture.snapshot());
      expect(after.source.document).toEqual(before.source.document);
      expect(after.history).toEqual(before.history);
      expect(after.identity).toEqual(before.identity);
    }
  }
  expect(errors).toEqual([]);
});

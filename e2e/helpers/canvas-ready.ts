import { expect, type Page } from '@playwright/test';

/** Import paints its document before the recovery checkpoint releases the formal command queue.
 * A normal UI command is a black-box readiness barrier; equal object counts alone are insufficient. */
export async function waitForCanvasCommands(page: Page): Promise<void> {
  await page.getByRole('button',{name:'命令面板',exact:true}).click();
  const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
  await expect(palette).toBeVisible({timeout:20_000});
  await page.keyboard.press('Escape');await expect(palette).toBeHidden();
}

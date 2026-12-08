import { test, expect } from '@playwright/test';

export function assistantMemoryIsolationScenario(url: string) {
  test('assistant memory defaults are isolated and clean start opens a separate empty assistant', async ({ page }, info) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const panels = page.getByRole('region', { name: 'AI 助手', exact: true });
    await expect(panels).toHaveCount(1);
    await panels.first().getByRole('button', { name: '助手设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true });
    await settings.getByRole('button', { name: '记忆库', exact: true }).click();
    await expect(settings).toContainText('未授权读取其他助手的记忆');
    await expect(settings.getByRole('button',{name:'新建干净助手',exact:true})).toHaveCount(0);
    await settings.screenshot({ path: info.outputPath('isolated-memory-default.png') });
    await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await panels.first().getByRole('button',{name:'新开独立 AI 助手',exact:true}).click();
    await expect(settings).toBeHidden();
    await expect(panels).toHaveCount(2);
    await expect(panels.last().locator('.ai-chat-message')).toHaveCount(0);
    await panels.last().getByRole('button', { name: '助手设置', exact: true }).click();
    await settings.getByRole('button', { name: '记忆库', exact: true }).click();
    await expect(settings).toContainText('未授权读取其他助手的记忆');
  });
}

import { expect, test, type Page } from '@playwright/test';

async function command(page: Page, name: string) {
  await page.getByRole('button', { name: '命令面板', exact: true }).click();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await palette.getByRole('textbox', { name: '搜索命令' }).fill(name);
  await palette.getByRole('option', { name: new RegExp('^' + name, 'u') }).click();
}

export function registerOperationCenterScenarios(entry: string) {
test('plugin groups cover new tools and hot stop removes and restores their action and keyboard contributions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(entry);
  await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  await page.keyboard.press('Control+Alt+p');
  const plugins = page.getByRole('region', { name: '插件中心', exact: true });
  await expect(plugins.locator('.plugin-row')).toHaveCount(30);
  await expect(plugins.getByText('本地工作区动作', { exact: true })).toBeVisible();
  await expect(plugins.getByRole('heading', { name: /其他组件/u })).toHaveCount(0);
  const aiGroup = plugins.locator('section[aria-labelledby="plugin-section-ai"]');
  await expect(aiGroup.getByText('检索设置', { exact: true })).toBeVisible();
  await expect(aiGroup.getByText('AI 画布控制', { exact: true })).toBeVisible();
  await plugins.getByRole('switch', { name: '停用检索设置', exact: true }).click();
  await expect(plugins.getByRole('switch', { name: '启用检索设置', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '命令面板', exact: true }).click();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await palette.getByRole('textbox', { name: '搜索命令' }).fill('打开检索设置');
  await expect(palette.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await plugins.getByRole('switch', { name: '启用检索设置', exact: true }).click();
  await expect(plugins.getByRole('switch', { name: '停用检索设置', exact: true })).toBeEnabled();
  await command(page, '打开检索设置');
  await expect(page.getByRole('region', { name: '检索设置', exact: true })).toBeVisible();
  await command(page, '打开快捷键中心');
  const shortcuts = page.getByRole('region', { name: '快捷键中心', exact: true });
  await shortcuts.getByPlaceholder('搜索操作或分类…').fill('retrieval.open@1');
  await expect(shortcuts.getByRole('textbox', { name: '修改打开检索设置的快捷键', exact: true })).toHaveValue('未设置');
  expect(errors).toEqual([]);
});

test('new operations can be searched by command, assigned a key and executed through the keyboard manager', async ({ page }) => {
  await page.goto(entry);
  await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  await command(page, '打开快捷键中心');
  const shortcuts = page.getByRole('region', { name: '快捷键中心', exact: true });
  const search = shortcuts.getByPlaceholder('搜索操作或分类…');
  await search.fill('editor.clearFormat');
  await expect(shortcuts.getByRole('textbox', { name: '修改清除文本格式的快捷键', exact: true })).toHaveCount(0);
  for (const [type, label] of [
    ['editor.markdown.bold@1', 'Markdown 加粗'], ['node.arrangeSelectedGrid.horizontal', '将选中节点横向排列'],
    ['ai.generation.cancel', '停止所有 AI 生成'], ['annotation.focus', '聚焦当前注释'],
  ]) {
    await search.fill(type);
    await expect(shortcuts.getByRole('textbox', { name: `修改${label}的快捷键`, exact: true })).toBeVisible();
  }
  await search.fill('retrieval.open@1');
  const binding = shortcuts.getByRole('textbox', { name: '修改打开检索设置的快捷键', exact: true });
  await expect(binding).toHaveValue('未设置');
  await binding.press('Control+Alt+Shift+8');
  await expect(binding).toHaveValue(/8/u);
  await page.getByRole('button', { name: '命令面板', exact: true }).focus();
  await page.keyboard.press('Control+Alt+Shift+8');
  await expect(page.getByRole('region', { name: '检索设置', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '设置分类' }).getByRole('button', { name: '检索', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('close bindings are absent, minimap has one switch and Escape closes one surface at a time', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(entry);
  await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  await command(page, '打开快捷键中心');
  const center = page.getByRole('region', { name: '快捷键中心', exact: true });
  await expect(center.getByRole('textbox', { name: /^修改(?:关闭|退出)/u })).toHaveCount(0);
  const search = center.getByPlaceholder('搜索操作或分类…');
  await search.fill('小地图');
  await expect(center.locator('.shortcut-row')).toHaveCount(1);
  await expect(center.getByRole('textbox')).toHaveCount(2); // Search plus the single binding.
  await center.getByRole('textbox', { name: '修改打开或关闭小地图的快捷键', exact: true }).press('Control+Alt+Shift+7');
  await page.getByRole('button', { name: '命令面板', exact: true }).focus();
  await page.keyboard.press('Control+Alt+Shift+7');
  const minimap = page.getByRole('region', { name: '画布小地图', exact: true });
  await expect(minimap).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(minimap).toBeHidden();
  await expect(center).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(center).toBeHidden();
  await page.keyboard.press('Control+Alt+Shift+7');
  await expect(minimap).toBeVisible();
  await page.getByRole('button', { name: '命令面板', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '命令面板', exact: true })).toBeHidden();
  await expect(minimap).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(minimap).toBeHidden();
  expect(errors).toEqual([]);
});

}

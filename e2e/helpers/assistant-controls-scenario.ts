import { expect, test, type Page } from '@playwright/test';

async function command(page: Page, name: string) {
  await page.getByRole('button', { name: '命令面板', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '命令面板', exact: true });
  await dialog.getByRole('textbox', { name: '搜索命令' }).fill(name);
  await dialog.getByRole('option', { name: new RegExp('^' + name, 'u') }).click();
}

export function registerAssistantControlScenarios(entry: string) {
  test('assistant operations are searchable, bindable and execute against the focused window', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(entry);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await command(page, '打开快捷键中心');
    const center = page.getByRole('region', { name: '快捷键中心', exact: true });
    const search = center.getByPlaceholder('搜索操作或分类…');
    for (const [label, text, key] of [
      ['新开独立 AI 助手', '新开独立AI助手', 'Control+Alt+Shift+8'],
      ['加入协作画布', '加入协作画布', 'Control+Alt+Shift+9'],
    ]) {
      await search.fill(text!);
      const binding = center.getByRole('textbox', { name: `修改${label}的快捷键`, exact: true });
      await expect(binding).toHaveCount(1);
      await binding.press(key!);
    }
    await page.getByRole('button', { name: '命令面板', exact: true }).focus();
    await page.keyboard.press('Control+Alt+Shift+8');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await expect(ai).toHaveCount(1);
    await ai.locator('.floating-panel-title').click();
    await page.keyboard.press('Control+Alt+Shift+9');
    await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(1);
    await page.getByRole('dialog', { name: '助手设置', exact: true }).getByRole('button', { name: '关闭助手设置', exact: true }).click();
    await ai.locator('.floating-panel-title').click();
    await page.keyboard.press('Control+Alt+Shift+9');
    await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('assistant colors preview and cancel, persist, and compact cards show the selected skill', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(entry);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await command(page, '新开独立 AI 助手');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.getByRole('button', { name: '加入协作画布', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true });
    await settings.getByRole('checkbox', { name: '协作经理', exact: true }).check();
    await settings.getByRole('button', { name: '保存助手设置', exact: true }).click();
    await ai.getByRole('button', { name: '关闭AI 助手', exact: true }).click();
    const card = page.getByTestId('ai-collaboration-card');
    const title = await card.locator('.ai-collaboration-card-name').innerText();
    expect(title).toBe('协作经理');
    await command(page, '打开全局颜色设置');
    const palette = page.getByRole('region', { name: '全局颜色设置', exact: true });
    await palette.getByRole('button', { name: '助手卡底色颜色', exact: true }).click();
    const picker = page.getByRole('dialog', { name: '颜色选择器', exact: true });
    const setColor = async () => {
      for (const [channel, value] of [['R', '18'], ['G', '52'], ['B', '86']]) {
        await picker.getByRole('spinbutton', { name: `${channel} 通道数值` }).fill(value!);
      }
    };
    await setColor();
    await expect(card).toHaveCSS('background-color', 'rgb(18, 52, 86)');
    await picker.press('Escape');
    await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await palette.getByRole('button', { name: '助手卡底色颜色', exact: true }).click();
    // Native input events, including an equal-value event, must update the draft
    // even when React's controlled-input change tracker has not caught up.
    await picker.evaluate(element => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      for (const [channel, value] of [['R', '18'], ['G', '52'], ['B', '86']]) {
        const input = element.querySelector<HTMLInputElement>(`input[aria-label="${channel} 通道数值"]`)!;
        setValue.call(input, value!);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const green = element.querySelector<HTMLInputElement>('input[aria-label="G 通道数值"]')!;
      setValue.call(green, '53');
      green.dispatchEvent(new Event('input', { bubbles: true }));
      green.value = '52';
      green.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await expect(picker).toBeHidden();
    await expect(card).toHaveCSS('background-color', 'rgb(18, 52, 86)');
    await palette.getByRole('button', { name: '关闭全局颜色设置', exact: true }).click();
    const zoom = page.locator('.canvas-zoom-status input');
    await zoom.fill('40'); await zoom.press('Enter');
    await expect(card).toHaveAttribute('data-detail-mode', 'title-only');
    await expect(card.locator('.ai-execution-phase')).toHaveText(title);
    await expect(card.locator('.ai-execution-current')).toContainText('待执行');
    await expect(card.locator('.ai-execution-phase')).not.toHaveText('待执行');
    await card.screenshot({ path: info.outputPath('assistant-skill-40.png') });
    await command(page, '打开全局颜色设置');
    await expect(palette.getByRole('button', { name: '助手卡底色颜色', exact: true })).toHaveCSS('--color-picker-trigger-color', '#123456');
    expect(errors).toEqual([]);
  });
}

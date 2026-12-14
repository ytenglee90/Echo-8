import {test,expect} from '@playwright/test';

export function assistantFeedbackScenario(url:string){
 test('assistant settings own memory and header identity and references use friendly names at compact widths',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
  const panel=page.getByRole('region',{name:'AI 助手',exact:true}),settings=page.getByRole('dialog',{name:'助手设置',exact:true});
  await expect(panel.locator('.floating-panel-actions .ai-agent-options-button')).toHaveCount(1);await expect(panel.locator('.ai-composer .ai-agent-options-button,.ai-composer .ai-memory-picker')).toHaveCount(0);
  await expect(panel.getByRole('combobox',{name:'当前模型平台'})).toHaveValue('local-commands');
  await panel.getByRole('button',{name:'助手设置',exact:true}).click();expect((await settings.boundingBox())!.width).toBeLessThanOrEqual(560);
  await settings.getByRole('button',{name:'记忆库',exact:true}).click();await expect(settings.getByRole('region',{name:'AI 记忆中心'})).toBeVisible();await expect(settings.getByRole('button',{name:'保存本轮对话',exact:true})).toBeDisabled();await settings.screenshot({path:info.outputPath('memory-in-settings.png')});
  await settings.getByRole('button',{name:'技能设置',exact:true}).click();await settings.getByRole('checkbox',{name:'大纲',exact:true}).check();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await expect(panel.locator('.floating-panel-title > strong')).toHaveText('大纲');
  await panel.getByRole('button',{name:'助手设置',exact:true}).click();await settings.getByRole('button',{name:'修改 大纲',exact:true}).click();const editor=page.getByRole('dialog',{name:'编辑技能',exact:true});expect((await editor.boundingBox())!.width).toBeLessThanOrEqual(840);
  await editor.getByRole('button',{name:'references/examples.md',exact:true}).click();await editor.getByLabel('文件内容').fill('# 人物卡\n姓名：\n目标：\n限制：');await editor.screenshot({path:info.outputPath('friendly-reference-files.png')});await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
  await panel.getByRole('button',{name:'加入协作画布',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();await panel.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
  const zoom=page.locator('.canvas-zoom-status input');await zoom.fill('40');await zoom.press('Enter');const card=page.getByTestId('ai-collaboration-card');await expect(card).toHaveAttribute('data-detail-mode','title-only');expect(await card.locator('.ai-execution-status').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(26);
  const phase=card.locator('.ai-execution-phase'),step=card.locator('.ai-execution-current');await expect(phase).toHaveText('大纲');await expect(step).toHaveText('待执行 · 等待任务');
  const firstLine=(await phase.boundingBox())!,secondLine=(await step.boundingBox())!;expect(secondLine.y).toBeGreaterThanOrEqual(firstLine.y+firstLine.height);expect(Math.abs(secondLine.x-firstLine.x)).toBeLessThan(1);
  await card.screenshot({path:info.outputPath('assistant-readable-at-40.png')});
  const origin=(await card.boundingBox())!;await page.mouse.move(firstLine.x+firstLine.width/2,firstLine.y+firstLine.height/2);await page.mouse.down();await page.mouse.move(firstLine.x+firstLine.width/2+100,firstLine.y+firstLine.height/2+50,{steps:12});await expect.poll(async()=>(await card.boundingBox())!.x-origin.x).toBeGreaterThan(80);await page.mouse.up();await expect(settings).toHaveCount(0);
  await page.getByRole('button',{name:'撤销',exact:true}).click();await expect.poll(async()=>Math.abs((await card.boundingBox())!.x-origin.x)).toBeLessThan(2);
  await card.getByRole('button',{name:'待执行 · 等待任务',exact:true}).click();await expect(settings).toBeVisible();await expect(settings.getByRole('button',{name:'执行过程',exact:true})).toHaveAttribute('aria-pressed','true');
 });
 test('local command mode runs explicit commands with workflow tools enabled without any model connection',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();const panel=page.getByRole('region',{name:'AI 助手',exact:true});
  await expect(panel.getByRole('combobox',{name:'当前模型平台'})).toHaveValue('local-commands');await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接'}).click();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();
  const protectedCount=await page.locator('.text-node-card').count();await page.getByRole('button',{name:'新建文本',exact:true}).click();await expect(page.locator('.text-node-card')).toHaveCount(protectedCount+1);const before=await page.locator('.text-node-card').count();const input=panel.locator('.ai-composer textarea');await input.fill('删除全部');await expect(panel.getByRole('button',{name:'执行本地指令',exact:true})).toBeEnabled();await input.press('Enter');
  const apply=page.getByRole('button',{name:'应用整份计划',exact:true});await expect.poll(async()=>await page.locator('.text-node-card').count()===protectedCount?'done':await apply.isVisible()?'review':await panel.getByText('AI 模型连接尚未配置',{exact:true}).isVisible()?'model-error':'pending',{timeout:15000}).toMatch(/done|review/);
  if(await apply.isVisible())await apply.click();await expect(page.locator('.text-node-card')).toHaveCount(protectedCount);await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('.text-node-card')).toHaveCount(before);
  await input.fill('写一篇故事');await input.press('Enter');await expect(panel).toContainText('本地指令模式');await page.screenshot({path:info.outputPath('local-commands-without-model.png')});
 });
 test('mixed local creations request missing group members and a specified partition commits and undoes once',async({page},info)=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();const panel=page.getByRole('region',{name:'AI 助手',exact:true}),input=panel.locator('.ai-composer textarea');
  const before=await page.locator('.text-node-card').count();await input.fill('新建6个节点。一个文本框，两个群组');await input.press('Enter');await expect(panel).toContainText('还需要确认群组成员');await expect(page.locator('.text-node-card')).toHaveCount(before);await expect(page.locator('.group-frame')).toHaveCount(0);
  await input.fill('新建6个节点、1个文本框，把6个节点平均分成2组');await input.press('Enter');
  const apply=page.getByRole('button',{name:'应用整份计划',exact:true});await expect.poll(async()=>await page.locator('.group-frame').count()===2?'done':await apply.isVisible()?'review':'pending',{timeout:15000}).toMatch(/done|review/);if(await apply.isVisible())await apply.click();
  await expect(page.locator('.group-frame')).toHaveCount(2);await expect(page.locator('.text-node-card')).toHaveCount(before+7);await expect(page.getByRole('article',{name:/文本框：文本框$/u})).toBeVisible();
  await page.screenshot({path:info.outputPath('local-mixed-creations-and-groups.png')});await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('.group-frame')).toHaveCount(0);await expect(page.locator('.text-node-card')).toHaveCount(before);expect(errors).toEqual([]);
 });
}

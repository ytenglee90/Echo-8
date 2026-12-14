import {expect,type Locator,type Page} from '@playwright/test';
export async function controlWorkflow(page:Page,card:Locator,action:'pause'|'resume'){
  await card.getByRole('status').getByRole('button').click();
  const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
  await settings.getByRole('button',{name:action==='pause'?'暂停整个流程':'继续自动化',exact:true}).click();
  if(action==='pause')await expect(settings.getByRole('button',{name:'继续自动化',exact:true})).toBeVisible();
  await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
  await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'关闭AI 助手',exact:true}).click();
}

import {type Page,type Locator,expect} from '@playwright/test';
export async function goToAssistantChat(page:Page,panel?:Locator){
 const dialog=page.getByRole('dialog',{name:'助手设置',exact:true});if(await dialog.isVisible())await dialog.getByRole('button',{name:'关闭助手设置',exact:true}).click();
 const button=(panel??page).getByRole('button',{name:'AI 对话',exact:true});if(await button.isVisible())await button.click();
}
export async function openAssistantMemory(page:Page,panel?:Locator){
 const dialog=page.getByRole('dialog',{name:'助手设置',exact:true});if(!await dialog.isVisible())await(panel??page.getByRole('region',{name:'AI 助手',exact:true})).getByRole('button',{name:'助手设置',exact:true}).click();
 await dialog.getByRole('button',{name:'记忆库',exact:true}).click();await expect(dialog.getByRole('region',{name:'AI 记忆中心'})).toBeVisible();return dialog.getByRole('region',{name:'AI 记忆中心'});
}

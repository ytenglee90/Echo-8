import {expect,test} from '@playwright/test';

test('late submission acknowledgements preserve newer and retyped drafts, including out-of-order and failed replies',async({page})=>{
 await page.goto('/browser-fixtures/composer-draft.html');
 const draft=page.getByRole('textbox',{name:'下一条草稿'}),send=page.getByRole('button',{name:'发送',exact:true}),submitted=page.getByRole('list',{name:'实际提交'}),count=page.getByLabel('已确认数');
 await draft.fill('打开查找替换');await send.click();await expect(submitted.getByRole('listitem')).toHaveCount(1);
 await draft.fill('保留刚输入的人工改稿');await page.getByRole('button',{name:'确认 1',exact:true}).click();await expect(count).toHaveText('1');await expect(draft).toHaveValue('保留刚输入的人工改稿');
 await send.click();await draft.fill('临时修改');await draft.fill('保留刚输入的人工改稿');await page.getByRole('button',{name:'确认 2',exact:true}).click();await expect(count).toHaveText('2');await expect(draft).toHaveValue('保留刚输入的人工改稿');
 await send.click();await page.getByRole('button',{name:'确认 3',exact:true}).click();await expect(count).toHaveText('3');await expect(draft).toHaveValue('');
 await draft.fill('第四次');await send.click();await draft.fill('第五次');await send.click();await page.getByRole('button',{name:'确认 5',exact:true}).click();await expect(count).toHaveText('4');await expect(draft).toHaveValue('');await draft.fill('第五次以后继续改稿');await page.getByRole('button',{name:'确认 4',exact:true}).click();await expect(count).toHaveText('5');await expect(draft).toHaveValue('第五次以后继续改稿');
 await send.click();await draft.fill('失败时也保留的后续稿');await page.getByRole('button',{name:'拒绝 6',exact:true}).click();await expect(count).toHaveText('6');await expect(page.getByLabel('错误')).toHaveText('synthetic acknowledgement failure');await expect(draft).toHaveValue('失败时也保留的后续稿');
 await expect(submitted.getByRole('listitem')).toHaveCount(6);
 await page.getByRole('button',{name:'载入保存草稿',exact:true}).click();await expect(draft).toHaveValue('失败时也保留的后续稿');
 await page.reload();await page.getByRole('button',{name:'载入保存草稿',exact:true}).click();await expect(draft).toHaveValue('保存的旧草稿');
 await send.click();await expect(submitted.getByRole('listitem')).toHaveCount(1);await page.getByRole('button',{name:'重开编辑器',exact:true}).click();await draft.fill('新窗口刚输入的稿件');await page.getByRole('button',{name:'确认 1',exact:true}).click();await expect(count).toHaveText('1');await expect(draft).toHaveValue('新窗口刚输入的稿件');await expect(page.getByLabel('清空广播数')).toHaveText('0');
});

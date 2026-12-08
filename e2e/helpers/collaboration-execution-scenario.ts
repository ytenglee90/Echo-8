import {test,expect} from '@playwright/test';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../../src/plugins/import-export/codec.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';
import {openModelSettings} from './model-settings.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

export function collaborationExecutionScenario(url:string){test('collaboration budget and actual source trace remain usable through a blocked downstream retry',async({page},info)=>{
 test.setTimeout(60000);const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer;
 try{
  await kernel.router.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:['大纲','正文'].map((name,i)=>({ref:name,name,instruction:'根据输入写'+name,upstreamRefs:i?['大纲']:[],inputNodeIds:[],memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}))},'core.test');
  book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
 }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
 const requests:string[]=[];await page.route('https://execution-budget.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});requests.push(JSON.stringify(route.request().postDataJSON()));return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:requests.length===1?'源成果 FACT-482：蓝剑仍由白舟持有。':'正文 FACT-482：白舟握紧蓝剑继续前行。'},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:50}}});});
 await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'流程预算.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
 const cards=page.getByTestId('ai-collaboration-card'),panel=page.getByRole('region',{name:'AI 助手',exact:true}),settings=page.getByRole('dialog',{name:'助手设置',exact:true});
 await cards.first().locator('.ai-collaboration-card-name').dblclick();await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://execution-budget.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
 const budget=async(n:string)=>{await panel.getByRole('button',{name:'助手设置',exact:true}).click();await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.locator('summary').filter({hasText:'执行设置'}).click();await settings.getByLabel('流程最多调用次数',{exact:true}).fill(n);await settings.getByLabel('单卡最多工具调用',{exact:true}).fill('');await expect(settings.getByLabel('单卡执行时限（秒）',{exact:true})).toBeVisible();await settings.getByLabel('单卡最多工具调用',{exact:true}).fill('36');await settings.getByLabel('单卡执行时限（秒）',{exact:true}).fill('3600');await settings.getByRole('button',{name:'保存协作预算',exact:true}).click();await expect(settings).toContainText('预算已保存');await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();};
 await budget('1');await panel.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await cards.first().getByRole('button',{name:'运行大纲流程',exact:true}).click();
 await expect(cards.nth(1).getByRole('status')).toContainText('失败');expect(requests.length).toBe(1);
 await cards.nth(1).locator('.ai-collaboration-card-name').dblclick();const trace=panel.locator('details[aria-label="协作运行记录"]');await trace.locator('summary').click();await expect(trace.locator('summary')).toContainText('已调用 1 次');await expect(trace).toContainText('模型调用 1/1 次');await expect(trace).toContainText('本次尝试上限：36 次工具调用 · 3600 秒');await expect(trace.getByRole('list',{name:'本次实际输入'})).toContainText('大纲成果');
 await budget('3');await panel.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await cards.nth(1).getByRole('button',{name:'重试正文',exact:true}).click();await expect(cards.nth(1).getByRole('status')).toContainText('已完成');expect(requests.length).toBe(2);expect(requests[1]).toContain('FACT-482');
 await cards.nth(1).locator('.ai-collaboration-card-name').dblclick();await panel.locator('details[aria-label="协作运行记录"] summary').click();await expect(panel.getByRole('list',{name:'本次实际输入'})).toContainText('修订 1');await expect(panel.getByRole('list',{name:'本次实际输出'})).toContainText('正文成果');await page.screenshot({path:info.outputPath('collaboration-budget-and-trace.png')});
 const status=cards.nth(1).locator('.ai-execution-status');
 await status.getByRole('button').click();await expect(settings.getByRole('button',{name:'执行过程',exact:true})).toHaveAttribute('aria-pressed','true');
 const detail=settings.locator('.ai-execution-status'),conversation=panel.locator('.ai-manager-progress .ai-execution-status,.ai-execution-process .ai-execution-status').filter({has:page.getByText('已完成 · 成果已交付',{exact:true})});
 await expect(detail.locator('.ai-execution-label')).toHaveText(await status.locator('.ai-execution-label').innerText());
 await expect(conversation).toHaveAttribute('data-execution-sequence',await detail.getAttribute('data-execution-sequence')??'');
 await settings.getByRole('button',{name:'详细记录',exact:true}).click();await settings.locator('.ai-execution-record > summary').click();
 await expect(settings.getByRole('list').filter({hasText:'保存成果'})).toBeVisible();
 await settings.screenshot({path:info.outputPath('v2-real-execution-process.png')});
 await settings.getByRole('button',{name:'概览',exact:true}).click();await settings.getByRole('button',{name:'查看成果 · 正文成果',exact:true}).click();await expect(page.locator('.editor-pane-list > .editor-pane')).toHaveCount(1);
});}

import {test,expect,type Locator} from '@playwright/test';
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

export function workflowConnectionsScenario(url:string){test('assistant header drops stay solid and visible textbox content flows through native canvas writes',async({page},info)=>{
  test.setTimeout(60000);const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer;
  try{
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(node=>node.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
    for(const [title,x,y] of [['FLOW-BOX-IN',400,430],['方法',980,100]] as const){const node=await kernel.router.dispatch<{id:string}>('node.create',{title,body:'',x,y},'core.test');await kernel.router.dispatch('node.presentation.set',{id:node.id,presentation:'text-box'},'core.test');}
    const reference=(await kernel.capabilities.request<Array<{id:string;title:string}>>('content.summaries@1')).find(n=>n.title==='FLOW-BOX-IN')!.id;
    await kernel.router.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:[{ref:'parent',name:'上游助手',instruction:'生成简短上游资料',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['上游成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}},{ref:'child',name:'下游助手',instruction:'读取输入文本框，接续上游资料，生成一句方法',upstreamRefs:[],inputNodeIds:[reference],insertion:{version:1,nodeIds:[reference],upstreamIds:[],outputs:[]},memorySourceIds:[],outputTitles:['方法'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}]},'core.test');
    book=Buffer.from(await (await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
  let calls=0;await page.route('https://workflow-box.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});calls++;const wire=JSON.stringify(route.request().postDataJSON());if(calls===2){expect(wire).toContain('FLOW-BOX-IN');expect(wire).toContain('上游已核对编号。');}return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:calls===1?'上游已核对编号。':'方法：先核对 FLOW-BOX-IN，再继续。'},finish_reason:'stop'}],usage:{prompt_tokens:60,completion_tokens:30}}});});
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'文本框流程.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
  const parent=page.getByRole('region',{name:'助手卡：上游助手',exact:true}),child=page.getByRole('region',{name:'助手卡：下游助手',exact:true}),input=page.getByRole('article',{name:'文本框：FLOW-BOX-IN',exact:true}),output=page.getByRole('article',{name:'文本框：方法',exact:true});
  const drag=async(from:Locator,to:Locator,header=false)=>{await from.hover();const a=(await from.boundingBox())!,b=(await to.boundingBox())!;await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+2,header?b.y+12:b.y+b.height/2,{steps:10});await page.mouse.up();};
  await parent.hover();await drag(parent.getByRole('button',{name:'上游助手输出端口',exact:true}),child,true);await expect(page.locator('.connection-hit-area')).toHaveCount(2);await expect(page.locator('.connection-path.title-connection:not(.draft)')).toHaveCount(1);
  await child.hover();await drag(child.getByRole('button',{name:'下游助手输出端口',exact:true}),output);await expect(page.locator('.connection-hit-area')).toHaveCount(3);
  await child.locator('.ai-collaboration-card-name').dblclick();const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.locator('summary').filter({hasText:'画布连接'}).click();await expect(settings.getByRole('list',{name:'插入资料',exact:true})).toContainText('FLOW-BOX-IN');await expect(settings.getByRole('list',{name:'成果展示',exact:true})).toContainText('方法');await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
  await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://workflow-box.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();await panel.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
  await parent.getByRole('button',{name:'运行上游助手流程',exact:true}).click();await expect(parent.getByRole('status')).toContainText('已完成');await expect(child.getByRole('status')).toContainText('已完成');expect(calls).toBe(2);await expect(page.getByRole('article',{name:'文本框：方法：先核对 FLOW-BOX-IN，再继续。',exact:true})).toBeVisible();await expect(input).toBeVisible();await page.screenshot({path:info.outputPath('textbox-workflow.png')});
});}

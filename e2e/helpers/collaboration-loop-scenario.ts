import {expect,test} from '@playwright/test';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../../src/plugins/import-export/codec.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';
import type {CollaborationGraph,CollaborationPlan} from '../../src/protocols/ai-collaboration.ts';
import {openModelSettings} from './model-settings.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

export function collaborationLoopScenario(url:string){test('loop switch repeats revision work, displays verdict history and releases the final consumer only after acceptance',async({page},info)=>{
  test.setTimeout(60_000);
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer;
  try{
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(item=>item.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
    const tasks:CollaborationPlan['tasks']=['A','B','C'].map((ref,index)=>({ref,name:['循环起点','循环验收','最终整理'][index]!,instruction:'编写'+ref,upstreamRefs:index?[index===1?'A':'B']:[],inputNodeIds:[],memorySourceIds:[],outputTitles:[['稿件','验收报告','交付稿'][index]!],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:index===1?['evidence-review']:[ 'builtin/task-execution' ]}}));
    const graph=await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks},'core.test');
    for(const [index,card]of graph.cards.entries())await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:index===1?600:100,y:index===2?440:140},'core.test');
    book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
  let release!:()=>void,writes=0,reviews=0;const gate=new Promise<void>(resolve=>{release=resolve;}),calls:string[]=[],errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route('https://loop-workflow.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const request=route.request().postDataJSON(),instruction=request.messages.find((message:{content:string})=>message.content.startsWith('任务要求：')).content,name=/编写([ABC])/u.exec(instruction)![1]!;calls.push(name);let text:string;
      if(name==='A'){writes++;if(writes===2){expect(JSON.stringify(request.messages)).toContain('补足结尾 LOOP-UI');expect(JSON.stringify(request.messages)).toContain('第一轮初稿');await gate;}text=writes===1?'第一轮初稿':'第二轮完整定稿';}
      else if(name==='B'){reviews++;text=JSON.stringify({outputs:[{body:'第'+reviews+'轮验收报告'}],loopVerdict:{version:1,passed:reviews===2,feedback:reviews===1?'补足结尾 LOOP-UI':''}});}
      else{expect(reviews).toBe(2);expect(JSON.stringify(request.messages)).toContain('第二轮完整定稿');text='循环最终交付';}
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}});
    });
    await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'循环设置.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
    const writer=page.getByRole('region',{name:'助手卡：循环起点',exact:true}),reviewer=page.getByRole('region',{name:'助手卡：循环验收',exact:true}),consumer=page.getByRole('region',{name:'助手卡：最终整理',exact:true}),ai=page.getByRole('region',{name:'AI 助手',exact:true}),settings=page.getByRole('dialog',{name:'助手设置',exact:true});
    await reviewer.locator('.ai-collaboration-card-name').dblclick();await ai.getByRole('button',{name:'助手设置',exact:true}).click();await expect(settings.getByRole('switch',{name:'自动操作与交接',exact:true})).not.toBeChecked();await expect(settings).toContainText('聊天或卡片启动的流程会自动交接');await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();
    await settings.getByRole('switch',{name:'循环执行',exact:true}).click();await expect(settings.getByLabel('循环验收条件',{exact:true})).toHaveCount(0);await expect(settings).toContainText('按所选技能检查');await expect(settings).toContainText('从本助手的输出端口拖线到循环起点');await page.screenshot({path:info.outputPath('loop-settings.png')});await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(0);
    const drawReturn=async(reverse=false)=>{const output=reviewer.getByRole('button',{name:'循环验收输出端口',exact:true}),input=writer.getByRole('button',{name:'循环起点输入端口',exact:true});await reviewer.hover();const a=await(reverse?input:output).boundingBox(),b=await(reverse?output:input).boundingBox();await page.mouse.move(a!.x+a!.width/2,a!.y+a!.height/2);await page.mouse.down();await page.mouse.move(b!.x+b!.width/2,b!.y+b!.height/2,{steps:12});await page.mouse.up();await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(1);};
    await drawReturn();
    const loopLine=page.locator('.connection-path[data-loop=true]');await expect(loopLine).toHaveCount(1);await expect(loopLine).not.toHaveCSS('stroke-dasharray','none');await page.locator('.connection-label-text').filter({hasText:'循环 · 最多 3 轮'}).click();await page.locator('.connection-toolbar-action').hover();await page.getByRole('menuitem',{name:'连线属性',exact:true}).click();const lineOptions=page.getByRole('dialog',{name:'连线属性',exact:true});await expect(lineOptions.getByLabel('最多循环轮数',{exact:true})).toHaveValue('3');await expect(lineOptions.getByLabel('轮数来源',{exact:true})).toHaveValue('fixed');await lineOptions.getByRole('button',{name:'保存连线属性',exact:true}).click();await expect(lineOptions).toHaveCount(0);
    const heightHandle=page.getByRole('button',{name:'调整循环线高度',exact:true});await expect(heightHandle).toBeVisible();const oldBottom=Number(await heightHandle.getAttribute('data-loop-lane-y')),grip=await heightHandle.boundingBox();await page.mouse.move(grip!.x+grip!.width/2,grip!.y+grip!.height/2);await page.mouse.down();await expect(heightHandle).toBeFocused();await expect(heightHandle).toHaveCSS('outline-style','none');await expect(heightHandle).toHaveCSS('box-shadow','none');await page.mouse.move(grip!.x+grip!.width/2,grip!.y+grip!.height/2+200,{steps:12});await expect(heightHandle).toHaveCSS('outline-style','none');await page.screenshot({path:info.outputPath('loop-height-drag-no-box.png')});await page.mouse.up();await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom+200,0);await page.keyboard.press('Control+z');await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom,0);await page.keyboard.press('Control+y');await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom+200,0);const cancelGrip=await heightHandle.boundingBox();await page.mouse.move(cancelGrip!.x+cancelGrip!.width/2,cancelGrip!.y+cancelGrip!.height/2);await page.mouse.down();await page.mouse.move(cancelGrip!.x+cancelGrip!.width/2,cancelGrip!.y+cancelGrip!.height/2+30,{steps:6});await page.keyboard.press('Escape');await page.mouse.up();await page.locator('.connection-label-text').filter({hasText:'循环 · 最多 3 轮'}).click();await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom+200,0);await page.screenshot({path:info.outputPath('height-adjusted.png')});
    await heightHandle.focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom+216,0);
    await expect(heightHandle).toHaveCSS('outline-style','none');
    await expect(heightHandle.locator('.connection-loop-height-grip')).toHaveCSS('stroke-width','2px');
    await page.keyboard.press('ArrowUp');
    await expect.poll(async()=>Number(await heightHandle.getAttribute('data-loop-lane-y'))).toBeCloseTo(oldBottom+200,0);
    await page.screenshot({path:info.outputPath('loop-height-keyboard-grip.png')});
    await page.keyboard.press('Delete');await expect(loopLine).toHaveCount(0);await reviewer.locator('.ai-collaboration-card-name').dblclick();await ai.getByRole('button',{name:'助手设置',exact:true}).click();await expect(settings.getByRole('switch',{name:'循环执行',exact:true})).toBeChecked();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await expect(loopLine).toHaveCount(0);await drawReturn(true);

    await writer.hover();await expect(loopLine).toHaveClass(/related-hover/u);await writer.click({position:{x:20,y:10}});await page.mouse.move(1,1);await expect(loopLine).toHaveClass(/related-hover/u);const zoom=page.locator('.canvas-zoom-status input');await zoom.fill('40');await zoom.press('Enter');await expect(loopLine).toHaveCount(1);await page.locator('.canvas-surface').click({position:{x:10,y:600}});await page.mouse.move(1,1);await expect(loopLine).toHaveCount(0);await writer.click({position:{x:60,y:36}});await page.mouse.move(1,1);await expect(loopLine).toHaveCount(1);await expect(loopLine).toHaveClass(/related-hover/u);await zoom.fill('100');await zoom.press('Enter');await expect(writer).toHaveAttribute('data-detail-mode','preview');await page.screenshot({path:info.outputPath('loop-route.png')});


    await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://loop-workflow.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
    await writer.getByRole('button',{name:'运行循环起点流程',exact:true}).click();await expect.poll(()=>writes).toBe(2);expect(calls).not.toContain('C');await expect(consumer.getByRole('status')).toContainText('等待');release();await expect(consumer.getByRole('status')).toContainText('已完成');expect(calls).toEqual(['A','B','A','B','C']);
    await reviewer.locator('.ai-collaboration-card-name').dblclick();await ai.getByRole('button',{name:'助手设置',exact:true}).click();await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByRole('button',{name:'详细记录',exact:true}).click();await settings.getByLabel('循环轮次记录').locator('summary').first().click();await expect(settings.getByLabel('循环轮次记录')).toContainText('第 1 轮 · 需修改');await expect(settings.getByLabel('循环轮次记录')).toContainText('第 2 轮 · 通过');expect(errors).toEqual([]);
  }finally{release();}
});}

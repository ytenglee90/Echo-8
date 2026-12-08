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

export function cooperativeLoopScenario(url:string){test('shared input accepts multiple loops and lane captions and grips stay centered above or below after moving cards',async({page},info)=>{
  test.setTimeout(60_000);
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer,graph:CollaborationGraph;
  try{
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(node=>node.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
    const tasks:CollaborationPlan['tasks']=['A','B','C','X'].map((ref,index)=>({ref,name:ref,instruction:'编写'+ref,upstreamRefs:index===0?[]:index===3?['B','C']:['A'],inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:index===1||index===2?['evidence-review']:[ 'builtin/task-execution' ]}}));
    graph=await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:3,tasks},'core.test');
    for(const [index,card]of graph.cards.entries())await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:[100,500,500,900][index]!,y:[280,200,400,280][index]!},'core.test');
    book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
  const counts:Record<string,number>={},errors:string[]=[];let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route('https://joint-loop.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const request=route.request().postDataJSON(),name=/编写([ABCX])/u.exec(request.messages.find((m:{content:string})=>m.content.startsWith('任务要求：')).content)![1]!;counts[name]=(counts[name]??0)+1;
      if(name==='A'&&counts.A===2)expect(JSON.stringify(request.messages)).toContain('C-JOINT-FEEDBACK');
      if(name==='C'&&counts.C===1)await gate;
      if(name==='X'){expect(counts.B).toBe(2);expect(counts.C).toBe(2);}
      const content=['B','C'].includes(name)?JSON.stringify({outputs:[{body:name+'检查'+counts[name]}],loopVerdict:{version:1,passed:name==='B'||counts.C===2,feedback:name==='C'?'C-JOINT-FEEDBACK':''}}):name+'稿件'+counts[name];
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}});
    });
    await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'共同验收.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
    if(url.startsWith('file:')){const notice=page.getByRole('button',{name:'取消导入纠错规则（Esc）',exact:true});await expect(notice).toBeVisible();await notice.click();await expect(notice).toBeHidden();}
    const card=(name:string)=>page.locator(`[data-card-id="${graph!.cards.find(card=>card.name===name)!.id}"]`);
    let selectedId='';
    for(const [index,name]of ['B','C'].entries()){
      const output=await card(name).getByRole('button',{name:name+'输出端口',exact:true}).boundingBox(),input=await card('A').getByRole('button',{name:'A输入端口',exact:true}).boundingBox();
      await page.mouse.move(output!.x+output!.width/2,output!.y+output!.height/2);await page.mouse.down();await page.mouse.move(input!.x+input!.width/2,input!.y+input!.height/2,{steps:14});await page.mouse.up();await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(index+1);
      if(index===0)selectedId=(await page.locator('.connection-label-text').filter({hasText:'循环 · 最多 3 轮'}).getAttribute('data-connection-id'))!;
    }
    const label=page.locator(`.connection-label-foreign[data-connection-id="${selectedId}"]`),handle=page.locator(`[data-loop-height-handle="${selectedId}"]`);
    await label.click();await expect(handle).toBeVisible();
    await page.locator('.connection-toolbar-action').hover();const addPoint=page.getByRole('menuitem',{name:'创建中转点',exact:true});await expect(addPoint).toBeDisabled();await label.hover();await expect(addPoint).toBeHidden();await label.click({button:'right'});await expect(page.locator('.connection-junction')).toHaveCount(0);await expect(handle).toBeVisible();
    const centered=async()=>{
      await expect.poll(async()=>page.locator(`.connection-hit-area[data-connection-id="${selectedId}"]`).evaluate((element,id)=>{
        const bounds=(element as SVGGraphicsElement).getBBox(),label=document.querySelector(`.connection-label-foreign[data-connection-id="${id}"]`) as SVGForeignObjectElement,grip=document.querySelector(`[data-loop-height-handle="${id}"]`) as SVGGraphicsElement;
        if(!label||!grip)return 1000;const cx=label.x.baseVal.value+label.width.baseVal.value/2,cy=label.y.baseVal.value+label.height.baseVal.value/2,laneY=Number(grip.getAttribute('data-loop-lane-y')),middle=bounds.x+bounds.width/2,x=grip.transform.baseVal.consolidate()!.matrix.e;
        return Math.max(Math.abs(cx-middle),Math.abs(x-middle),Math.abs(cy-laneY),Math.abs(laneY-(grip.getAttribute('data-loop-side')==='above'?bounds.y:bounds.y+bounds.height)));
      },selectedId)).toBeLessThan(.01);
    };
    const dragLane=async(y:number)=>{
      const from=Number(await handle.getAttribute('data-loop-lane-y')),box=await handle.boundingBox();
      await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);await page.mouse.down();
      await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2+y-from,{steps:16});await page.mouse.up();
      await expect.poll(async()=>Number(await handle.getAttribute('data-loop-lane-y'))).toBeCloseTo(y,0);await centered();
    };
    await centered();await dragLane(564);await dragLane(100);await expect(handle).toHaveAttribute('data-loop-side','above');await page.screenshot({path:info.outputPath('upper-centered-loop.png')});
    const before=await card('B').boundingBox();await page.mouse.move(before!.x+90,before!.y+15);await page.mouse.down();await page.mouse.move(before!.x+160,before!.y+60,{steps:12});await page.mouse.up();await expect.poll(async()=>(await card('B').boundingBox())!.x).toBeCloseTo(before!.x+70,0);await label.click();await centered();await expect(handle).toHaveAttribute('data-loop-lane-y','100');
    const zoom=page.locator('.canvas-zoom-status input');await zoom.fill('75');await zoom.press('Enter');await expect.poll(async()=>(await card('B').boundingBox())!.width).toBeCloseTo(225,0);await centered();await zoom.fill('100');await zoom.press('Enter');await expect.poll(async()=>(await card('B').boundingBox())!.width).toBeCloseTo(300,0);await centered();await dragLane(584);await expect(handle).toHaveAttribute('data-loop-side','below');await page.keyboard.press('Control+z');await expect(handle).toHaveAttribute('data-loop-side','above');await centered();await page.keyboard.press('Control+y');await expect(handle).toHaveAttribute('data-loop-side','below');await centered();await page.screenshot({path:info.outputPath('shared-entry-centered-loops.png')});
    const assistant=page.getByRole('region',{name:'AI 助手',exact:true}),options=page.getByRole('dialog',{name:'助手设置',exact:true});
    const openOptions=async(name:string)=>{await card(name).locator('.ai-collaboration-card-name').dblclick();await assistant.getByRole('button',{name:'助手设置',exact:true}).click();};
    const closeOptions=async()=>{await options.getByRole('button',{name:'关闭',exact:true}).click();await assistant.getByRole('button',{name:'关闭AI 助手',exact:true}).click();};
    await openOptions('A');await expect(options.getByRole('switch',{name:'循环执行',exact:true})).not.toBeChecked();const incoming=options.getByRole('list',{name:'回到本助手的循环',exact:true});await expect(incoming.getByRole('listitem')).toHaveCount(2);await expect(incoming).toContainText('最多 3 轮');await expect(incoming).toHaveCSS('border-top-width','1px');await incoming.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('incoming-loop-list.png')});await incoming.getByRole('button',{name:'B',exact:true}).click();await expect(card('B')).toHaveClass(/selected/u);await closeOptions();
    await openOptions('B');const returns=options.getByRole('list',{name:'循环返回起点',exact:true});await expect(returns.getByRole('listitem')).toHaveCount(1);await expect(returns).toContainText('最多 3 轮');await returns.getByRole('button',{name:'A',exact:true}).click();await expect(card('A')).toHaveClass(/selected/u);await page.screenshot({path:info.outputPath('loop-entry-list.png')});await closeOptions();
    await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://joint-loop.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
    await card('A').getByRole('button',{name:'运行A流程',exact:true}).click();await expect.poll(()=>counts.C).toBe(1);await expect(card('B').getByRole('status')).toContainText('等待本轮验收');expect(counts.X).toBeUndefined();release();await expect(card('X').getByRole('status')).toContainText('已完成');expect(counts).toEqual({A:2,B:2,C:2,X:1});
    await card('B').locator('.ai-collaboration-card-name').dblclick();const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByRole('button',{name:'详细记录',exact:true}).click();await settings.getByLabel('循环轮次记录').locator('summary').first().click();await expect(settings.getByLabel('循环轮次记录')).toContainText('共同验收 · 2 位助手');expect(errors).toEqual([]);await expect(page.getByText(/循环范围交叉|Illegal interaction transition/u)).toHaveCount(0);
  }finally{release();}
});}

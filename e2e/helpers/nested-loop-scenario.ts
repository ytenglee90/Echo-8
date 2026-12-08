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

export function nestedLoopScenario(url:string){test('local and nested back edges execute inside out and lost capture or Escape cannot leave connecting active',async({page},info)=>{
  test.setTimeout(60_000);
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);
  await kernel.start();let book:Buffer,graph:CollaborationGraph;
  try{
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(item=>item.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
    const tasks:CollaborationPlan['tasks']='ABCDE'.split('').map((ref,index)=>({ref,name:ref,instruction:'编写'+ref,upstreamRefs:index?['ABCDE'[index-1]!]:[],inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['C','D'].includes(ref)?['evidence-review']:[ 'builtin/task-execution' ]}}));
    graph=await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks},'core.test');
    for(const [index,card]of graph.cards.entries())await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:[100,450,800,800,100][index]!,y:index<3?140:380},'core.test');
    book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
  let release!:()=>void,inner=0,outer=0;const gate=new Promise<void>(resolve=>{release=resolve;}),calls:string[]=[],errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route('https://nested-loop.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const request=route.request().postDataJSON(),name=/编写([ABCDE])/u.exec(request.messages.find((m:{content:string})=>m.content.startsWith('任务要求：')).content)![1]!;calls.push(name);let text:string;
      if(name==='C'){inner++;if(inner===3)await gate;text=JSON.stringify({outputs:[{body:'内层验收'+inner}],loopVerdict:{version:1,passed:inner%2===0,feedback:inner%2?'INNER-UI-REPAIR':''}});}
      else if(name==='D'){outer++;text=JSON.stringify({outputs:[{body:'外层验收'+outer}],loopVerdict:{version:1,passed:outer===2,feedback:outer===1?'OUTER-UI-REPAIR':''}});}
      else text=name+'真实成果'+calls.length;
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}});
    });
    await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'局部嵌套循环.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
    const card=(ref:string)=>page.locator(`[data-card-id="${graph!.cards.find(card=>card.name===ref)!.id}"]`);
    const port=(ref:string,side:'输入'|'输出')=>card(ref).getByRole('button',{name:ref+side+'端口',exact:true});
    const dragCard=async()=>{const before=await card('A').boundingBox();await page.mouse.move(before!.x+80,before!.y+15);await page.mouse.down();await page.mouse.move(before!.x+144,before!.y+15,{steps:8});await page.mouse.up();await expect.poll(async()=>(await card('A').boundingBox())!.x).not.toBeCloseTo(before!.x,0);await page.keyboard.press('Control+z');await expect.poll(async()=>(await card('A').boundingBox())!.x).toBeCloseTo(before!.x,0);};
    for(const cancel of ['capture','escape']){
      await port('C','输出').evaluate(el=>el.addEventListener('pointerdown',event=>el.setAttribute('data-test-pointer-id',String((event as PointerEvent).pointerId)),{once:true}));
      const source=await port('C','输出').boundingBox();await page.mouse.move(source!.x+source!.width/2,source!.y+source!.height/2);await page.mouse.down();await page.mouse.move(1170,650,{steps:6});
      if(cancel==='capture')expect(await port('C','输出').evaluate(el=>{const id=Number(el.getAttribute('data-test-pointer-id'));if(el.hasPointerCapture(id)){el.releasePointerCapture(id);return true;}return false;})).toBe(true);
      else await page.keyboard.press('Escape');
      await page.mouse.up();await dragCard();await expect(page.getByText(/Illegal interaction transition/u)).toHaveCount(0);
    }
    for(const [from,to]of [['C','B'],['D','A']]){const source=await port(from!,'输出').boundingBox(),target=await port(to!,'输入').boundingBox();await page.mouse.move(source!.x+source!.width/2,source!.y+source!.height/2);await page.mouse.down();await page.mouse.move(target!.x+target!.width/2,target!.y+target!.height/2,{steps:14});await page.mouse.up();}
    const loops=page.locator('.connection-path[data-loop=true]');await expect(loops).toHaveCount(2);const bottoms=await loops.evaluateAll(lines=>lines.map(line=>{const box=(line as SVGGraphicsElement).getBBox();return box.y+box.height;}).sort((a,b)=>a-b));expect(bottoms[1]!-bottoms[0]!).toBeGreaterThanOrEqual(95);await page.screenshot({path:info.outputPath('nested-loops.png')});
    await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://nested-loop.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
    await card('A').getByRole('button',{name:'运行A流程',exact:true}).click();await expect.poll(()=>inner).toBe(3);expect(outer).toBe(1);expect(calls).not.toContain('E');release();await expect(card('E').getByRole('status')).toContainText('已完成');expect(inner).toBe(4);expect(outer).toBe(2);expect(calls.filter(name=>name==='A')).toHaveLength(2);expect(calls.at(-1)).toBe('E');
    await card('C').locator('.ai-collaboration-card-name').dblclick();const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByRole('button',{name:'详细记录',exact:true}).click();await settings.getByLabel('循环轮次记录').locator('summary').first().click();await expect(settings.getByLabel('循环轮次记录')).toContainText('此前外层轮次 · 1 次');expect(errors).toEqual([]);await expect(page.getByText(/Illegal interaction transition|协作连线不能形成循环/u)).toHaveCount(0);
  }finally{release();}
});}

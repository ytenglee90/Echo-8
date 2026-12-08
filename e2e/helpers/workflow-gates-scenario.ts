import {expect,test,type Page} from '@playwright/test';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../../src/plugins/import-export/codec.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';
import type {CollaborationPlan,CollaborationGraph} from '../../src/protocols/ai-collaboration.ts';
import {openModelSettings} from './model-settings.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

const task=(ref:string,upstreamRefs:string[],entry?:string,rounds=2):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'编写'+ref,upstreamRefs,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:entry?['evidence-review']:[ 'builtin/task-execution' ]},...entry?{loop:{version:2,entryId:entry,criteriaSource:'skills',maxRounds:rounds}}:{}});
async function fixture(mutual:boolean,rounds=2,materials=false){
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();
  try{
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(n=>n.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
    const tasks=mutual?[task('A',[]),task('C',[]),task('B',['A','C'],'A'),task('D',['C'],'C')]:[task('A',[]),task('B',['A'],'A',rounds),task('X',['A'])];
    if(materials){const brief=await kernel.router.dispatch<{id:string}>('node.create',{title:'输入资料',body:'BOUND_REFERENCE_92',x:-300,y:140},'core.test'),draft=await kernel.router.dispatch<{id:string}>('node.create',{title:'指定成果',body:'保留目标身份',x:100,y:420},'core.test');tasks[0]!.inputNodeIds=[brief.id];tasks[0]!.outputNodeIds=[draft.id];}
    const graph=await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks},'core.test');
    for(const card of graph.cards){const top=['A','B'].includes(card.name);await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:['A','C','X'].includes(card.name)?100:600,y:top?140:420},'core.test');}
    return Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
}
async function connectModel(page:Page){
  await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://workflow-gates.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
}
export function workflowGateScenarios(url:string){
  for(const exhausted of [false,true])test(`starting an outside consumer preserves its loop gate ${exhausted?'when the reviewer exhausts':'until retry acceptance'}`,async({page})=>{
    test.setTimeout(60_000);const book=await fixture(false,exhausted?1:2,!exhausted),calls:string[]=[],errors:string[]=[];let reviews=0,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.route('https://workflow-gates.test/**',async route=>{
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
        const request=route.request().postDataJSON(),name=/编写([ABX])/u.exec(request.messages.find((m:{content:string})=>m.content.startsWith('任务要求：')).content)![1]!;calls.push(name);let text=name+'真实稿件';
        if(name==='A'&&!exhausted)expect(request.messages.some((m:{content:string})=>m.content.includes('BOUND_REFERENCE_92'))).toBe(true);
        if(name==='B'){reviews++;if(reviews===1)await gate;text=JSON.stringify({outputs:[{body:'验收报告'+reviews}],loopVerdict:{version:1,passed:!exhausted&&reviews===2,feedback:'GATED-UI-REPAIR'}});}
        await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:20}}});
      });
      await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'验收范围.e8',mimeType:'application/octet-stream',buffer:book});await waitForCanvasCommands(page);await connectModel(page);
      const card=(name:string)=>page.getByRole('region',{name:'助手卡：'+name,exact:true});
      if(!exhausted){await card('B').locator('.ai-collaboration-card-name').dblclick();const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'技能设置',exact:true}).click();await settings.getByText(/^画布连接 ·/u).click();await expect(settings).toContainText('三类连线检查通过');await expect(settings).toContainText('循环退回：A · 最多 2 轮');await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();expect(calls).toEqual([]);}
      await card('X').getByRole('button',{name:'运行X流程',exact:true}).click();await expect.poll(()=>reviews).toBe(1);expect(calls).toEqual(['A','B']);await expect(card('X').getByRole('status')).not.toContainText('已完成');release();
      if(exhausted){await expect(card('B').getByRole('status')).toContainText('失败');await expect(card('X').getByRole('status')).not.toContainText('已完成');expect(calls).toEqual(['A','B']);await expect(card('X').getByRole('button',{name:'停止协作以调整循环',exact:true})).toBeVisible();}
      else{await expect(card('X').getByRole('status')).toContainText('已完成');expect(calls).toEqual(['A','B','A','B','X']);await expect(page.getByRole('article',{name:'文本节点：指定成果',exact:true})).toContainText('A真实稿件');}
      expect(errors).toEqual([]);
    }finally{release();}
  });
  test('a mutually gated cross-link is rejected and the remaining one-way loops complete normally',async({page})=>{
    test.setTimeout(60_000);const book=await fixture(true),calls:string[]=[],errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://workflow-gates.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const request=route.request().postDataJSON(),name=/编写([ABCD])/u.exec(request.messages.find((m:{content:string})=>m.content.startsWith('任务要求：')).content)![1]!;calls.push(name);const text=['B','D'].includes(name)?JSON.stringify({outputs:[{body:'验收通过'+name}],loopVerdict:{version:1,passed:true,feedback:''}}):name+'真实稿件';
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:20}}});
    });
    await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'循环互等检查.e8',mimeType:'application/octet-stream',buffer:book});await waitForCanvasCommands(page);
    const card=(name:string)=>page.getByRole('region',{name:'助手卡：'+name,exact:true});
    const before=await page.locator('.connection-path').count(),from=await card('A').getByRole('button',{name:'A输出端口',exact:true}).boundingBox(),to=await card('D').getByRole('button',{name:'D输入端口',exact:true}).boundingBox();await page.mouse.move(from!.x+from!.width/2,from!.y+from!.height/2);await page.mouse.down();await page.mouse.move(to!.x+to!.width/2,to!.y+to!.height/2,{steps:12});await page.mouse.up();await expect(page.getByText(/循环之间存在相互等待/u).first()).toBeVisible();await expect(page.locator('.connection-path')).toHaveCount(before);expect(calls).toEqual([]);
    await connectModel(page);await card('A').getByRole('button',{name:'运行A流程',exact:true}).click();await expect(card('B').getByRole('status')).toContainText('已完成');await expect(card('D').getByRole('status')).toContainText('已完成');expect([...calls].sort()).toEqual(['A','B','C','D']);expect(calls.indexOf('D')).toBeLessThan(calls.indexOf('B'));expect(errors).toEqual([]);
  });
}

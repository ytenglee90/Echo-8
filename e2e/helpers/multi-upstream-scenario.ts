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
import type {CollaborationPlan,CollaborationState} from '../../src/protocols/ai-collaboration.ts';
import {openModelSettings} from './model-settings.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

export function multiUpstreamScenario(url:string){
  test('native multi-upstream fan-in connects both parents and waits before passing both real results',async({page})=>{
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();
    let book:Buffer;
    try{
      const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');
      await kernel.router.dispatch('selection.set',{ids:initial.map(node=>node.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
      const tasks:CollaborationPlan['tasks']=['3','6','4'].map(ref=>({ref,name:'AI对话'+ref,instruction:'编写'+ref,upstreamRefs:ref==='4'?['3']:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['分支'+ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}));
      await kernel.router.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks},'core.test');
      const state=await kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');
      for(const card of state.graph.cards)await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:card.name==='AI对话4'?650:100,y:card.name==='AI对话3'?150:card.name==='AI对话6'?420:280},'core.test');
      book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
    }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
    let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;}),calls:string[]=[];
    try{
      await page.route('https://multi-upstream.test/**',async route=>{
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
        const request=route.request().postDataJSON(),instruction=request.messages.find((message:{content:string})=>message.content.startsWith('任务要求：')).content;
        const name=/编写(\d)/u.exec(instruction)![1]!;calls.push(name);
        if(name==='6')await gate;
        if(name==='4'){expect(JSON.stringify(request.messages)).toContain('分支3真实正文');expect(JSON.stringify(request.messages)).toContain('分支6真实正文');}
        await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'分支'+name+'真实正文'},finish_reason:'stop'}],usage:{prompt_tokens:80,completion_tokens:20}}});
      });
      await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'多上游汇合.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
      const cards=page.getByTestId('ai-collaboration-card'),three=page.getByRole('region',{name:'助手卡：AI对话3',exact:true}),six=page.getByRole('region',{name:'助手卡：AI对话6',exact:true}),four=page.getByRole('region',{name:'助手卡：AI对话4',exact:true});
      await expect(cards).toHaveCount(3);await six.hover();
      const from=await page.getByRole('button',{name:'AI对话6输出端口',exact:true}).boundingBox(),to=await page.getByRole('button',{name:'AI对话4输入端口',exact:true}).boundingBox();
      await page.mouse.move(from!.x+from!.width/2,from!.y+from!.height/2);await page.mouse.down();await page.mouse.move(to!.x+to!.width/2,to!.y+to!.height/2,{steps:8});await page.mouse.up();
      await expect(page.locator('.connection-hit-area')).toHaveCount(2);await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);
      await four.dblclick();const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();
      const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByText('画布连接 · 上游 2',{exact:false}).click();await expect(settings).toContainText('全部发布成果后才开始执行');
      await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
      await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});
      await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');
      await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://multi-upstream.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await expect(provider.getByText('当前连接已就绪',{exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
      await four.getByRole('button',{name:'运行AI对话4流程',exact:true}).click();
      await expect(three.getByRole('status')).toContainText('已完成');await expect.poll(()=>calls.includes('6')).toBe(true);
      await expect(four.getByRole('status')).toContainText('等待');expect(calls).not.toContain('4');
      release();await expect(four.getByRole('status')).toContainText('已完成');expect(calls.filter(name=>name==='4')).toHaveLength(1);
      await expect(page.getByRole('article',{name:'文本节点：分支4成果',exact:true})).toContainText('分支4真实正文');expect(errors).toEqual([]);
    }finally{release();}
  });
}

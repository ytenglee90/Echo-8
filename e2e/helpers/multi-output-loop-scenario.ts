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
import type {GroupRecord} from '../../src/protocols/groups.ts';
import type {CollaborationGraph,CollaborationPlan} from '../../src/protocols/ai-collaboration.ts';
import {openModelSettings} from './model-settings.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

export function multiOutputLoopScenario(url:string){test('a group-output assistant can draw a native return and deliver all final items after loop acceptance',async({page},info)=>{
 test.setTimeout(60_000);
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer,graph:CollaborationGraph;
 try{
  const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await kernel.router.dispatch('selection.set',{ids:initial.map(node=>node.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');
  const ids:string[]=[];for(let index=0;index<2;index++)ids.push((await kernel.router.dispatch<{id:string}>('node.create',{title:'成果'+(index+1),body:'待生成',x:660+index*340,y:440},'core.test')).id);
  await kernel.router.dispatch('selection.set',{ids},'core.test');await kernel.router.dispatch('group.create',{title:'双份成果'},'core.test');const group=(await kernel.capabilities.request<GroupRecord[]>('groups.list@1'))[0]!;
  const tasks:CollaborationPlan['tasks']=['A','B','C'].map((ref,index)=>({ref,name:ref,instruction:'编写'+ref,upstreamRefs:index?[index===1?'A':'B']:[],inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:index===1?['evidence-review']:[ 'builtin/task-execution' ]}}));
  graph=await kernel.router.dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks},'core.test');
  for(const [index,card]of graph.cards.entries())await kernel.router.dispatch('ai.collaboration.move@1',{cardId:card.id,x:80+index*450,y:220},'core.test');
  await kernel.router.dispatch('connection.create',{from:{nodeId:graph.cards[1]!.id,kind:'assistant',side:'right'},to:{nodeId:group.id,kind:'group',side:'left'}},'core.test');
  book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
 }finally{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}
 const counts:Record<string,number>={},errors:string[]=[];let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.route('https://multi-loop.test/**',async route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
   const request=route.request().postDataJSON(),task=request.messages.find((m:{content:string})=>m.content.startsWith('任务要求：')).content,name=/编写([ABC])/u.exec(task)![1]!;counts[name]=(counts[name]??0)+1;
   if(name==='B'){expect(JSON.parse(task.split('\n成果标题（按顺序）：')[1])).toHaveLength(2);if(counts.B===1)await gate;}
   if(name==='A'&&counts.A===2)expect(JSON.stringify(request.messages)).toContain('BOTH-ITEMS-FEEDBACK');
   if(name==='C'){expect(counts.B).toBe(2);expect(JSON.stringify(request.messages)).toContain('FINAL-ONE-2');expect(JSON.stringify(request.messages)).toContain('FINAL-TWO-2');}
   const content=name==='B'?JSON.stringify({outputs:[{body:'FINAL-ONE-'+counts.B},{body:'FINAL-TWO-'+counts.B}],loopVerdict:{version:1,passed:counts.B===2,feedback:counts.B===1?'BOTH-ITEMS-FEEDBACK':''}}):name+'稿件'+counts[name];
   await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}});
  });
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'双份成果循环.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
  if(url.startsWith('file:')){const notice=page.getByRole('button',{name:'取消导入纠错规则（Esc）',exact:true});await expect(notice).toBeVisible();await notice.click();await expect(notice).toBeHidden();}
  const card=(name:string)=>page.locator(`[data-card-id="${graph!.cards.find(card=>card.name===name)!.id}"]`);
  const output=(await card('B').getByRole('button',{name:'B输出端口',exact:true}).boundingBox())!,input=(await card('A').getByRole('button',{name:'A输入端口',exact:true}).boundingBox())!;
  await page.mouse.move(output.x+output.width/2,output.y+output.height/2);await page.mouse.down();await page.mouse.move(input.x+input.width/2,input.y+input.height/2,{steps:14});await page.mouse.up();await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(1);
  await page.keyboard.press('Control+z');await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(0);await page.keyboard.press('Control+y');await expect(page.locator('.connection-path[data-loop=true]')).toHaveCount(1);await page.screenshot({path:info.outputPath('group-output-native-return.png')});
  await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://multi-loop.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
  await card('A').getByRole('button',{name:'运行A流程',exact:true}).click();await expect.poll(()=>counts.B).toBe(1);expect(counts.C).toBeUndefined();await expect(card('C').getByRole('status')).toContainText('等待上游成果');release();await expect(card('C').getByRole('status')).toContainText('已完成');expect(counts).toEqual({A:2,B:2,C:1});
  await card('B').locator('.ai-collaboration-card-name').dblclick();const assistant=page.getByRole('region',{name:'AI 助手',exact:true});await assistant.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByRole('button',{name:'详细记录',exact:true}).click();await settings.getByLabel('循环轮次记录').locator('summary').first().click();await expect(settings.getByLabel('循环轮次记录')).toContainText('第 2 轮');expect(errors).toEqual([]);await page.screenshot({path:info.outputPath('group-output-loop-completed.png')});
 }finally{release();}
});}

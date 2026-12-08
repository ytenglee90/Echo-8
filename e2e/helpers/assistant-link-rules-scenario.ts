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
import type {CollaborationGraph} from '../../src/protocols/ai-collaboration.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';

export function assistantLinkRulesScenario(url:string){test('assistant task/material/display links switch style by object and ordinary links retain their own style',async({page},info)=>{
  await page.setViewportSize({width:1560,height:1000});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);await kernel.start();let book:Buffer;
  try{
    const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
    const initial=await kernel.capabilities.request<Array<{id:string}>>('content.summaries@1');await dispatch('selection.set',{ids:initial.map(n=>n.id)});await dispatch('selection.delete');
    for(const [side,x]of [['资料',60],['展示',1030]] as const){
      await dispatch('node.create',{title:side+'节点',body:side+'正文',x,y:90});const box=await dispatch<{id:string}>('node.create',{title:side+'文本框',x,y:330});await dispatch('node.presentation.set',{id:box.id,presentation:'text-box'});
      const members:string[]=[];for(let i=0;i<2;i++)members.push((await dispatch<{id:string}>('node.create',{title:side+'组成员'+i,body:'成员正文',x,y:530+i*170})).id);
      await dispatch('selection.set',{ids:members});await dispatch('group.create',{title:side+'群组'});
    }
    const graph=await dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:['处理资料','后续任务'].map((name,index)=>({ref:'role'+index,name,instruction:name,inputNodeIds:[],memorySourceIds:[],upstreamRefs:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}))});
    for(const [i,card]of graph.cards.entries())await dispatch('ai.collaboration.move@1',{cardId:card.id,x:500,y:180+i*280});
    book=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'助手连线规则.e8',mimeType:'application/octet-stream',buffer:book!});await waitForCanvasCommands(page);
  const parent=page.getByRole('region',{name:'助手卡：处理资料'}),child=page.getByRole('region',{name:'助手卡：后续任务'});
  const material=page.getByRole('article',{name:/文本节点：资料节点$/u}),box=page.getByRole('article',{name:/文本框：资料文本框$/u});
  const output=page.getByRole('article',{name:/文本节点：展示节点$/u}),outputBox=page.getByRole('article',{name:/文本框：展示文本框$/u});
  const groups=page.locator('.group-frame'),inputGroup=groups.filter({has:page.getByText('资料群组',{exact:true})}),outputGroup=groups.filter({has:page.getByText('展示群组',{exact:true})});
  let total=0;
  const drag=async(source:Locator,start:Locator,target:Locator,dashed:boolean)=>{
    await source.hover();await source.focus();const a=(await start.boundingBox())!,b=(await target.boundingBox())!;
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});
    const preview=page.locator('.connection-path.draft');await expect(preview).toHaveCount(1);if(dashed)await expect(preview).toHaveClass(/title-connection/u);else await expect(preview).not.toHaveClass(/title-connection/u);
    await page.mouse.up();await expect(page.locator('.connection-hit-area')).toHaveCount(++total);
  };
  const incoming=parent.getByRole('button',{name:'处理资料输入端口',exact:true}),outgoing=parent.getByRole('button',{name:'处理资料输出端口',exact:true});
  await drag(material,material.getByRole('button',{name:'从资料节点右侧连接',exact:true}),incoming,true);
  await drag(box,box.getByRole('button',{name:'从资料文本框右侧连接',exact:true}),incoming,true);
  await drag(inputGroup,inputGroup.locator('.group-connection-port.right'),incoming,true);
  await drag(parent,outgoing,output.getByRole('button',{name:'从展示节点左侧连接',exact:true}),true);
  await drag(parent,outgoing,outputBox.getByRole('button',{name:'从展示文本框左侧连接',exact:true}),true);
  await drag(parent,outgoing,outputGroup.locator('.group-connection-port.left'),true);
  await drag(parent,outgoing,child.getByRole('button',{name:'后续任务输入端口',exact:true}),false);
  await expect(page.locator('.connection-path.title-connection:not(.draft)')).toHaveCount(6);
  await drag(material,material.getByRole('button',{name:'从资料节点右侧连接',exact:true}),output.getByRole('button',{name:'从展示节点左侧连接',exact:true}),false);
  await drag(material,material.getByRole('button',{name:'从资料节点标题栏右侧连接',exact:true}),output.getByRole('button',{name:'从展示节点标题栏左侧连接',exact:true}),true);
  await expect(page.locator('.connection-path.title-connection:not(.draft)')).toHaveCount(7);
  await page.screenshot({path:info.outputPath('assistant-link-rules-v2.png')});expect(errors).toEqual([]);
});}

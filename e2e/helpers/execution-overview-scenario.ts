import {expect,test} from '@playwright/test';
import {workflowHarness,workflowTask,generated} from '../../tests/helpers/workflow-harness.ts';
import {openEngineBook,configureEngineModel} from './assistant-engine-scenario.ts';
import {exportLifecycleBook,lifecycleRun} from './workflow-artifacts.ts';

async function changedWorkflow(){
 const h=await workflowHarness(()=>generated('已完成的成果'));
 try{
  const source=await h.dispatch<{id:string}>('node.create',{title:'创作要求',body:'原始要求'});
  const names=['全书大纲','结构验收','人物设定','背景设定',...Array.from({length:21},(_,i)=>`第${i+1}章任务`)];
  await h.plan([...names.map((name,i)=>({...workflowTask('stage-'+i,i?['stage-'+(i-1)]:[]),name,inputNodeIds:i?[]:[source.id]})),workflowTask('独立任务')],2);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:4,insert:'更新后的要求',expectedRevision:1});
  await h.dispatch('ai.collaboration.validate@1',{runId:(await h.state()).run!.id});
  return Buffer.from(await(await h.book()).arrayBuffer());
 }finally{await h.stop();}
}

export function executionOverviewScenarios(url:string){
 test('a 25-task recovery presents one primary action, keeps details optional, and reruns only affected work',async({page,context},info)=>{
  test.setTimeout(120000);let calls=0;const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
  await context.route('https://assistant-engine.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});calls++;await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'按新要求完成的成果'},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}});});
  const book=await changedWorkflow(),before=await lifecycleRun(book);
  await openEngineBook(page,url,book);await configureEngineModel(page);
  await page.getByRole('region',{name:'助手卡：全书大纲',exact:true}).locator('.ai-collaboration-card-name').dblclick();
  const ai=page.getByRole('region',{name:'AI 助手',exact:true}),compact=ai.getByRole('region',{name:'人工接管',exact:true});
  await expect(compact).toContainText('25 个任务需要重新执行');
  await expect(compact.getByRole('button',{name:'重跑受影响任务',exact:true})).toHaveCount(1);
  await expect(compact.getByRole('button',{name:'接管并讨论',exact:true})).toBeHidden();
  await expect(compact.getByRole('combobox',{name:'要修改的成果',exact:true})).toBeHidden();
  expect(await compact.innerText()).not.toContain('assistant-card:');expect(calls).toBe(0);
  await ai.screenshot({path:info.outputPath('conversation-recovery-overview.png')});
  await ai.getByRole('button',{name:'助手设置',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'助手设置',exact:true});await dialog.getByRole('button',{name:'执行过程',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'概览',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(dialog.getByText('实际发送内容',{exact:true})).toHaveCount(0);
  await expect(dialog.getByText('整图执行路线与循环',{exact:true})).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'重跑受影响任务',exact:true})).toHaveCount(1);
  await page.setViewportSize({width:390,height:800});
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await dialog.screenshot({path:info.outputPath('settings-execution-overview-narrow.png')});
  await dialog.getByText('其他处理方式',{exact:true}).click();await dialog.getByText('修改已有成果',{exact:true}).click();
  await expect(dialog.getByRole('combobox',{name:'要修改的成果',exact:true})).toBeVisible();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await dialog.getByRole('button',{name:'详细记录',exact:true}).click();await dialog.getByText('并排比较稿件与采用资料',{exact:true}).click();
  await expect(dialog.getByLabel('当前稿片段',{exact:true})).toHaveText('已完成的成果');expect(calls).toBe(0);
  await dialog.getByRole('button',{name:'概览',exact:true}).click();await dialog.getByText('查看受影响任务（25）',{exact:true}).click();
  await expect(dialog.getByRole('region',{name:'改稿影响预览',exact:true}).getByText('全书大纲',{exact:true})).toBeVisible();
  await page.setViewportSize({width:1280,height:900});
  await dialog.getByRole('button',{name:'重跑受影响任务',exact:true}).click();
  await expect(page.getByRole('region',{name:'助手卡：第21章任务',exact:true}).getByRole('status')).toContainText('已完成',{timeout:60000});
  expect(calls).toBe(25);
  await dialog.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
  const after=await lifecycleRun(await exportLifecycleBook(page)),independent=Object.values(before.tasks).find(t=>before.graph.cards.find(c=>c.id===t.cardId)?.name==='独立任务')!;
  expect(after.state).toBe('completed');expect(after.tasks[independent.cardId]).toEqual(independent);expect(errors).toEqual([]);
 });
}

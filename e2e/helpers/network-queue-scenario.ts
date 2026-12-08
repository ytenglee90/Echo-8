import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {StressOracle,type StressFixture} from '../../scripts/lib/assistant-workflow-stress.ts';
import {configureEngineModel,openEngineBook} from './assistant-engine-scenario.ts';
import {exportLifecycleBook,lifecycleRun} from './workflow-artifacts.ts';
import {parseProject} from '../../src/plugins/import-export/codec.ts';
import type {CollaborationLedger} from '../../src/protocols/ai-collaboration-execution.ts';

export function networkQueueScenario(url:string){
  test('a 64-call workflow waits at the minute limit and continues without failure or manual retry',async({page})=>{
    test.setTimeout(90000);await page.clock.install();
    const directory=resolve('artifacts/assistant-workflow-stress'),fixture=JSON.parse(await readFile(resolve(directory,'smoke-fixture.json'),'utf8')) as StressFixture;
    const oracle=new StressOracle(fixture.specs,{delayMs:1});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const content=await oracle.respond(route.request().postDataJSON().messages);return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}});
    });
    await openEngineBook(page,url,await readFile(resolve(directory,'smoke-before.e8')));await configureEngineModel(page);
    await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();await expect.poll(()=>oracle.calls.length,{timeout:60000}).toBe(60);const callsAtMinute=oracle.calls.length;
    await page.clock.fastForward(61000);const final=page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true});await expect(final.getByRole('status')).toContainText('已完成',{timeout:20000});expect(oracle.calls.length).toBe(64);expect(callsAtMinute).toBe(60);
    await final.locator('.ai-collaboration-card-name').dblclick();const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByText('执行设置',{exact:true}).click();await expect(settings).toContainText('当前最多同时执行 4 位助手');await expect(settings).toContainText('超过后排队等待');
  });
 for(const action of ['pause','cancel'] as const)test(`a minute-window ${action} never sends queued requests and settles known unsent usage`,async({page,context})=>{
   test.setTimeout(120000);await page.clock.install();await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));const directory=resolve('artifacts/assistant-workflow-stress'),fixture=JSON.parse(await readFile(resolve(directory,'smoke-fixture.json'),'utf8')) as StressFixture,oracle=new StressOracle(fixture.specs,{delayMs:1});
   await page.route('https://assistant-engine.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});const content=await oracle.respond(route.request().postDataJSON().messages);return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}});});
   await openEngineBook(page,url,await readFile(resolve(directory,'smoke-before.e8')));await configureEngineModel(page);await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();await expect.poll(()=>oracle.calls.length,{timeout:60000}).toBe(60);const root=page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true});
   if(action==='pause')await root.getByRole('button',{name:'暂停协作',exact:true}).click();else{await root.getByRole('status').getByRole('button').click();await page.getByRole('dialog',{name:'助手设置',exact:true}).getByText('其他处理方式',{exact:true}).click();await page.getByRole('button',{name:'停止协作',exact:true}).click();await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'关闭AI 助手',exact:true}).click();}
   await page.clock.fastForward(61000);expect(oracle.calls.length).toBe(60);const bytes=await exportLifecycleBook(page),run=await lifecycleRun(bytes),project=await parseProject(new Blob([new Uint8Array(bytes)])),ledger=project.document.namespaces.aiCollaboration!['execution:'+run.id] as CollaborationLedger;expect(ledger.usedTokens).toBe(12000);expect(ledger.reservedTokens).toBe(0);expect(ledger.pending).toEqual([]);
   if(action==='pause'){expect(Object.values(run.tasks).some(task=>task.status==='failed')).toBe(false);await root.getByRole('button',{name:'继续协作',exact:true}).click();await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成',{timeout:20000});expect(oracle.calls.length).toBe(64);}else expect(run.state).toBe('cancelled');
 });
}

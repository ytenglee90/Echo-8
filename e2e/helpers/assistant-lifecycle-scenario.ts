import {controlWorkflow} from './workflow-controls.ts';
import {expect, test, type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createStressFixture,StressOracle,stressKernel,openBook,stop,verifyStressCompletion,type StressFixture,type StressCall} from '../../scripts/lib/assistant-workflow-stress.ts';
import {configureEngineModel,openEngineBook} from './assistant-engine-scenario.ts';
import {exportLifecycleBook,lifecycleRun} from './workflow-artifacts.ts';

const large=process.env.ECHO8_LIFECYCLE_STRESS==='true';
const fixturePromise=large?(async()=>({...JSON.parse(await readFile('artifacts/assistant-engine-repairs/bulk-fixture.json','utf8')),book:new Uint8Array(await readFile('artifacts/assistant-engine-repairs/超级复杂流程-批量创建.e8'))}) as StressFixture)():createStressFixture({lanes:1,backgroundNodes:100,ordinaryLinks:100,largeCharacters:10000});
export function assistantLifecycleScenario(url:string){
  async function reopenBook(context: BrowserContext, bytes: Buffer, errors: string[]) {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await openEngineBook(page, url, bytes);
    // Closing a tab can resolve before the browser releases its Web Locks.
    // This isolated context has no other open book and reopening must remain passive.
    await expect.poll(() => page.evaluate(async () => {
      const { held } = await navigator.locks.query();
      return held?.some(lock => lock.name?.startsWith('echo8-execution:')) ?? false;
    }), { message: 'The closed page released its workflow lock' }).toBe(false);
    return page;
  }

 test('a complex workflow pauses in flight, saves to a fresh page, retries transport and format failures and completes every output',async({page,context})=>{
   test.setTimeout(large?1200000:180000);const fixture=await fixturePromise;let entered=false,release:()=>void=()=>undefined;
   const oracle=new StressOracle(fixture.specs,{delayMs:1,failOnce:'X02',malformedOnce:'X04',malformedAttempts:2,gate:async call=>{if(call.ref==='L00S2'&&call.ordinal===1){entered=true;await new Promise<void>(resolve=>{release=resolve;});}}});
   const progress=large?setInterval(()=>console.log(JSON.stringify({stage:'browser-lifecycle',calls:oracle.calls.length,active:oracle.active,last:oracle.calls.at(-1)?.ref})),15000):undefined;
   const errors:string[]=[];await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
   await context.route('https://assistant-engine.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});try{const content=await oracle.respond(route.request().postDataJSON().messages);await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}});}catch(error){if(!String(error).includes('STRESS_INJECTED_TRANSPORT_FAILURE'))errors.push(String(error));await route.fulfill({status:500,headers:{'access-control-allow-origin':'*'},json:{error:{message:String(error)}}});}});
   try{
     page.on('pageerror',error=>errors.push(error.message));await openEngineBook(page,url,Buffer.from(fixture.book));await configureEngineModel(page,131072);await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();await expect.poll(()=>entered,{timeout:60000}).toBe(true);
     await controlWorkflow(page,page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true}),'pause');release();await expect.poll(()=>oracle.active).toBe(0);
     await expect(page.getByRole('region',{name:'助手卡：L00S2 处理',exact:true}).locator('[data-execution-status]')).toHaveAttribute('data-execution-status','paused');
     const saved=await exportLifecycleBook(page),held=await lifecycleRun(saved),calls=oracle.calls.length;expect(held.paused).toBe(true);expect(Object.values(held.tasks).some(task=>task.delivery?.held)).toBe(true);
     await page.close();
     page = await reopenBook(context, saved, errors);
     await expect(page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true}).getByRole('status')).toContainText('已暂停');expect(oracle.calls.length).toBe(calls);
     await controlWorkflow(page,page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true}),'resume');
     for(const ref of ['X02','X04']){const button=page.getByRole('button',{name:'重试'+ref+' 处理',exact:true});await expect(button).toBeAttached({timeout:large?900000:60000});await button.evaluate(element=>(element as HTMLButtonElement).click());}
     const expected=large?291:67;await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成',{timeout:large?900000:90000});expect(oracle.calls.length).toBe(expected);
     const bytes=await exportLifecycleBook(page),kernel=await stressKernel(oracle);if(large){const {writeFile,mkdir}=await import('node:fs/promises');await mkdir('artifacts/assistant-workflow-lifecycle',{recursive:true});await writeFile('artifacts/assistant-workflow-lifecycle/超级复杂流程-浏览器暂停重试恢复完成.e8',bytes);}try{await openBook(kernel,new Uint8Array(bytes));const report=await verifyStressCompletion(kernel,fixture,oracle);expect(report.outputs).toBe(fixture.specs.length*4);if(large){const {writeFile}=await import('node:fs/promises');const {createHash}=await import('node:crypto');await writeFile('artifacts/assistant-workflow-lifecycle/browser-report.json',JSON.stringify({version:1,mode:'file-ui-real-transport-deterministic-model',htmlSha256:createHash('sha256').update(await readFile('artifacts/Echo-8.html')).digest('hex'),...report,calls:oracle.calls,pausedSavedReopened:true,retried:['X02','X04']},null,2));}}finally{await stop(kernel);}
     await page.close();
     page = await reopenBook(context, bytes, errors);
     await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成');expect(oracle.calls.length).toBe(expected);expect(errors).toEqual([]);
     if(large){const {writeFile}=await import('node:fs/promises'),file='artifacts/assistant-workflow-lifecycle/browser-report.json';const report=JSON.parse(await readFile(file,'utf8'));await writeFile(file,JSON.stringify({...report,passed:true,reopened:true,errors},null,2));}
   }finally{if(progress)clearInterval(progress);release();}
 });
 test('stopping a complex partial sequence aborts publication and its saved file cannot restart itself',async({page,context})=>{
   test.setTimeout(120000);const fixture:StressFixture=await fixturePromise;let entered=false,release:()=>void=()=>undefined;
   const oracle=new StressOracle(fixture.specs,{delayMs:1,gate:async call=>{if(call.ref==='L00S9'&&call.item===1){entered=true;await new Promise<void>(resolve=>{release=resolve;});}}});
   await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
   await context.route('https://assistant-engine.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});const content=await oracle.respond(route.request().postDataJSON().messages);await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}}).catch(()=>undefined);});
   try{await openEngineBook(page,url,Buffer.from(fixture.book));await configureEngineModel(page,131072);await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();await expect.poll(()=>entered,{timeout:60000}).toBe(true);
     await page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true}).getByRole('status').getByRole('button').click();await page.getByRole('dialog',{name:'助手设置',exact:true}).getByText('其他处理方式',{exact:true}).click();await page.getByRole('button',{name:'停止协作',exact:true}).click();release();await expect.poll(()=>oracle.active).toBe(0);await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'关闭AI 助手',exact:true}).click();
     const bytes=await exportLifecycleBook(page),saved=await lifecycleRun(bytes),count=oracle.calls.length;expect(saved.state).toBe('cancelled');const card=saved.graph.cards.find(card=>card.name==='L00S9 逐份执行')!;expect(saved.tasks[card.id]!.sequence?.completed.length).toBe(1);
     await page.close();
     page = await reopenBook(context, bytes, errors);
     expect((await lifecycleRun(await exportLifecycleBook(page))).state).toBe('cancelled');expect(oracle.calls.length).toBe(count);expect(errors).toEqual([]);
   }finally{release();}
 });
 test('saving an in-flight sequential item preserves its first output and requires explicit retry after a fresh page',async({page,context})=>{
   test.setTimeout(180000);const fixture=await fixturePromise;let entered:StressCall|undefined,release:()=>void=()=>undefined;
   const oracle=new StressOracle(fixture.specs,{delayMs:150,gate:async call=>{if(call.ref==='L00S9'&&call.item===1&&!entered){entered=call;await new Promise<void>(resolve=>{release=resolve;});}}});const errors:string[]=[];
   await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));page.on('pageerror',error=>errors.push(error.message));
   await context.route('https://assistant-engine.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});const content=await oracle.respond(route.request().postDataJSON().messages);await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}}).catch(()=>undefined);});
   try{
     await openEngineBook(page,url,Buffer.from(fixture.book));await configureEngineModel(page,131072);await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();await expect.poll(()=>!!entered,{timeout:60000}).toBe(true);await controlWorkflow(page,page.getByRole('region',{name:'助手卡：L00S0 处理',exact:true}),'pause');
     const bytes=await exportLifecycleBook(page),saved=await lifecycleRun(bytes),card=saved.graph.cards.find(card=>card.name==='L00S9 逐份执行')!,first=saved.tasks[card.id]!.sequence!.completed;expect(first.length).toBe(1);expect(saved.tasks[card.id]!.delivery).toBeUndefined();entered!.injected='interrupted-save';const count=oracle.calls.length;
     const closing=page.close();release();await closing;await expect.poll(()=>oracle.active).toBe(0);
     page = await reopenBook(context, bytes, errors);
     const retry=page.getByRole('button',{name:'重试L00S9 逐份执行',exact:true});await expect(retry).toBeAttached();expect(oracle.calls.length).toBe(count);
     const recovered=await lifecycleRun(await exportLifecycleBook(page));expect(recovered.paused).toBe(true);expect(recovered.tasks[card.id]!.status).toBe('failed');expect(recovered.tasks[card.id]!.sequence!.completed).toEqual(first);await retry.evaluate(element=>(element as HTMLButtonElement).click());
     await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成',{timeout:90000});expect(oracle.calls.length).toBe(65);const completed=await exportLifecycleBook(page),kernel=await stressKernel(oracle);try{await openBook(kernel,new Uint8Array(completed));expect((await verifyStressCompletion(kernel,fixture,oracle)).outputs).toBe(120);}finally{await stop(kernel);}expect(errors).toEqual([]);
   }finally{release();}
 });
}

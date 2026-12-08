/** Full-sized black-box file:// check: import, configure, run, download and reopen. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {StressOracle,stressKernel,openBook,stop,verifyStressCompletion,hash,type StressFixture} from './lib/assistant-workflow-stress.ts';
import {configureEngineModel,openEngineBook} from '../e2e/helpers/assistant-engine-scenario.ts';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';

const fixtureDirectory=resolve('artifacts/assistant-workflow-stress'),directory=resolve(process.argv.find(a=>a.startsWith('--output='))?.slice(9)??fixtureDirectory),small=process.argv.includes('--small');
await mkdir(directory,{recursive:true});
const fixture=JSON.parse(await readFile(resolve(process.argv.find(a=>a.startsWith('--fixture='))?.slice(10)??resolve(fixtureDirectory,small?'smoke-fixture.json':'fixture.json')),'utf8')) as StressFixture;
fixture.book=new Uint8Array(await readFile(resolve(process.argv.find(a=>a.startsWith('--book='))?.slice(7)??resolve(fixtureDirectory,small?'smoke-before.e8':'超级复杂流程-运行前.e8'))));
// Exercise the real 60/minute network admission limit instead of disabling it.
let nextResponseAt=Date.now();
const oracle=new StressOracle(fixture.specs,{delayMs:20,...process.argv.includes('--unpaced')?{}:{gate:async()=>{const at=Math.max(Date.now(),nextResponseAt);nextResponseAt=at+1300;await new Promise(r=>setTimeout(r,Math.max(0,at-Date.now())));}}}),errors:string[]=[],external:string[]=[];
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
await context.addInitScript(()=>{const original=IDBTransaction.prototype.objectStore;IDBTransaction.prototype.objectStore=function(name){try{return original.call(this,name);}catch(error){console.error('STRESS_IDB_OBJECT_STORE_FAILURE '+(error instanceof Error?error.stack:String(error)));throw error;}};});
const page=await context.newPage();page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
page.on('crash',()=>errors.push('Chromium renderer crashed'));
page.on('framenavigated',frame=>{if(frame===page.mainFrame())console.log(JSON.stringify({stage:'navigation',url:frame.url()}));});
page.on('console',message=>{if(message.type()==='error'){if(message.text().startsWith('STRESS_IDB_OBJECT_STORE_FAILURE'))errors.push('IndexedDB operation failed during full workflow');console.log(JSON.stringify({stage:'console-error',text:message.text().slice(0,2000)}));}});
const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
const metrics:Array<Record<string,unknown>>=[];let sampling=false;
const sampler=setInterval(()=>{if(sampling)return;sampling=true;void cdp.send('Performance.getMetrics').then(data=>{const keep=new Set(['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','TaskDuration']);const entry={at:Date.now(),calls:oracle.calls.length,metrics:data.metrics.filter((m:{name:string})=>keep.has(m.name))};metrics.push(entry);console.log(JSON.stringify({stage:'metrics',...entry}));}).catch(error=>console.log(JSON.stringify({stage:'metrics-error',error:String(error)}))).finally(()=>{sampling=false;});},15000);
page.on('request',r=>{if(/^https?:/u.test(r.url())&&!r.url().startsWith('https://assistant-engine.test/'))external.push(r.url());});
await page.route('https://assistant-engine.test/**',async route=>{
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});return;}
  try{const content=await oracle.respond(route.request().postDataJSON().messages);await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:100}}});}
  catch(error){errors.push(String(error));await route.fulfill({status:500,headers:{'access-control-allow-origin':'*'},json:{error:{message:String(error)}}});}
});
const start=Date.now();
const htmlSha256=hash(await readFile(resolve('artifacts/Echo-8.html'),'utf8'));
const progress=setInterval(()=>console.log(JSON.stringify({stage:'browser',calls:oracle.calls.length,active:oracle.active,last:oracle.calls.at(-1)?.ref,elapsedMs:Date.now()-start,errors:errors.slice(-1)})),10000);
try{
  const url=pathToFileURL(resolve('artifacts/Echo-8.html')).href;
  await openEngineBook(page,url,Buffer.from(fixture.book));await configureEngineModel(page,131072);
  await page.screenshot({path:resolve(directory,'browser-before.png')});
  await page.getByRole('button',{name:'运行L00S0 处理流程',exact:true}).click();
  const end=Date.now()+1200000,expected=fixture.specs.length===100?288:64;let lastCount=0,lastChange=Date.now();
  while(oracle.calls.length<expected&&Date.now()<end){assert.equal(errors.length,0,errors.join('\n'));if(oracle.calls.length!==lastCount){lastCount=oracle.calls.length;lastChange=Date.now();}if(oracle.active===0&&Date.now()-lastChange>120000)break;await new Promise(r=>setTimeout(r,1000));}
  if(oracle.calls.length===expected)await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成',{timeout:60000});
  if(oracle.calls.length!==expected){
    const paused=new Promise<unknown>(resolve=>cdp.once('Debugger.paused',resolve));await cdp.send('Debugger.enable');await cdp.send('Debugger.pause');
    await writeFile(resolve(directory,'stalled-stack.json'),JSON.stringify(await Promise.race([paused,new Promise(r=>setTimeout(()=>r({timeout:true}),5000))]),null,2));await cdp.send('Debugger.resume').catch(()=>undefined);
    await writeFile(resolve(directory,'stalled-targets.json'),JSON.stringify(await cdp.send('Target.getTargets'),null,2));
  }
  const visible=await page.locator('body').innerText({timeout:10000});assert(!visible.includes('会话恢复更新失败'),'Recovery storage failed during the workflow');
  await writeFile(resolve(directory,'browser-visible.txt'),visible);await page.screenshot({path:resolve(directory,'browser-before-export.png'),timeout:10000});
  await page.getByRole('button',{name:'命令面板',exact:true}).click();const palette=page.getByRole('dialog',{name:'命令面板',exact:true});await palette.getByRole('textbox',{name:'搜索命令'}).fill('另存本地副本');
  const downloadPromise=page.waitForEvent('download',{timeout:60000});await palette.getByRole('option',{name:/^另存本地副本/u}).click();const download=await downloadPromise;const stream=await download.createReadStream();const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));const bytes=Buffer.concat(chunks);
  await writeFile(resolve(directory,small?'smoke-browser-candidate.e8':'超级复杂流程-浏览器导出现场.e8'),bytes);
  const snapshot=await parseProject(new Blob([bytes]));const ns=snapshot.document.namespaces.aiCollaboration!;const run=ns['run:'+ns.latestRunId] as import('../src/protocols/ai-collaboration.ts').CollaborationRun;
  console.log(JSON.stringify({stage:'browser-export',calls:oracle.calls.length,expected,runState:run.state,paused:run.paused,failures:Object.values(run.tasks).filter(t=>t.status==='failed').map(t=>({ref:run.graph.cards.find(c=>c.id===t.cardId)?.name,error:t.error}))}));
  assert.equal(oracle.calls.length,expected,'Browser workflow did not reach final invocation');
  const kernel=await stressKernel(oracle);let report;
  try{await openBook(kernel,new Uint8Array(bytes));report=await verifyStressCompletion(kernel,fixture,oracle);}finally{await stop(kernel);}
  await writeFile(resolve(directory,small?'smoke-browser-after.e8':'超级复杂流程-浏览器运行完成.e8'),bytes);
  const project=await parseProject(new Blob([bytes]));assert.equal(project.document.namespaces.aiCollaboration?.latestRunId,report.ledger!.runId);
  await page.screenshot({path:resolve(directory,'browser-after.png')});
  // Reopen the UI-exported artifact in a fresh page, with the same personal model setup.
  const reopened=await context.newPage();reopened.on('pageerror',e=>errors.push(e.message));await openEngineBook(reopened,url,bytes);await waitForCanvasCommands(reopened);
  await reopened.screenshot({path:resolve(directory,'browser-reopened.png')});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(resolve(directory,small?'smoke-browser-report.json':'browser-report.json'),JSON.stringify({version:1,browser:'Chromium',htmlSha256,mode:'file://; deterministic HTTP model responses; real UI and transport',elapsedMs:Date.now()-start,exportedBytes:bytes.length,reopened:true,errors,externalRequests:external,...report,calls:oracle.calls},null,2));
  console.log(JSON.stringify({passed:true,cards:report.cards,outputs:report.outputs,nodes:report.nodes,calls:oracle.calls.length,maxConcurrentCalls:oracle.maxActive,elapsedMs:Date.now()-start,reopened:true}));
}catch(error){await writeFile(resolve(directory,'browser-failure.json'),JSON.stringify({version:1,error:String(error),calls:oracle.calls,errors,external},null,2));await page.screenshot({path:resolve(directory,'browser-failure.png'),timeout:10000}).catch(()=>undefined);await writeFile(resolve(directory,'browser-failure-visible.txt'),await page.locator('body').innerText({timeout:10000}).catch(()=>''));throw error;
}finally{clearInterval(progress);clearInterval(sampler);await writeFile(resolve(directory,'metrics.json'),JSON.stringify(metrics,null,2));await context.close();await browser.close();}

import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
import {exportLifecycleBook,lifecycleRun} from '../e2e/helpers/workflow-artifacts.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const output=resolve(option('output','artifacts/debug/writing-quality-browser'));await mkdir(output,{recursive:true});
const bytes=await readFile(resolve(option('book','artifacts/debug/writing-quality-2026-12-03/chapters-flash-diagnostic/连续三章-第二章人工修改后续跑.e8'))),before=await lifecycleRun(bytes),source=await parseProject(new Blob([new Uint8Array(bytes)]));
const expectedCards=Number(option('cards','12'));assert.equal(before.state,'completed');assert.equal(before.graph.cards.length,expectedCards);
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});let externalRequests=0;const errors:string[]=[];
await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
await context.route(/^https?:/u,route=>{externalRequests++;return route.abort();});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'真实模型连续章节.e8',mimeType:'application/octet-stream',buffer:bytes});await waitForCanvasCommands(page);
 await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(expectedCards);for(const card of before.graph.cards)await expect(page.getByRole('region',{name:'助手卡：'+card.name,exact:true}).getByRole('status')).toContainText('已完成');
 const exported=await exportLifecycleBook(page),after=await lifecycleRun(exported),restored=await parseProject(new Blob([new Uint8Array(exported)]));assert.deepEqual(after.tasks,before.tasks);assert.equal(after.state,'completed');
 const textOwners=Object.keys(source.document.namespaces).filter(key=>/text|content/iu.test(key));assert(textOwners.length>0);for(const key of textOwners)assert.deepEqual(restored.document.namespaces[key],source.document.namespaces[key]);
 assert.equal(externalRequests,0);assert.deepEqual(errors,[]);await page.screenshot({path:join(output,'连续章节与状态交接.png')});await writeFile(join(output,'再次导出.e8'),exported);
 const html=await readFile('artifacts/Echo-8.html'),report={version:1,passed:true,cards:expectedCards,preservedTasks:true,preservedTextNamespaces:textOwners,externalRequests,errors,htmlBytes:html.length,htmlSha256:createHash('sha256').update(html).digest('hex')};await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report)+'\n');
}finally{await context.close();await browser.close();}

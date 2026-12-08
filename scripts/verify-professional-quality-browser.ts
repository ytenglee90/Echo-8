/** File-mode reopening of the real-model result; no model or other HTTP requests are allowed. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
import {exportLifecycleBook,lifecycleRun} from '../e2e/helpers/workflow-artifacts.ts';
import {MANUAL_CREATIVE_LINE} from '../tests/fixtures/professional-quality-cases.ts';

const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const input=resolve(option('input','artifacts/debug/professional-live-mixed-repair-01/创作协作-质检修订完成.e8')),output=resolve(option('output','artifacts/debug/professional-quality-book-browser'));await mkdir(output,{recursive:true});
const bytes=await readFile(input),before=await lifecycleRun(bytes),html=await readFile('artifacts/Echo-8.html'),errors:string[]=[];let externalRequests=0;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
await context.route(/^https?:/u,route=>{externalRequests++;return route.abort();});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'专业角色-真实模型成果.e8',mimeType:'application/octet-stream',buffer:bytes});await waitForCanvasCommands(page);
  await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(7);for(const card of before.graph.cards)await expect(page.getByRole('region',{name:'助手卡：'+card.name,exact:true}).getByRole('status')).toContainText('已完成');
  await page.getByRole('region',{name:'助手卡：表达修订',exact:true}).locator('.ai-collaboration-card-name').dblclick();const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
  await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByText('成果修订目录',{exact:true}).click();await settings.getByRole('button',{name:'查看当时原文',exact:true}).first().click();await expect(settings.getByLabel('历史成果原文片段')).toContainText(MANUAL_CREATIVE_LINE);await settings.screenshot({path:join(output,'locked-prose-history.png')});
  await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
  const again=await exportLifecycleBook(page),after=await lifecycleRun(again);assert.equal(after.state,'completed');assert.deepEqual(after.tasks,before.tasks);assert.deepEqual(after.loops,before.loops);assert.equal(externalRequests,0);assert.deepEqual(errors,[]);
  await writeFile(join(output,'真实模型成果-界面再次导出.e8'),again);await page.screenshot({path:join(output,'workflow-reopened.png')});
  const report={version:1,passed:true,cards:7,loops:Object.keys(after.loops??{}).length,preservedTasks:true,preservedLoops:true,externalRequests,errors,htmlBytes:html.length,htmlSha256:createHash('sha256').update(html).digest('hex')};await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report)+'\n');
}finally{await context.close();await browser.close();}

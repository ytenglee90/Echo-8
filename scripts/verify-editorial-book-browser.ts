/** Real UI reopen of the live-model acceptance artifact; makes no model calls. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
import {exportLifecycleBook,lifecycleRun} from '../e2e/helpers/workflow-artifacts.ts';
import {roles,editorialSkills} from '../tests/fixtures/editorial-workflow.ts';
const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const input=resolve(option('input','artifacts/debug/editorial-live-final')),output=resolve(option('output','artifacts/debug/editorial-book-browser'));await mkdir(output,{recursive:true});
const html=await readFile('artifacts/Echo-8.html'),htmlSha256=createHash('sha256').update(html).digest('hex'),book=await readFile(join(input,'真实文本流程-验收完成.e8')),before=await lifecycleRun(book),errors:string[]=[],external:string[]=[];
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/u.test(r.url()))external.push(r.url());});
try{
 await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();let ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();let settings=page.getByRole('dialog',{name:'助手设置',exact:true});
 for(const role of roles){await settings.getByLabel('技能文件上传').setInputFiles(join(input,role+'.zip'));const bundle=editorialSkills()[role],name=/display-name:\s*(.+)/u.exec(bundle.markdown)![1]!.replace(/^['"]|['"]$/gu,'').trim();await expect(settings.getByRole('checkbox',{name,exact:true})).toBeVisible();}
 await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await page.getByRole('button',{name:'返回首页',exact:true}).click();await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'真实文本流程.e8',mimeType:'application/octet-stream',buffer:book});await waitForCanvasCommands(page);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(6);await page.getByRole('region',{name:'助手卡：对外说明稿',exact:true}).locator('.ai-collaboration-card-name').dblclick();ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();settings=page.getByRole('dialog',{name:'助手设置',exact:true});
 await settings.getByRole('button',{name:'执行过程',exact:true}).click();await settings.getByText('成果修订目录',{exact:true}).click();await expect(settings).toContainText('采用人工修订');await settings.getByRole('button',{name:'查看当时原文',exact:true}).first().click();await expect(settings.getByLabel('历史成果原文片段')).toContainText('不等于模型内容质量保证');await settings.screenshot({path:join(output,'live-artifact-history.png')});await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
 for(const name of ['资料核对','更新说明初稿','事实与表达审查','短口播稿','对外说明稿','交付打包'])await expect(page.getByRole('region',{name:'助手卡：'+name,exact:true}).getByRole('status')).toContainText('已完成');
 const exported=await exportLifecycleBook(page),after=await lifecycleRun(exported);assert.equal(after.id,before.id);assert.equal(after.state,'completed');assert.deepEqual(after.tasks,before.tasks);await writeFile(join(output,'真实文本流程-界面再次导出.e8'),exported);await page.screenshot({path:join(output,'live-workflow-reopened.png')});assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await writeFile(join(output,'report.json'),JSON.stringify({version:1,passed:true,htmlSha256,cards:6,completed:true,runId:after.id,preservedTasks:true,skillImports:6,modelCalls:0,errors,externalRequests:external},null,2));console.log(JSON.stringify({passed:true,htmlSha256,cards:6,modelCalls:0,output}));
}catch(error){await writeFile(join(output,'failure-book.e8'),await exportLifecycleBook(page));await writeFile(join(output,'failure-visible.txt'),await page.locator('body').innerText());await page.screenshot({path:join(output,'failure.png')});throw error;}finally{await context.close();await browser.close();}

/** Read-only UI acceptance of the final completed book; does not claim a browser execution pass. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {openEngineBook} from '../e2e/helpers/assistant-engine-scenario.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import {hash} from './lib/assistant-workflow-stress.ts';

const directory=resolve('artifacts/assistant-workflow-stress'),bytes=await readFile(resolve(directory,'超级复杂流程-运行完成.e8'));
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1600,height:1100},acceptDownloads:true});
await context.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
const page=await context.newPage(),errors:string[]=[],external:string[]=[];
page.on('pageerror',e=>errors.push(e.message));page.on('crash',()=>errors.push('renderer crashed'));page.on('request',r=>{if(/^https?:/u.test(r.url()))external.push(r.url());});
try{
  await openEngineBook(page,pathToFileURL(resolve('artifacts/Echo-8.html')).href,bytes);
  await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(100);
  await expect(page.getByRole('region',{name:'助手卡：X19 逐份执行',exact:true}).getByRole('status')).toContainText('已完成');
  await page.screenshot({path:resolve(directory,'completed-book-opened.png')});
  await page.getByRole('button',{name:'命令面板',exact:true}).click();const palette=page.getByRole('dialog',{name:'命令面板',exact:true});await palette.getByRole('textbox',{name:'搜索命令'}).fill('另存本地副本');const downloading=page.waitForEvent('download',{timeout:60000});await palette.getByRole('option',{name:/^另存本地副本/u}).click();
  const download=await downloading,stream=await download.createReadStream(),chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));const exported=Buffer.concat(chunks);
  const before=await parseProject(new Blob([bytes])),after=await parseProject(new Blob([exported]));
  const ns=before.document.namespaces.aiCollaboration!,id=ns.latestRunId as string;assert.deepEqual(after.document.namespaces.aiCollaboration!['run:'+id],ns['run:'+id]);assert.deepEqual(after.document.namespaces.textContentChunk,before.document.namespaces.textContentChunk);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const report={version:1,mode:'completed-book open and export only; not a full browser execution pass',cards:100,completedFinalSequence:true,documentTextUnchanged:true,runUnchanged:true,exportedBytes:exported.length,htmlSha256:hash(await readFile(resolve('artifacts/Echo-8.html'),'utf8')),errors,external};await writeFile(resolve(directory,'artifact-ui-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await context.close();await browser.close();}

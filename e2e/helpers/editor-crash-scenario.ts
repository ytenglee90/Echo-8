import { expect, test, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { parseProject } from '../../src/plugins/import-export/codec.ts';

const draft='已保存原文，保留的输入😀e\u0301';

async function buffers(page:Page) {
  return page.evaluate(()=>new Promise<Array<{key:string;token:string;value:{body:string}}>>((resolve,reject)=>{
    const request=indexedDB.open('infinite-canvas-framework');
    request.onsuccess=()=>{const database=request.result,tx=database.transaction('buffers'),read=tx.objectStore('buffers').getAll();tx.oncomplete=()=>{database.close();resolve(read.result.filter(record=>record.owner==='editor'&&record.format==='editor.input@1'));};tx.onabort=()=>{database.close();reject(tx.error);};};
    request.onerror=()=>reject(request.error);
  }));
}

async function crash(page:Page,url:string,recover=true) {
  const context=page.context(),browser=context.browser();
  if(!browser)throw Error('Crash validation requires its dedicated Chromium instance');
  expect(browser.contexts()).toHaveLength(1);expect(context.pages()).toHaveLength(1);
  const session=await browser.newBrowserCDPSession();
  const {processInfo}=await session.send('SystemInfo.getProcessInfo');
  const renderers=processInfo.filter(process=>process.type==='renderer');
  expect(renderers.length).toBeGreaterThan(0);
  const crashed=page.waitForEvent('crash');
  for(const renderer of renderers){
    expect(Number.isSafeInteger(renderer.id)&&renderer.id>0&&renderer.id!==process.pid).toBe(true);
    process.kill(renderer.id,'SIGKILL');
  }
  await crashed;await session.detach();await page.close();
  const next=await context.newPage();await next.goto(url);
  if(recover){
    await expect(next.getByRole('dialog',{name:'发现未提交输入',exact:true})).toBeVisible();
    expect((await buffers(next)).map(record=>record.value.body)).toContain(draft);
  }else await expect(next.getByRole('dialog',{name:'发现未提交输入',exact:true})).toHaveCount(0);
  return next;
}

export function editorCrashScenarios(url:string,freshSession=false) {
  test('real Chromium renderer crashes preserve exact uncommitted input through a second crash and a confirmed native file write',async({playwright},info)=>{
    test.setTimeout(60_000);
    const browser=await playwright.chromium.launch();
    const context=await browser.newContext({baseURL:info.project.use.baseURL,permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();
    try{
    await page.addInitScript(()=>{
      Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
      const clone=window.structuredClone.bind(window);
      window.structuredClone=((value:unknown,options?:StructuredSerializeOptions)=>{
        if(Reflect.get(window,'__failEditorDraft')&&value&&typeof value==='object'&&'text' in value&&typeof value.text==='string'&&value.text.includes('保留的输入')){
          Reflect.set(window,'__failEditorDraft',false);throw new DOMException('模拟正文提交失败','QuotaExceededError');
        }
        return clone(value,options);
      }) as typeof window.structuredClone;
    });
    await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
    await page.getByRole('button',{name:'新建文本',exact:true}).click();
    await page.locator('.text-node-card').getByRole('paragraph').dblclick({position:{x:60,y:60}});
    await page.locator('.editor-writing-area').fill('已保存原文');
    await expect(page.locator('.text-node-card').getByRole('paragraph')).toHaveText('已保存原文');
    await page.evaluate(()=>Reflect.set(window,'__failEditorDraft',true));
    await page.locator('.editor-writing-area').fill(draft);
    await expect(page.getByRole('group',{name:'恢复未保存输入'})).toBeVisible();
    await expect.poll(async()=>(await buffers(page)).some(record=>record.value.body===draft)).toBe(true);
    await expect(page.getByText('未提交输入已保存在本机',{exact:true})).toBeVisible();
    let current=await crash(page,url);
    await current.getByRole('button',{name:freshSession?'恢复为新文本':'恢复到原节点',exact:true}).click();
    await expect(current.locator('.editor-writing-area')).toHaveText(draft);
    if(freshSession){
      expect((await buffers(current)).some(record=>record.value.body===draft)).toBe(true);
      current=await crash(current,url);
      await current.getByRole('button',{name:'恢复为新文本',exact:true}).click();
    }else{
      await expect.poll(async()=>(await buffers(current)).length).toBe(0);
      current=await crash(current,url,false);
      await current.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
      await expect(current.locator('.text-node-card').getByRole('paragraph')).toHaveText(draft);
      await current.locator('.text-node-card').getByRole('paragraph').dblclick({position:{x:60,y:60}});
    }
    await expect(current.locator('.editor-writing-area')).toHaveText(draft);
    await expect(current.locator('.text-node-card')).toHaveCount(1);
    const output=info.outputPath('recovered-current.e8');
    let written=false;
    await current.exposeFunction('__writeRecoveredBook',async(bytes:number[])=>{await writeFile(output,new Uint8Array(bytes));written=true;});
    await current.evaluate(()=>{
      Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:async()=>({name:'recovered-current.e8',kind:'file',createWritable:async()=>{
        const parts:BlobPart[]=[];
        return {write:async(value:Blob)=>{parts.push(value);},close:async()=>{await (Reflect.get(window,'__writeRecoveredBook') as (bytes:number[])=>Promise<void>)(Array.from(new Uint8Array(await new Blob(parts).arrayBuffer())));},abort:async()=>undefined};
      }})});
    });
    await current.keyboard.press('Control+s');
    await expect.poll(()=>written).toBe(true);
    await expect.poll(async()=>(await buffers(current)).length).toBe(0);
    const saved=await parseProject(new Blob([await readFile(output)]));
    const node=Object.values(saved.document.namespaces.textNode).find(value=>(value as {placement?:string}).placement!=='system') as {contentId:string};
    const content=saved.document.namespaces.textContent[node.contentId] as {chunkIds:string[]};
    expect(content.chunkIds.map(id=>(saved.document.namespaces.textContentChunk[id] as {text:string}).text).join('')).toBe(draft);
    await current.locator('.editor-writing-area').focus();await current.keyboard.press('Control+z');
    if(freshSession)await expect(current.locator('.text-node-card')).toHaveCount(0);
    else await expect(current.locator('.editor-writing-area')).toHaveText('已保存原文');
    await current.keyboard.press('Control+y');await expect(current.locator('.text-node-card')).toHaveCount(1);
    await current.close();
    }finally{await browser.close();}
  });
}

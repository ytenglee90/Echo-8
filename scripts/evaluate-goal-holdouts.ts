/** Frozen single-goal evaluation through Chromium UI, real SSE and saved .e8 state. */
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { chromium, expect, type Page } from '@playwright/test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { serializeProject, parseProject } from '../src/plugins/import-export/codec.ts';
import { isTitleConnection, type ConnectionRecord } from '../src/protocols/connections.ts';
import type { GroupRecord } from '../src/protocols/groups.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { AISessionRecord } from '../src/protocols/ai.ts';
import type { TextNodeRecord } from '../src/plugins/text-node/operations.ts';
import type { TextContentRecord, TextContentChunkRecord } from '../src/plugins/text-node/content-storage.ts';
import { openModelSettings } from '../e2e/helpers/model-settings.ts';
import { waitForCanvasCommands } from '../e2e/helpers/canvas-ready.ts';
import { GOAL_HOLDOUTS, gradeGoalHoldout, type GoalHoldout, type GoalObservation } from '../tests/fixtures/agent-goal-holdout.ts';

const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const rubricHash=createHash('sha256').update(JSON.stringify(GOAL_HOLDOUTS)).digest('hex');
if(!process.argv.includes('--live'))console.log(JSON.stringify({mode:'list-only',cases:GOAL_HOLDOUTS.length,rubricHash},null,2));
else {
  const output=resolve(option('output','local-data/goal-holdouts-first.json'));await mkdir(dirname(output),{recursive:true});
  if(await access(output).then(()=>true,()=>false))throw new Error('Preserve the existing run; choose a new output path');
  const config=(await readFile(option('config','artifacts/Echo-8-AI-个人配置.txt'),'utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n');
  const blocks=[...config.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
  const profiles=blocks.flatMap((item,i)=>item[1]!=='模型连接'?[]:[Object.fromEntries(config.slice(item.index!+item[0].length,blocks[i+1]?.index??config.length).split('\n').flatMap(line=>{const m=/^([^：]+)：(.*)$/u.exec(line);return m?[[m[1]!.trim(),m[2]!.trim()]]:[];}))]);
  const profile=profiles[Number(option('profile','2'))];if(!profile||profile['接口格式']==='Google Gemini 原生')throw new Error('Select an OpenAI-compatible model; Gemini is excluded');
  const secret=profile['当前平台 KEY']??'';const secrets=profiles.map(p=>p['当前平台 KEY']).filter(Boolean) as string[];
  const report:{version:number;mode:string;model:string|undefined;rubricHash:string;cases:Array<Record<string,unknown>>;requests:Array<Record<string,unknown>>;errors:string[];caveats:string[]}={version:1,mode:'chromium-single-goal-real-streaming',model:profile['模型名称'],rubricHash,cases:[],requests:[],errors:[],caveats:['One original user message per isolated synthetic book; no corrective user hints.','Harness accepts the existing product review, at most three plans; it never supplies missing actions.','All expected values and scoring remain outside model context.','First-run evidence is immutable; subsequent tuning uses a separate report.','No matched Codex or Claude benchmark was run.']};
  let active='';const controllers=new Set<AbortController>();
  const flush=async()=>{let text=JSON.stringify(report,null,2);for(const key of secrets)text=text.replaceAll(key,'[REDACTED]');await writeFile(output,text);};
  await writeFile(output,JSON.stringify(report),{flag:'wx'});
  const server=createServer(async(req,res)=>{
    res.setHeader('access-control-allow-origin','*');res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','POST, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204).end();return;}if(req.method!=='POST'||req.url!=='/v1/chat/completions'){res.writeHead(404).end();return;}
    const controller=new AbortController();controllers.add(controller);res.on('close',()=>controller.abort());
    const record:Record<string,unknown>={case:active,startedAt:Date.now()};report.requests.push(record);
    try {
      let body='';for await(const chunk of req){body+=String(chunk);if(body.length>2_000_000)throw new Error('Request bound');}
      const request=JSON.parse(body);const inspected=structuredClone(request);for(const message of inspected.messages??[])delete message.reasoning_content;record.request=inspected;record.stream=request.stream===true;
      const upstream=await fetch(profile['完整接口地址']!,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+secret},body,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60_000)])});
      record.status=upstream.status;res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')??'application/json'});
      const chunks:Uint8Array[]=[];let size=0;if(upstream.body){const reader=upstream.body.getReader();try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>8*1024*1024)throw new Error('Response bound');chunks.push(next.value);res.write(next.value);}}finally{reader.releaseLock();}}
      const raw=Buffer.concat(chunks).toString('utf8');
      if(request.stream){const content:string[]=[];const calls:unknown[]=[];for(const line of raw.split('\n'))if(line.startsWith('data:')&&!line.includes('[DONE]')){try{const delta=JSON.parse(line.slice(5)).choices?.[0]?.delta;if(delta?.content)content.push(delta.content);if(delta?.tool_calls)calls.push(delta.tool_calls);}catch{/* Partial line is diagnosed by the real provider parser. */}}record.result={content:content.join(''),tools:calls};}
      else{try{const data=JSON.parse(raw);if(!upstream.ok)record.providerError=data.error?.message;record.result={choices:data.choices?.map((c:{message?:{content?:unknown;tool_calls?:unknown}})=>({content:c.message?.content,tools:c.message?.tool_calls}))};}catch{record.unreadable=true;}}
      res.end();
    }catch(error){record.error=error instanceof Error?error.message:'Relay failed';if(!res.headersSent)res.writeHead(502,{'content-type':'application/json'});res.end('{"error":{"message":"relay interrupted"}}');}
    finally{record.finishedAt=Date.now();controllers.delete(controller);}
  });
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));const address=server.address();if(!address||typeof address==='string')throw new Error('Relay unavailable');
  const relayPort=address.port;
  const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(20_000);
  page.on('pageerror',e=>report.errors.push(e.message));await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
  const url=option('url',pathToFileURL(resolve('artifacts/Echo-8.html')).href);
  const ai=()=>page.getByRole('region',{name:'AI 助手',exact:true});
  async function palette(name:string){await page.getByRole('button',{name:'命令面板',exact:true}).click();const dialog=page.getByRole('dialog',{name:'命令面板'});await dialog.getByRole('textbox',{name:'搜索命令'}).fill(name);await dialog.getByRole('option',{name:new RegExp('^'+name,'u')}).first().click();}
  async function snapshot(){const control=page.getByRole('region',{name:'画布控制',exact:true});if(await control.isVisible())await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();if(await ai().isVisible())await ai().getByRole('button',{name:'关闭AI 助手'}).click();await page.keyboard.press('Escape');const pending=page.waitForEvent('download');await palette('另存本地副本');const stream=await(await pending).createReadStream();const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(Buffer.from(chunk));return parseProject(new Blob([Buffer.concat(chunks)]));}
  async function openAI(){if(!await ai().isVisible())await page.getByRole('button',{name:/^打开 AI 助手/u}).click();await ai().getByRole('button',{name:'AI 对话',exact:true}).click();}
  async function seed(task:GoalHoldout){
    const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createGroupsPlugin(),createConnectionsPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();
    try {const initial=await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');if(initial.length){await kernel.router.dispatch('selection.set',{ids:initial.map(n=>n.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');}
      const ids=new Map<string,string>();for(const n of task.nodes){const result=await kernel.router.dispatch<{id:string}>('node.create',n,'core.test');ids.set(n.title,result.id);}
      if(task.initialEdge){const e=task.initialEdge;await kernel.router.dispatch('connection.create',{from:{nodeId:ids.get(e.from),side:e.line==='dashed'?'title':'right'},to:{nodeId:ids.get(e.to),side:e.line==='dashed'?'title':'left'},label:e.label},'core.test');}
      return Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
    }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
  }
  function observation(project:Awaited<ReturnType<typeof parseProject>>,answer:string):GoalObservation{
    const ns=project.document.namespaces;
    const nodes=(Object.values(ns.textNode??{}) as TextNodeRecord[]).map(n=>{const r=ns.textContent?.[n.contentId] as TextContentRecord;const body=r?.chunkIds?.map(id=>(ns.textContentChunk?.[id] as TextContentChunkRecord)?.text??'').join('')??r?.chunks?.join('')??'';return {...n,body};});
    return {nodes,groups:Object.values(ns.groups??{}) as GroupRecord[],edges:(Object.values(ns.connections??{}) as ConnectionRecord[]).map(e=>({from:e.from.nodeId,to:e.to.nodeId,line:isTitleConnection(e)?'dashed':'solid',label:e.label??''})),answer};
  }
  async function configure(page:Page){await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('模型',{exact:true}).fill(profile['模型名称']!);await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill(`http://127.0.0.1:${relayPort}/v1/chat/completions`);await provider.getByText('高级选项',{exact:true}).click();await provider.locator('label').filter({hasText:'认证方式'}).locator('select').selectOption('none');await provider.getByLabel('模型上下文上限（token）',{exact:true}).fill('24000');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await expect(provider.getByText('当前连接已就绪',{exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();await openAI();}
  try {
    const selected=GOAL_HOLDOUTS.filter(c=>!option('ids','')||option('ids','').split(',').includes(c.id)).slice(0,Number(option('limit','30')));
    for(const [index,task] of selected.entries()){
      active=task.id;const startedAt=Date.now();const requestStart=report.requests.length;let answer='';let reviews=0;
      const entry:Record<string,unknown>={id:task.id,category:task.category,prompt:task.prompt,startedAt};report.cases.push(entry);
      try {
        await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:task.id+'.e8',mimeType:'application/octet-stream',buffer:await seed(task)});await expect(page.getByRole('region',{name:'Echo-8 书库'})).toHaveCount(0);await waitForCanvasCommands(page);await openAI();if(index===0)await configure(page);
        const input=ai().locator('.ai-composer textarea');await input.fill(task.prompt);await input.press('Enter');await expect(ai().locator('.ai-chat-bubble.user').last()).toContainText(task.prompt,{timeout:60_000});
        await expect(ai().getByRole('button',{name:'发送给模型',exact:true})).toBeVisible({timeout:180_000});answer=(await ai().locator('.ai-chat-bubble.assistant').allTextContents()).join('\n');
        let settled=false;
        while(Date.now()-startedAt<300_000){
          const control=page.getByRole('region',{name:'画布控制',exact:true});if(await control.isVisible()){
            const apply=control.getByRole('button',{name:'应用整份计划',exact:true});if(await apply.isVisible()&&await apply.isEnabled()){if(reviews>=3)throw new Error('Repair/review bound exceeded');await apply.click();reviews++;}
          }
          await page.waitForTimeout(750);const project=await snapshot();const sessions=Object.values(project.document.namespaces.aiSessions??{}) as AISessionRecord[];const taskState=sessions.at(-1)?.continuity?.task;
          entry.task=taskState;entry.observation=observation(project,answer);entry.reviewsAccepted=reviews;
          if(taskState&&['completed','interrupted','failed'].includes(taskState.status)){settled=true;break;}
          if(taskState?.status==='waiting-review')await palette('画布控制');
        }
        if(!settled)throw new Error('Goal audit did not settle within task budget');
        if((entry.task as NonNullable<AISessionRecord['continuity']>['task'])?.status==='failed'){await openAI();entry.failureDetails=await ai().innerText();}
        const graded=gradeGoalHoldout(task,entry.observation as GoalObservation);entry.checks=graded;entry.goalPass=graded.every(c=>c.pass);const savedTask=entry.task as NonNullable<AISessionRecord['continuity']>['task'];entry.acceptancePass=savedTask?.status==='completed'&&(!savedTask.modelAssisted||savedTask.goalAudit?.status==='complete'||!task.changed);entry.pass=Boolean(entry.goalPass&&entry.acceptancePass);entry.status=entry.pass?'passed':'failed';
        if(task.changed&&entry.pass){await page.getByRole('button',{name:'撤销',exact:true}).click();await page.getByRole('button',{name:'重做',exact:true}).click();const restored=observation(await snapshot(),answer);entry.undoRedo=JSON.stringify(restored)===JSON.stringify(entry.observation);if(!entry.undoRedo){entry.pass=false;entry.status='failed';}}
      }catch(error){entry.error=error instanceof Error?error.message:'Case failed';entry.pass=false;entry.status=report.requests.slice(requestStart).some(r=>Number(r.status)>=500||r.error)?'infrastructure-error':String(entry.error).includes('locator.')?'harness-error':'failed';entry.visible=(await page.locator('body').innerText()).slice(-4000);}
      entry.durationMs=Date.now()-startedAt;entry.requests=report.requests.length-requestStart;await flush();console.log(JSON.stringify({id:task.id,status:entry.status,requests:entry.requests,durationMs:entry.durationMs}));
    }
  }finally{for(const controller of controllers)controller.abort();await browser.close();await new Promise<void>(done=>server.close(()=>done()));await flush();}
}

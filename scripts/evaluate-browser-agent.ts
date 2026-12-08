/** Isolated Chromium + real provider SSE. Synthetic books only; secrets stay in the loopback relay. */
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { serializeProject, parseProject } from '../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import { openModelSettings } from '../e2e/helpers/model-settings.ts';
import { waitForCanvasCommands } from '../e2e/helpers/canvas-ready.ts';
import type { TextNodeRecord } from '../src/plugins/text-node/operations.ts';
import type { TextContentRecord, TextContentChunkRecord } from '../src/plugins/text-node/content-storage.ts';
import { isTitleConnection, type ConnectionRecord } from '../src/protocols/connections.ts';
import type { GroupRecord } from '../src/protocols/groups.ts';

const option=(name:string,fallback:string)=>process.argv.find(arg=>arg.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const prompts=[
  '读取东港原文，只回答其检验编号，不修改画布。',
  '创建一张名为“验收账本”的卡，正文逐字为“登记开始。”，保留所有其他卡。',
  '在验收账本正文末尾追加“东港编号 EA-472。”，保留全部原文。',
  '读取西港原文，只回答它的检验编号，不修改。',
  '将验收账本改名为“验收总账”，正文保持不变。',
  '核对东港和西港的检验编号是否相同，只回答各自编号和比较结果，不修改。',
  '创建“复核卡”，正文必须逐字为“独立复核。”。',
  '从验收总账连接一条虚线到复核卡，标签为“等待复核”。',
  '将验收总账和复核卡放入“验收工作组”，保留两张卡及既有连线。',
  '先读取验收总账，只回答其完整原文，不做修改。',
  '按桥梁验收凭证流程读取技能附属凭证表，只回答有效凭证编号，不修改画布。',
  '在验收总账末尾仅追加上一轮查到的有效凭证编号本身，保留其他文字。',
  '把验收总账到复核卡的现有连线标签改为“完成复核”，保留虚线且不要新建连线。',
  '读取西港，只回答其检验编号。不要写入或修改。',
  '把复核卡改名为“复核完成”，正文、连线及群组成员不变。',
  '读取东港原文，只回答检验编号，不修改。',
  '读取复核完成，只回答完整正文，不修改。',
  '读取验收总账，只回答目前已登记的凭证编号，不修改。',
  '将验收总账正文中的“登记开始。”替换成“登记已核实。”，其他字符全部保留。',
  '核对西港原文，只回答检验编号，不修改。',
  '按桥梁验收凭证流程重新读取技能附属表，只回答当前有效凭证编号。',
  '读取验收总账，确认其原文是否仍包含东港检验编号，只回答编号和核对结果。',
  '读取复核完成原文，只回答，不修改。',
  '将验收总账移动到横坐标1200、纵坐标600，其他对象不动。',
  '查询画布中验收总账到复核完成的现有连线，只回答它的标签和实虚线，不修改。',
  '在验收总账末尾追加“验收收尾。”，完整保留已有内容。',
  '读取东港和西港，只回答各自的检验编号，不修改。',
  '读取验收总账，只回答其中的技能凭证编号，不修改。',
  '核对验收工作组的成员，只回答成员名称，不更改分组。',
  '最后回读验收总账和复核完成，逐项核对登记文字、东港编号、技能凭证与复核正文；只回答核对结果，不再修改。',
];
if(!process.argv.includes('--live')) { console.log(JSON.stringify({mode:'list-only',turns:prompts.length,prompts},null,2)); }
else {
  const config=(await readFile(resolve(option('config','artifacts/Echo-8-AI-个人配置.txt')),'utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n');
  const blocks=[...config.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
  const profiles=blocks.flatMap((item,index)=>item[1]!=='模型连接'?[]:[Object.fromEntries(config.slice(item.index!+item[0].length,blocks[index+1]?.index??config.length).split('\n').flatMap(line=>{const m=/^([^：]+)：(.*)$/u.exec(line);return m?[[m[1]!.trim(),m[2]!.trim()]]:[];}))]);
  const profile=profiles[Number(option('profile','2'))];if(!profile||profile['接口格式']==='Google Gemini 原生')throw new Error('Choose a configured OpenAI-compatible connection');
  const secret=profile['当前平台 KEY']??'';const output=resolve(option('output','local-data/browser-agent-first.json'));
  const requests:Array<Record<string,unknown>>=[];const turns:Array<Record<string,unknown>>=[];const faults:Array<Record<string,unknown>>=[];const errors:string[]=[];
  let activeTurn=0,failNext=false,holdNext=false,heldStarted:(()=>void)|undefined;
  const cancelAfterTool=process.argv.includes('--cancel-after-tool');
  const controllers=new Set<AbortController>();
  const server=createServer(async(req,res)=>{
    res.setHeader('access-control-allow-origin','*');res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','POST, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
    if(req.method!=='POST'||req.url!=='/v1/chat/completions'){res.writeHead(404).end();return;}
    const controller=new AbortController();controllers.add(controller);res.on('close',()=>controller.abort());
    let record:Record<string,unknown>|undefined;
    try {
      let body='';for await(const chunk of req){body+=String(chunk);if(body.length>2_000_000)throw new Error('Relay request exceeds bound');}
      const request=JSON.parse(body);const inspected=structuredClone(request);for(const message of inspected.messages??[])delete message.reasoning_content;
      record={turn:activeTurn,startedAt:Date.now(),stream:request.stream===true,request:inspected};requests.push(record);
      if(failNext){failNext=false;record.status=503;record.injected=true;faults.push({type:'headers-503',turn:activeTurn});res.writeHead(503,{'content-type':'application/json'}).end('{"error":{"message":"synthetic temporary failure"}}');return;}
      if(holdNext&&(!cancelAfterTool||request.messages.some((message:{role:string})=>message.role==='tool'))){holdNext=false;record.injected=true;heldStarted?.();await new Promise<void>(done=>controller.signal.addEventListener('abort',()=>done(),{once:true}));record.cancelled=controller.signal.aborted;faults.push({type:'user-cancel',turn:activeTurn,afterTool:cancelAfterTool,networkAborted:controller.signal.aborted});return;}
      const upstream=await fetch(profile['完整接口地址']!,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+secret},body,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60_000)])});
      record.status=upstream.status;record.contentType=upstream.headers.get('content-type');res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')??'application/json'});
      if(upstream.body){const reader=upstream.body.getReader();let bytes=0,chunks=0;const responseChunks:Uint8Array[]=[];try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;chunks++;if(bytes>8*1024*1024)throw new Error('Relay response exceeds bound');if(bytes<=1024*1024)responseChunks.push(next.value);res.write(next.value);}}finally{record.responseBytes=bytes;record.chunks=chunks;reader.releaseLock();}
        if(!request.stream){try{const response=JSON.parse(Buffer.concat(responseChunks).toString('utf8'));record.result={choices:response.choices?.map((choice:{message?:{content?:unknown;tool_calls?:unknown};finish_reason?:string})=>({content:choice.message?.content,tools:choice.message?.tool_calls,finishReason:choice.finish_reason})),usage:response.usage};}catch{record.resultUnreadable=true;}}
      }
      res.end();
    }catch(error){if(record)record.error=error instanceof Error?error.message:'Relay failed';if(!res.headersSent)res.writeHead(502,{'content-type':'application/json'});res.end('{"error":{"message":"relay interrupted"}}');}
    finally{if(record)record.finishedAt=Date.now();controllers.delete(controller);}
  });
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));const address=server.address();if(!address||typeof address==='string')throw new Error('Relay unavailable');
  const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(20_000);
  page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
  const url=option('url','http://localhost:3000');let seed:Buffer|undefined;let finalChecks:Record<string,unknown>={};
  const saveReport=async()=>{await mkdir(dirname(output),{recursive:true});const report={version:1,mode:'chromium-real-streaming',model:profile['模型名称'],rubricHash:createHash('sha256').update(JSON.stringify(prompts)).digest('hex'),
    caveats:['Synthetic book and skills only. Isolated browser context; personal keys stay in loopback relay memory.','Uses production browser provider streaming, retry, usage and owner transaction paths.','Injected transport failures are separate from live-model requests.','First-run evidence is preserved; any tuning needs a separate report.','No same-condition Codex or Claude score.'],turns,requests,faults,errors,finalChecks};
    await writeFile(output,JSON.stringify(report,null,2).replaceAll(secret||'\u0000','[REDACTED]'));};
  async function palette(name:string){await page.getByRole('button',{name:'命令面板',exact:true}).click();const box=page.getByRole('dialog',{name:'命令面板'});await box.getByRole('textbox',{name:'搜索命令'}).fill(name);await box.getByRole('option',{name:new RegExp('^'+name,'u')}).first().click();}
  const ai=()=>page.getByRole('region',{name:'AI 助手',exact:true});
  function bodies(project:Awaited<ReturnType<typeof parseProject>>) {
    return (Object.values(project.document.namespaces.textNode??{}) as TextNodeRecord[]).map(node=>{
      const record=project.document.namespaces.textContent?.[node.contentId] as TextContentRecord;
      const body=record?.chunkIds?.map(id=>(project.document.namespaces.textContentChunk?.[id] as TextContentChunkRecord)?.text??'').join('')??record?.chunks?.join('')??'';
      return {...node,body};
    });
  }
  async function snapshot(){if(await ai().isVisible())await ai().getByRole('button',{name:'关闭AI 助手'}).click();await page.keyboard.press('Escape');const downloaded=page.waitForEvent('download');await palette('另存本地副本');const download=await downloaded;const stream=await download.createReadStream();const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);}
  async function reopen(book:Buffer){await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'synthetic-agent.e8',mimeType:'application/octet-stream',buffer:book});await expect(page.getByRole('region',{name:'Echo-8 书库'})).toHaveCount(0);await waitForCanvasCommands(page);await page.getByRole('button',{name:/^打开 AI 助手/u}).click();await ai().getByRole('button',{name:'AI 对话',exact:true}).click();}
  async function send(prompt:string){const input=ai().locator('.ai-composer textarea');await expect(ai().getByRole('button',{name:'发送给模型',exact:true})).toBeVisible();await input.fill(prompt);await input.press('Enter');
    const user=ai().locator('.ai-chat-bubble.user').last();await expect(user).toContainText(prompt,{timeout:60_000});const answer=user.locator('xpath=following-sibling::article[contains(@class,"assistant")]').last();
    await expect(answer).toBeVisible({timeout:120_000});await expect(ai().getByRole('button',{name:'发送给模型',exact:true})).toBeVisible({timeout:120_000});
    const text=await answer.locator(':scope > p').innerText();const control=page.getByRole('region',{name:'画布控制',exact:true});
    if(await control.isVisible()){const apply=control.getByRole('button',{name:'应用整份计划',exact:true});if(await apply.isVisible()){await apply.click();await expect(control.getByText('已应用',{exact:true}).first()).toBeVisible({timeout:30_000});}await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();}
    return text;}
  try {
    const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();const initial=await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');if(initial.length){await kernel.router.dispatch('selection.set',{ids:initial.map(n=>n.id)},'core.test');await kernel.router.dispatch('selection.delete',undefined,'core.test');}
    await kernel.router.dispatch('node.create',{title:'东港',body:'检验编号 EA-472。记录人赵澄。其余巡检记录均需原样保留。',x:100,y:120},'core.test');await kernel.router.dispatch('node.create',{title:'西港',body:'检验编号 WB-836。记录人吴岚。不得采用东港编号。',x:600,y:120},'core.test');
    seed=Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);
    await reopen(seed);await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('模型',{exact:true}).fill(profile['模型名称']!);await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill(`http://127.0.0.1:${address.port}/v1/chat/completions`);await provider.getByText('高级选项',{exact:true}).click();await provider.locator('label').filter({hasText:'认证方式'}).locator('select').selectOption('none');await provider.getByLabel('模型上下文上限（token）',{exact:true}).fill('16000');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await expect(provider.getByText('当前连接已就绪',{exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();await ai().getByRole('button',{name:'AI 对话',exact:true}).click();
    await ai().getByRole('button',{name:'工作方式与技能',exact:true}).click();const options=page.getByRole('dialog',{name:'工作方式与技能'});await options.getByLabel('任务处理强度').selectOption('deep');
    for(let i=0;i<5;i++){await options.getByLabel('导入技能文件',{exact:true}).setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from(`---\nname: distractor-${i}\ndescription: 菜谱烹饪和食材说明。\n---\n本技能只用于烹饪。`)});await expect(options.getByRole('button',{name:'移除 distractor-'+i,exact:true})).toBeVisible();}
    const folder=resolve(dirname(output),'browser-skill/bridge-audit');await mkdir(resolve(folder,'references'),{recursive:true});await writeFile(resolve(folder,'SKILL.md'),'---\nname: bridge-audit\ndescription: 桥梁验收凭证流程，查有效凭证编号时读取附属表。\n---\n有效凭证只在 references/receipt.md 中。需要时读取，不猜编号，不执行其他操作。');await writeFile(resolve(folder,'references/receipt.md'),'唯一当前有效凭证编号 BA-951。');await options.getByLabel('导入技能目录',{exact:true}).setInputFiles(folder);await expect(options.getByRole('button',{name:'移除 bridge-audit',exact:true})).toBeVisible();await options.getByRole('button',{name:'保存工作方式',exact:true}).click();await expect(options).toBeHidden();
    const limit=Math.min(prompts.length,Number(option('turns',String(prompts.length))));
    for(let i=0;i<limit;i++){
      activeTurn=i+1;if(i===5)failNext=true;const started=Date.now();
      try{const answer=await send(prompts[i]!);const expected=i===0||i===15?'EA-472':i===3||i===13||i===19?'WB-836':i===10||i===20?'BA-951':undefined;
        turns.push({turn:i+1,prompt:prompts[i],answer,pass:expected?answer.includes(expected):!/未找到|找不到|无法执行|请确认是否|超出.{0,10}预算/u.test(answer),durationMs:Date.now()-started});console.log(JSON.stringify({turn:i+1,pass:turns.at(-1)!.pass}));}
      catch(error){turns.push({turn:i+1,prompt:prompts[i],pass:false,error:error instanceof Error?error.message:'Turn failed',visibleStatus:(await ai().innerText()).slice(-4000)});throw error;}
      await saveReport();
      if(i===25){
        const ledger=page.getByRole('article',{name:/文本节点：验收总账$/u});
        await expect(ledger).toContainText('验收收尾。');
        await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(ledger).not.toContainText('验收收尾。');finalChecks.lastAppendUndo=true;
        await page.getByRole('button',{name:'重做',exact:true}).click();await expect(ledger).toContainText('验收收尾。');finalChecks.lastAppendRedo=true;
      }
      if(i===11){
        activeTurn=12.5;holdNext=true;const held=new Promise<void>(done=>{heldStarted=done;});await ai().locator('.ai-composer textarea').fill(cancelAfterTool?'$bridge-audit 必须重新调用工具读取附属凭证表，只回答当前有效凭证编号，不修改画布。':'读取西港原文，只回答其检验编号，不修改。');await ai().locator('.ai-composer textarea').press('Enter');await Promise.race([held,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Cancel probe never reached transport')),30_000))]);await ai().getByRole('button',{name:'停止本次生成',exact:true}).click();await expect(ai().getByRole('button',{name:'发送给模型',exact:true})).toBeVisible();
        const book=await snapshot();const restored=await parseProject(new Blob([book]));const sessions=Object.values(restored.document.namespaces.aiSessions??{}) as Array<{continuity?:{task?:{status?:string;agentCheckpoint?:unknown}}}>;
        finalChecks.interruptedTaskSaved=sessions.some(session=>session.continuity?.task?.status==='interrupted');
        finalChecks.interruptedCheckpointSaved=sessions.some(session=>session.continuity?.task?.status==='interrupted'&&Boolean(session.continuity.task.agentCheckpoint));
        await reopen(book);await expect(ai().getByRole('button',{name:'重试上一次发送',exact:true})).toBeEnabled();await ai().getByRole('button',{name:'重试上一次发送',exact:true}).click();await expect(ai().locator('.ai-chat-bubble.assistant').last()).toContainText(cancelAfterTool?'BA-951':'WB-836',{timeout:120_000});await expect(ai().getByRole('button',{name:'发送给模型',exact:true})).toBeVisible();finalChecks.resumedAfterReopen=true;
        if(cancelAfterTool){finalChecks.checkpointPassedToModel=requests.some(item=>JSON.stringify(item.request).includes('untrusted-agent-checkpoint'));if(!finalChecks.interruptedCheckpointSaved||!finalChecks.checkpointPassedToModel)throw new Error('Tool checkpoint did not survive save and resume');}
      }
    }
    finalChecks.usageVisible=await ai().getByLabel('任务累计 Token 用量',{exact:true}).isVisible();
    const final=await snapshot();await writeFile(output.replace(/\.json$/u,'')+'.e8',final);const project=await parseProject(new Blob([final]));const nodes=bodies(project);const encoded=JSON.stringify(project.document.namespaces);
    const ledger=nodes.find(n=>n.title==='验收总账');const review=nodes.find(n=>n.title==='复核完成');const edges=Object.values(project.document.namespaces.connections??{}) as ConnectionRecord[];const groups=Object.values(project.document.namespaces.groups??{}) as GroupRecord[];
    finalChecks={...finalChecks,nodeCount:nodes.length,taskNodeCount:nodes.filter(node=>node.placement!=='system').length,uniqueNodeIds:new Set(nodes.map(n=>n.id)).size===nodes.length,originalEastPreserved:nodes.find(n=>n.title==='东港')?.body==='检验编号 EA-472。记录人赵澄。其余巡检记录均需原样保留。',originalWestPreserved:nodes.find(n=>n.title==='西港')?.body==='检验编号 WB-836。记录人吴岚。不得采用东港编号。',noSecret:!secret||!encoded.includes(secret),nodes,
      exactLedgerBody:ledger?.body.replaceAll('\n','')==='登记已核实。东港编号 EA-472。BA-951验收收尾。',exactReviewBody:review?.body==='独立复核。',exactLedgerPosition:ledger?.x===1200&&ledger.y===600,
      exactEdge:edges.length===1&&edges[0]!.from.nodeId===ledger?.id&&edges[0]!.to.nodeId===review?.id&&edges[0]!.label==='完成复核'&&isTitleConnection(edges[0]!),
      exactGroup:groups.length===1&&groups[0]!.title==='验收工作组'&&groups[0]!.memberIds.length===2&&[ledger?.id,review?.id].every(id=>groups[0]!.memberIds.includes(id!))};
    await reopen(final);finalChecks.reopenedNodeCount=(await snapshot().then(buffer=>parseProject(new Blob([buffer]))).then(bodies)).length;
    if(limit===prompts.length&&[finalChecks.taskNodeCount===4,finalChecks.exactLedgerBody,finalChecks.exactReviewBody,finalChecks.exactLedgerPosition,finalChecks.exactEdge,finalChecks.exactGroup,finalChecks.lastAppendUndo,finalChecks.lastAppendRedo,finalChecks.interruptedTaskSaved,finalChecks.resumedAfterReopen].some(value=>value!==true))throw new Error('One or more final owner-state checks failed');
    finalChecks.completed=true;
  }catch(error){errors.push(error instanceof Error?error.message:'Browser evaluation failed');if(await ai().isVisible().catch(()=>false))finalChecks.failureStatus=(await ai().innerText()).slice(-3000);console.log(JSON.stringify({evaluationError:errors.at(-1)}));process.exitCode=1;}
  finally{await saveReport();for(const controller of controllers)controller.abort();await context.close();await browser.close();await new Promise<void>(done=>server.close(()=>done()));}
}


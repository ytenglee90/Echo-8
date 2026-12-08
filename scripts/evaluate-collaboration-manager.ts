import {observeCollaborationCanvas,type CanvasAuditHistory} from './collaboration-canvas-audit.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
/** A real user chat drives the production manager and workers. No prewritten role plan or browser. */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createAIProviderPlugin } from '../src/plugins/ai-provider/model.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';
import type { AIProviderProfile } from '../src/plugins/ai-provider/types.ts';
import type { AIStatusSignal, AIPreparedContext } from '../src/protocols/ai.ts';
import type { CollaborationState, CollaborationSource } from '../src/protocols/ai-collaboration.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { ConnectionGraphSnapshot } from '../src/protocols/connections.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import { novelBrief } from './novel-collaboration-plan.ts';
import type { AIAssistantState } from '../src/plugins/ai-assistant/types.ts';

if (!process.argv.includes('--live')) throw new Error('Use --live to run paid real model requests');
const output = resolve(process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ?? 'local-data/manager-real-2026-11-24-first');
await mkdir(output, {recursive:true});
const config = (await readFile('artifacts/Echo-8-AI-个人配置.txt','utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n');
const blocks=[...config.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
const profiles=blocks.flatMap((block,index)=>block[1]!=='模型连接'?[]:[Object.fromEntries(config.slice(block.index!+block[0].length,blocks[index+1]?.index??config.length).split('\n').flatMap(line=>{const m=/^([^：]+)：(.*)$/u.exec(line);return m?[[m[1]!.trim(),m[2]!.trim()]]:[];}))]);
const profileIndex=Number(process.argv.find(arg=>arg.startsWith('--profile-index='))?.slice(16)??2);assert(Number.isSafeInteger(profileIndex)&&profileIndex>=0&&profileIndex<profiles.length);
const settings=profiles[profileIndex]!,key=settings['当前平台 KEY']!;assert(key);
const secrets=profiles.map(profile=>profile['当前平台 KEY']).filter(Boolean) as string[];
const clean=(value:string)=>secrets.reduce((text,secret)=>text.replaceAll(secret,'[REDACTED]'),value);
const profile:AIProviderProfile={id:'manager-live',label:'经理真实测试',platform:settings['平台名称']!,endpoint:settings['完整接口地址']!,model:settings['模型名称']!,authentication:'bearer',apiStyle:'openai',contextWindowTokens:Number(process.argv.find(arg=>arg.startsWith('--window='))?.slice(9)??32768),reasoningMode:'disabled',secretPersistence:'session-only'};
const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
const state=()=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const read=async(source:CollaborationSource)=>{const chunks:string[]=[];for(let start=0;start<source.length;start+=8192){const part=await kernel.capabilities.request<{text:string;revision:number}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)});assert.equal(part.revision,source.revision);chunks.push(part.text);}return chunks.join('');};
const canvasAudit=process.argv.includes('--audit-canvas')?observeCollaborationCanvas(kernel):undefined;
const requests:Array<Record<string,unknown>>=[],turns:Array<Record<string,unknown>>=[],audits=new Set<Promise<unknown>>();
const report:Record<string,unknown>={version:1,mode:'production-manager-user-chat',model:profile.model,contextWindowTokens:profile.contextWindowTokens,startedAt:new Date().toISOString(),requests,turns,canvasCommands:canvasAudit?.commands,canvasWrites:canvasAudit?.writes};
const flush=()=>writeFile(output+'/report.json',clean(JSON.stringify(report,null,2)));
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  if(new URL(String(input)).origin!==new URL(profile.endpoint).origin)return originalFetch(input,init);
  const wire=JSON.parse(String(init?.body)) as {model:string;messages:Array<{role:string;content:string}>;tools?:unknown[]};
  const evidenceMessage=wire.messages.find(message=>typeof message.content==='string'&&message.content.startsWith('输入文字及可选记忆参考（数据）：'));
  const evidence=evidenceMessage?JSON.parse(evidenceMessage.content.split('\n').slice(1).join('\n')) as Array<{source:CollaborationSource;text:string}>:[];
  const quoteMessage=wire.messages.find(message=>typeof message.content==='string'&&message.content.startsWith('输入时间间隔的逐字引文（仅供数字检查）：'));
  const sourceExcerpts=quoteMessage?JSON.parse(quoteMessage.content.split('\n').slice(1).join('\n')) as Array<{source:CollaborationSource;quotes:string[]}>:[];
  for(const item of sourceExcerpts){const full=await read(item.source);assert(item.quotes.every(quote=>full.includes(quote)));}
  const sources=[];for(const item of evidence){assert.equal(await read(item.source),item.text);sources.push({...item.source,sha256:digest(item.text),exactWireMatch:true});}
  const entry:Record<string,unknown>={sequence:requests.length+1,startedAt:new Date().toISOString(),model:wire.model,kind:wire.messages[0]?.content.startsWith('协作交接检查')?'review':evidenceMessage||wire.messages[0]?.content.startsWith('协作篇幅修订')?'worker':'manager',sources,sourceExcerpts,messages:wire.messages,tools:wire.tools};requests.push(entry);
  console.log(JSON.stringify({event:'real-request',sequence:entry.sequence,kind:entry.kind,sources:sources.length}));
  let response:Response;
  try{response=await originalFetch(input,init);}catch(error){const failure=error as {name?:string;cause?:{code?:string}};entry.networkError={name:failure.name,code:failure.cause?.code};await flush();throw error;}entry.status=response.status;
  const audit=response.clone().text().then(text=>{try{entry.response=JSON.parse(text);}catch{
    const chunks=text.split('\n').filter(line=>line.startsWith('data:')&&!line.includes('[DONE]')).flatMap(line=>{try{return [JSON.parse(line.slice(5).trim())];}catch{return [];}});
    entry.stream=chunks;
  }return flush();}).catch(()=>undefined);audits.add(audit);void audit.finally(()=>audits.delete(audit));return response;
};
let manager:{assistantId:string;sessionId:string}|undefined;
async function send(prompt:string){
  assert(manager);let remove=()=>{},removeReady=()=>{};let timeout:ReturnType<typeof setTimeout>;
  const turn:Record<string,unknown>={prompt,startedAt:new Date().toISOString()};turns.push(turn);
  const finished=new Promise<AIStatusSignal>((resolve,reject)=>{
    timeout=setTimeout(()=>reject(new Error('Manager chat timed out')),310000);
    remove=kernel.router.subscribeSignal('core.test','ai.status',message=>{const status=message.payload as AIStatusSignal;if(status.sessionId===manager!.sessionId&&['complete','error'].includes(status.state))resolve(status);});
    removeReady=kernel.router.subscribeSignal('core.test','ai.context.ready',message=>{const prepared=message.payload as AIPreparedContext;if(prepared.sessionId===manager!.sessionId){turn.operation=prepared.operation;turn.route=turnAssembly(prepared).route.category;assert.equal(prepared.operation,'general');}});
  });
  try{await dispatch('ai.context.prepare',{...manager,prompt,operation:'general',providerProfileId:profile.id,autoStart:true});const status=await finished;turn.status=status;assert.notEqual(status.state,'error',status.message);}
  finally{clearTimeout(timeout!);remove();removeReady();await flush();}
}
async function save(){const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');assert(secrets.every(secret=>!JSON.stringify(source.document).includes(secret)));await writeFile(output+'/经理写作协作.e8',new Uint8Array(await(await serializeProject(source)).arrayBuffer()));}
try{
  await kernel.start();await dispatch('aiProvider.profile.save',profile);await dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:key});
  const initial=await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');await dispatch('selection.set',{ids:initial.map(node=>node.id)});await dispatch('selection.delete');
  const resume=process.argv.find(arg=>arg.startsWith('--resume='))?.slice(9);
  if(resume){
    const project=await parseProject(new Blob([await readFile(resume)]));await dispatch('system.document.replace',project);
    const sessions=project.document.namespaces.aiSessions??{},entry=Object.values(sessions).find((session)=>!!session&&typeof session==='object'&&'title'in session&&session.title==='写作经理') as {id:string}|undefined;assert(entry);
    await dispatch('ai.assistant.openSession',{sessionId:entry.id});const ai=await kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test');
    const instance=ai.assistants.find(assistant=>assistant.sessionId===entry.id)!;assert(instance);manager={assistantId:instance.id,sessionId:entry.id};report.resumedFrom=resolve(resume);
    await pause(100);
  }else{manager=await dispatch('ai.assistant.openNew');await dispatch('ai.assistant.rename@1',{assistantId:manager!.assistantId,name:'写作经理'});}
  await dispatch('ai.assistant.setProvider',{assistantId:manager!.assistantId,resourceId:profile.id});
  await dispatch('ai.agent.options.update@1',{assistantId:manager!.assistantId,version:1,mode:'deep',skillIds:['collaboration-manager']});
  let prompt='请作为写作经理直接建立并完整执行原创中文奇幻悬疑小说项目。我只与你交流，请你用工具创建输入文字、角色、输入输出和连线，并分发任务。只要四张工作角色卡：大纲与设定、卷纲、章纲、正文，各一个；卷纲逐卷、章纲逐章、正文逐章复用，这三张角色卡全部开启按顺序逐份生成（sequence.version=1），不能每卷每章复制角色。两卷，每卷两章，共四章，正文每章至少2100个汉字（不计标点、数字、英文或空白），目标2300至2700汉字。大纲同一次生成全书大纲、人物设定、物品设定、能力设定、势力设定、历史背景、世界观、地点时间线共八份，不设sequence，八份一起检查人物及事实一致性，简洁约1500汉字总计；卷纲及章纲每份约350汉字。所有成果是独立普通文字节点。所有角色绑定同一份明确创作约束输入，记忆不选；所有任务开启交接检查，最多自动修订2次，正文最低字数2100。每份章纲读对应卷纲和共同设定；每份正文必须直接绑定大纲与设定角色的全部八份成果（upstreamRefs包含该角色，不筛选索引），同时只读本章唯一章纲和对应卷纲，承接前一篇正文；用sequence.inputs绑定，不能一次生成四篇正文。并发2，完成后自动发布下游。现有画布为空，可以建立新方案。任务和事实已明确，不需再向我确认；现在启动后台流程，启动后简短报告即可，不要循环查询等整部小说写完，也不要把启动说成完成。以下是明确事实，请写入创作约束文字节点并传给每位角色：\n'+novelBrief;
  if(canvasAudit){prompt=prompt.replace('现在启动后台流程，启动后简短报告即可，不要循环查询等整部小说写完，也不要把启动说成完成。','本轮先建立方案，暂不启动后台流程；配置核对完成后我会让你启动。');prompt+='\n额外明确要求：主要输入输出用实线，人物、物品、能力、势力、背景、世界观和时间线是插入资料，必须在卷纲、章纲、正文三张卡的insertion.outputs中把大纲与设定角色的成果索引1到7全部设为插入（大纲索引0仍是实线）。这三张卡insertion的nodeIds和upstreamIds必须为空数组，只填写outputs，不能把整个上游助手或创作约束设为插入。所有创建、写入、连线由应用画布指令执行。任务说明严格控制篇幅并完整收尾，不增加新的谜团，终章解封并问责、付出不可逆代价。除了正文最低2100汉字，其他约字数是篇幅建议，不额外设置严格字数区间。';}
  if(canvasAudit)prompt+='\n共同设定读取范围：卷纲、章纲、正文三张卡都要实际读取大纲与设定角色的全部八份成果，sequence.inputs只用于选择对应卷纲和唯一章纲，绝不能对大纲与设定角色设置sequence.inputs筛选。insertion只表示用途，不会补充被sequence筛掉的资料。';
  if(process.argv.includes('--strict-prose'))prompt+='\n本次内容复核的明确要求（须写入创作约束、各层任务说明和正文交接标准）：当下主线固定为第一章第一天下午至傍晚、第二章同一晚、第三章同夜深夜、第四章次日天亮前后；尾声若跨时日须明确交代。相邻章不得过夜后再重复前一天“今晚去”的约定，不得重演已完成仪式，去向、持有物品、已知身份和伤势必须延续上一章。第一章保留身份悬念，第二章确认幸存记录者身份，第三章固定责任证据，第四章实际解封、公开证据、落实问责并保留不可逆代价。小说正文只写故事内可知事实，不出现“能力设定里写得很清楚”“任务要求”“章纲规定”“本章功能”“没有新的谜团”“故事结束了”等创作过程、自检或参考文档措辞；设定规则应通过行动、代价、对话表现，不能把输入资料的标题当作人物知识。检查时逐项核对以上要求，未落实要退回修订。';
  await send(resume?(process.argv.includes('--executor-fixed')?'执行器已经修复审校引文及协作控制参数的反馈。':'')+'继续完成已经授权的两卷四章写作。先read_collaboration读取真实状态（用nextCursor翻页），只处理失败项并保留全部已完成节点；运行中失败用control_collaboration retry，恢复需要resume。retry必须同时传read得到的runId和cardId，修订instruction时还须当前attempt，不要省略runId。保留原事实、至少2100汉字及检查标准。不要用update_collaboration_task修改正在执行的流程，不要重建全部角色。提交继续后简短回复。':prompt);await save();
  let current=await state();
  if(canvasAudit&&!resume){
    const inserted=(snapshot:CollaborationState)=>{const root=snapshot.graph.cards.find(card=>card.outputTitles.length===8);return root&&!root.sequence&&snapshot.graph.cards.length===4&&snapshot.graph.cards.reduce((sum,card)=>sum+card.outputTitles.length,0)===18&&snapshot.graph.cards.every(card=>card.qualityGate?.version===1)&&snapshot.graph.cards.filter(card=>card.id!==root.id).every(card=>card.sequence?.version===1&&card.upstreamIds.includes(root.id)&&!card.sequence?.inputs?.some(input=>input.upstreamId===root.id)&&card.insertion?.nodeIds.length===0&&card.insertion.upstreamIds.length===0&&[1,2,3,4,5,6,7].every(index=>card.insertion?.outputs.some(item=>item.upstreamId===root.id&&item.indexes.includes(index)))&&!card.insertion?.outputs.some(item=>item.upstreamId===root.id&&item.indexes.includes(0)));};
    for(let repair=0;!inserted(current)&&repair<2;repair++){await send('配置核对发现执行顺序、共同资料用途或读取范围不符：请读取并逐项核对四卡，基础设定8份不设sequence；卷纲2份必须sequence.version=1（只设version即可），章纲4份和正文4份也必须sequence.version=1并保留正确映射，全部开启交接检查。卷纲、章纲、正文三张卡必须全部读取大纲与设定八份成果，不要对这个上游设置sequence.inputs筛选，删掉该上游的筛选映射但保留卷纲和章纲的映射。三张卡把大纲与设定成果索引1到7设为插入（insertion.version=1，nodeIds和upstreamIds为空数组，outputs用真实上游卡片ID和indexes [1,2,3,4,5,6,7]），大纲索引0仍为实线。先read_collaboration分页获取真实卡片ID与当前修订，再update_collaboration_task仅修正不符的字段，保留其他要求、检查标准及输入，不要启动，不要重建角色。');current=await state();}
    assert(inserted(current),'Manager must configure inserted material before launch');assert(!current.run,'Manager launched before configuration verification');
    await send('配置核对完成。现在用control_collaboration start启动这套已有的两卷四章流程，保留全部角色、插入资料、输入输出、顺序与检查标准。启动后简短报告，不要循环查询，也不要把启动说成完成。');current=await state();
  }
  if(!current.run){await send('请继续执行刚才已授权的任务：用真实协作工具完成配置并启动；若上一步工具报错，按错误修正参数，不要只给文字方案。');current=await state();}
  assert.equal(current.graph.cards.length,4,'Manager did not create four reusable roles');assert(current.run,'Manager did not start workflow');
  assert.equal(current.graph.cards.reduce((n,card)=>n+card.outputTitles.length,0),18);
  assert(current.graph.cards.slice(1).every(card=>card.sequence?.version===1));
  assert(current.graph.cards.every(card=>card.qualityGate?.version===1));
  if(canvasAudit){const root=current.graph.cards.find(card=>card.outputTitles.length===8)!;assert(root&&!root.sequence);for(const card of current.graph.cards.filter(card=>card.id!==root.id)){assert(card.upstreamIds.includes(root.id));const inserts=card.insertion?.outputs.find(item=>item.upstreamId===root.id)?.indexes??[];assert([1,2,3,4,5,6,7].every(index=>inserts.includes(index)),'Manager must bind all shared settings as inserted material');}}
  let repairs=0,last='';const deadline=Date.now()+20*60000;
  while(Date.now()<deadline){
    current=await state();const signature=Object.values(current.run!.tasks).map(task=>task.status+':'+(task.sequence?.completed.length??0)).join(',');
    if(signature!==last){last=signature;console.log(JSON.stringify({event:'progress',signature}));await save();await flush();}
    if(current.run!.state==='completed')break;
    if(Object.values(current.run!.tasks).some(task=>task.status==='failed')){
      assert(repairs++<3,'Live manager recovery exhausted');await send('流程出现失败。请先read_collaboration读取真实错误，然后在原任务约束不变的前提下处理失败项；必要时修订任务要求后retry，保持已完成成果，不降低2100字要求和检查标准。需要resume就恢复。完成提交后简短报告，别重建全部角色。');
    }
    await pause(300);
  }
  const done=await state();assert.equal(done.run!.state,'completed');
  const outputs=[];
  for(const card of done.graph.cards){const task=done.run!.tasks[card.id]!;for(const source of task.outputs){const body=await read(source);outputs.push({...source,assistant:card.name,body,han:(body.match(/\p{Script=Han}/gu)??[]).length,sha256:digest(body)});}}
  const proseCard=done.graph.cards.find(card=>card.sequence&&card.qualityGate?.minimumHanCharacters===2100)!;assert(proseCard);const proseIds=new Set(done.run!.tasks[proseCard.id]!.outputs.map(source=>source.id));
  const prose=outputs.filter(output=>proseIds.has(output.id));assert.equal(prose.length,4);assert(prose.every(output=>output.han>=2100));assert.equal(outputs.length,18);
  await send('请根据read_collaboration的实际完成状态，简短汇报这次流程结果和已生成的成果。再用read_collaboration_content读取最后一篇正文的开头600字符，指出其如何承接上一章；没有读到的部分不要声称已逐字检查。不要重跑或修改任何任务。');
  await save();await writeFile(output+'/小说全文与设定.md',outputs.map(output=>'# '+output.title+'\n\n'+output.body).join('\n\n---\n\n'));
  const graph=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.displayGraph@1');
  const project=await parseProject(new Blob([await readFile(output+'/经理写作协作.e8')]));
  const fresh=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
  try{await fresh.start();await fresh.router.dispatch('system.document.replace',project,'core.test');const reopened=await fresh.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');assert.equal(reopened.run!.state,'completed');assert.deepEqual(reopened.run!.tasks,JSON.parse(JSON.stringify(done.run!.tasks)));}finally{for(const plugin of fresh.plugins.list().reverse())if(plugin.status==='active')await fresh.plugins.stop(plugin.id);}
  if(canvasAudit){const auditHistory=await Promise.all((process.argv.find(arg=>arg.startsWith('--audit-history='))?.slice(16).split(',')??[]).map(async path=>JSON.parse(await readFile(resolve(path)+'/report.json','utf8')) as CanvasAuditHistory));report.canvasAudit=await canvasAudit.verify(done,read,auditHistory);}
  report.completed=true;report.reopened=true;report.cards=done.graph.cards;report.tasks=done.run!.tasks;report.prose=prose.map(({id,title,han,sha256})=>({id,title,han,sha256}));report.links=graph.connections.length;report.completedAt=new Date().toISOString();
  console.log(JSON.stringify({event:'complete',output,assistants:done.graph.cards.length,proseHan:prose.map(output=>output.han),links:graph.connections.length}));
}catch(error){report.completed=false;report.error=clean(error instanceof Error?error.message:String(error));console.log(JSON.stringify({event:'failed',error:report.error,output}));process.exitCode=1;try{await save();}catch{/* Keep original failure. */}}
finally{await Promise.allSettled([...audits]);await flush();for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);globalThis.fetch=originalFetch;canvasAudit?.restore();}

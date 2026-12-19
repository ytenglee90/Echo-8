import type { AIAssistantState } from '../src/protocols/ai-assistant-requests.ts';
/** Opt-in real Gemini run through production chat, tool receipts, scheduler and provider transport. */
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIProviderPlugin} from '../src/plugins/ai-provider/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {serializeProject,parseProject} from '../src/plugins/import-export/codec.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import type {CollaborationState,CollaborationPlan,CollaborationTask} from '../src/protocols/ai-collaboration.ts';

import type {ProjectSource} from '../src/protocols/files.ts';
import type {AIToolsAccess} from '../src/protocols/ai-agent.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';

assert(process.argv.includes('--live'),'Requires explicit --live; no fixture or substituted response mode.');
const option=(name:string,fallback:string)=>process.argv.find(arg=>arg.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const directory=resolve(option('output','artifacts/debug/manager-novel-live-01'));
await mkdir(directory,{recursive:true});
const {profile:loaded,secret}=await liveAcceptanceProfile(option('config','artifacts/Echo-8-AI-个人配置.txt'),Number(option('profile','0')));
assert(loaded.apiStyle==='gemini','This acceptance requires the Google native connection.');
const profile={...loaded,model:option('model',loaded.model),id:'manager-gemini-live',label:'协作经理真实 Gemini 验证',secretPersistence:'session-only' as const};
const prompt=option('prompt','创建一本2万字的小说流程并启动');
const requiredHan=Number(option('required-han','20000'));
assert(Number.isSafeInteger(requiredHan)&&requiredHan>=10000&&requiredHan<=20000,'Acceptance target must be explicitly 10000–20000 Han.');
const report:Record<string,unknown>={version:1,mode:'real-gemini-production-pipeline',prompt,scenario:option('scenario','fresh-manager'),startedAt:new Date().toISOString(),model:{platform:profile.platform,model:profile.model,style:profile.apiStyle,contextWindow:profile.contextWindowTokens},requests:[],transitions:[],passed:false};
const requests=report.requests as Array<Record<string,unknown>>,transitions=report.transitions as Array<Record<string,unknown>>;
const clean=(text:string)=>text.replaceAll(secret,'[REDACTED]').replace(/AIza[\w-]{20,}/gu,'[REDACTED]');
const save=async(name:string,value:string|Uint8Array)=>{assert(!new TextDecoder().decode(typeof value==='string'?new TextEncoder().encode(value):value).includes(secret),'Secret cannot enter artifacts');await writeFile(join(directory,name),value);};
let writeTail=Promise.resolve();
const progress=()=>{writeTail=writeTail.then(()=>save('progress.json',JSON.stringify(report,null,2)));return writeTail;};
const originalFetch=globalThis.fetch,audits=new Set<Promise<void>>();
globalThis.fetch=async(input,init)=>{
  if(init?.method!=='POST')return originalFetch(input,init);
  assert(requests.length<120,'Physical request cap reached.');
  const raw=String(init.body??''),wire=JSON.parse(raw) as {contents?:Array<{role:string;parts:Array<{text?:string}>}>;generationConfig?:{maxOutputTokens?:number};tools?:unknown;toolConfig?:unknown};
  assert(wire.contents,'Every model call must use Gemini native wire.');
  const record:Record<string,unknown>={ordinal:requests.length+1,sentAt:new Date().toISOString(),requestHash:createHash('sha256').update(raw).digest('hex'),outputLimit:wire.generationConfig?.maxOutputTokens,generationConfig:wire.generationConfig,contents:wire.contents,nativeTools:wire.tools,toolConfig:wire.toolConfig};
  requests.push(record);await progress();
  try{
    const response=await originalFetch(input,init);record.httpStatus=response.status;
    const audit=response.clone().text().then(text=>{
      assert(text.length<=8*1024*1024,'Response audit limit exceeded');
      const payloads=response.headers.get('content-type')?.includes('text/event-stream')?text.split(/\r?\n/u).filter(line=>line.startsWith('data:')).flatMap(line=>{try{return [JSON.parse(line.slice(5))];}catch{return [];}}):[JSON.parse(text)];
      const answers:string[]=[],finishes:string[]=[],functions:string[]=[];let usage:unknown,feedback:unknown;
      for(const payload of payloads){
        if(payload.usageMetadata)usage=payload.usageMetadata;
        if(payload.promptFeedback?.blockReason)feedback=String(payload.promptFeedback.blockReason).slice(0,60);
        if(payload.error)record.providerError=clean(String(payload.error.message??payload.error.status??'error')).slice(0,1500);
        for(const candidate of payload.candidates??[]){
          if(candidate.finishReason)finishes.push(String(candidate.finishReason).slice(0,60));
          for(const part of candidate.content?.parts??[]){if(part.thought!==true&&typeof part.text==='string')answers.push(part.text);if(part.functionCall)functions.push(String(part.functionCall.name??'unknown').slice(0,120));}
        }
      }
      Object.assign(record,{receivedAt:new Date().toISOString(),finishes,functions,usage,feedback,answer:clean(answers.join(''))});
    }).catch(error=>{record.auditError=clean(String(error));}).finally(()=>{audits.delete(audit);void progress();});
    audits.add(audit);return response;
  }catch(error){record.error=clean(String(error));await progress();throw error;}
};
const app=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const dispatch=<T=unknown>(type:string,payload?:unknown)=>app.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>app.router.ask<T>(type,payload,'core.test');
const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
const configureBudget=async(runId?:string)=>{
  if(!option('budget-tokens',''))return;
  const maxTokens=Number(option('budget-tokens',''));assert(Number.isSafeInteger(maxTokens)&&maxTokens>=1000&&maxTokens<=600000,'Explicit acceptance budget must be 1000–600000 tokens.');
  const view=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');
  await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:view.revision,policy:{...view.policy,maxTokens},...runId?{runId}:{}});
  report.operatorPolicy={maxTokens,scope:runId?'Explicit operator recovery of the preserved run; not unattended initial completion.':'Isolated acceptance kernel, explicitly configured before the user prompt; product defaults unchanged.'};
};
let sessionId='',latest:CollaborationState|undefined;
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
let chatError:string|undefined,lastStatus='',lastConsole=0;
const book=async()=>{const source=await ask<ProjectSource>('system.project.source');assert(!JSON.stringify(source).includes(secret),'Secret cannot enter the uncompressed project');const blob=await serializeProject(source);await save('真实流程现场.e8',new Uint8Array(await blob.arrayBuffer()));};
const exportOutputs=async(current:CollaborationState)=>{
  const artifacts:Array<{cardId:string;name:string;skills:string[];index:number;title:string;file:string;characters:number;hanCharacters:number;outputEnvelope:boolean;hash:string}>=[];
  for(const card of current.run?.graph.cards??[]){
    const task:CollaborationTask=current.run!.tasks[card.id]!;
    for(const [index,output] of task.outputs.entries()){
      let body='';for(let start=0;start<output.length;start+=8192)body+=(await app.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start,length:Math.min(8192,output.length-start)})).text;
      const filename=String(artifacts.length+1).padStart(3,'0')+'-'+output.title.replace(/[<>:"/\\|?*]/gu,'_')+'.txt';await save(filename,body);
      let outputEnvelope=false;try{const parsed=JSON.parse(body.trim().replace(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/iu,'$1'));outputEnvelope=Array.isArray(parsed?.outputs)&&parsed.outputs.some((value:unknown)=>typeof value==='object'&&value!==null&&'body'in value);}catch{/* Plain prose is the required output here. */}
      artifacts.push({cardId:card.id,name:card.name,skills:card.agentOptions.skillIds,index,title:output.title,file:filename,characters:body.length,hanCharacters:[...body.matchAll(/\p{Script=Han}/gu)].length,outputEnvelope,hash:createHash('sha256').update(body).digest('hex')});
    }
  }
  const prose=artifacts.filter(output=>output.skills.some(id=>['builtin/fiction-longform','builtin/prose-writing'].includes(id)));
  report.artifacts=artifacts;
  const copiedUpstream=prose.filter(output=>{const card=current.run!.graph.cards.find(card=>card.id===output.cardId)!;return artifacts.some(source=>card.upstreamIds.includes(source.cardId)&&source.hash===output.hash);});
  const duplicateProse=prose.filter((output,index)=>prose.findIndex(other=>other.hash===output.hash)!==index);
  report.acceptance={flowCompleted:current.run?.state==='completed',proseOutputs:prose.length,wrappedProseOutputs:prose.filter(output=>output.outputEnvelope).length,copiedUpstreamOutputs:copiedUpstream.map(output=>output.title),duplicateProseOutputs:duplicateProse.map(output=>output.title),proseHanCharacters:prose.reduce((sum,output)=>sum+output.hanCharacters,0),requiredProseHanCharacters:requiredHan,counting:'Unicode Script=Han in actual saved chapter bodies; reviews and outlines excluded. Chapter headings inside bodies included. Verbatim upstream and repeated chapter hashes checked independently.'};
  return report.acceptance as {flowCompleted:boolean;proseHanCharacters:number;wrappedProseOutputs:number;copiedUpstreamOutputs:string[];duplicateProseOutputs:string[]};
};
try{
  await app.start();await dispatch('aiProvider.profile.save',profile);await dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:secret});
  if(option('resume','')){
    const path=resolve(option('resume',''));await dispatch('system.document.replace',await parseProject(new Blob([await readFile(path)])));
    const revision=await ask<{identity:{epoch:number}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:revision.identity.epoch});
    const existing=await state();assert(existing.run);report.resumedRunId=existing.run.id;report.recovery='Explicit operator resume after a preserved real-provider failure; not counted as unattended initial completion.';
    await configureBudget(existing.run.id);
    const manager=(await ask<AIAssistantState>('ai.state')).sessions.find(session=>session.title==='协作经理');sessionId=manager?.id??existing.graph.cards[0]!.sessionId;
    for(const task of Object.values(existing.run.tasks))if(task.status==='failed')await dispatch('ai.collaboration.retry@1',{runId:existing.run.id,cardId:task.cardId});
    if((await state()).run?.paused)await dispatch('ai.collaboration.control@1',{runId:existing.run.id,action:'resume'});
  }else{
  await configureBudget();
  const names=report.scenario==='existing-empty-chain'?['协作经理','大纲','卷纲','章纲','正文']:['协作经理'];
  const tasks:CollaborationPlan['tasks']=names.map((name,index)=>({ref:'role-'+index,name,instruction:'',upstreamRefs:index?['role-'+(index-1)]:[],inputNodeIds:[],memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,providerId:profile.id,agentOptions:{version:1,mode:'auto',skillIds:index?['builtin/'+['story-outline','volume-outline','chapter-outline','prose-writing'][index-1]]:['collaboration-manager']}}));
  const graph=await dispatch<CollaborationState['graph']>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});sessionId=graph.cards[0]!.sessionId;
  await dispatch('ai.assistant.openSession',{sessionId});
  const access=await ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId});await dispatch('ai.agent.toolsAccess.update@1',{sessionId,enabled:true,expectedRevision:access.revision});
  app.router.subscribeSignal('core.test','ai.status',event=>{const value=event.payload as {sessionId?:string;state:string;message?:string};if(value.sessionId===sessionId&&value.state==='error')chatError=value.message??'Manager failed';});
  await dispatch('ai.context.prepare',{sessionId,prompt,operation:'general',providerProfileId:profile.id,agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},autoStart:true});
  }
  const deadline=Date.now()+35*60000;
  while(Date.now()<deadline){
    latest=await state();if(latest.error)throw Error(latest.error);
    const tasks=Object.values(latest.run?.tasks??{}),snapshot=JSON.stringify({run:latest.run?.state,paused:latest.run?.paused,cards:latest.graph.cards.map(card=>({id:card.id,name:card.name,configured:Boolean(card.instruction.trim()),outputs:card.outputTitles.length})),tasks:tasks.map(task=>({id:task.cardId,attempt:task.attempt,status:task.status,sequence:task.sequence?.completed.length,error:task.error}))});
    if(snapshot!==lastStatus){lastStatus=snapshot;transitions.push({at:new Date().toISOString(),state:JSON.parse(snapshot)});await progress();}
    if(Date.now()-lastConsole>20000){lastConsole=Date.now();console.log(JSON.stringify({requests:requests.length,run:latest.run?.state??'manager',published:tasks.filter(task=>task.status==='published').length,total:tasks.length,last:requests.at(-1)?.finishes}));}
    if(chatError&&!latest.run)throw Error(chatError);
    const runtime=(await ask<AIAssistantState>('ai.state')).generationRuntimeBySession[sessionId];if(runtime?.state==='error'&&!latest.run)throw Error(runtime.message);
    const failed=tasks.find(task=>task.status==='failed');if(failed)throw Error('工作助手失败：'+failed.error);
    if(latest.run?.paused)throw Error('流程意外暂停');
    if(latest.run?.state==='completed')break;
    await pause(500);
  }
  assert.equal(latest?.run?.state,'completed','Real workflow did not complete before the acceptance deadline.');
  assert(latest.graph.cards.every(card=>card.instruction.trim()),'Manager left an empty instruction.');
  for(const card of latest.run.graph.cards){
    assert.equal(latest.run.tasks[card.id]!.status,'published');
  }
  const acceptance=await exportOutputs(latest);
  assert(acceptance.proseHanCharacters>=requiredHan,'Flow completed but actual saved novel prose is below the explicit acceptance target.');
  assert.equal(acceptance.wrappedProseOutputs,0,'Plain novel chapters must not be saved as outputs/body JSON envelopes.');
  assert.deepEqual(acceptance.copiedUpstreamOutputs,[],'An upstream outline was copied verbatim into a chapter.');
  assert.deepEqual(acceptance.duplicateProseOutputs,[],'A prior chapter was repeated verbatim.');
  report.configuration=latest.graph;report.run=latest.run;
  report.managerTranscript=(await ask<{text:string}>('ai.transcript',{sessionId})).text;
  report.passed=true;await book();
}catch(error){report.error=clean(error instanceof Error?error.message:String(error));const current=await state().catch(()=>undefined);report.state=current;if(current)await exportOutputs(current).catch(error=>{report.exportError=clean(String(error));});await book().catch(error=>{report.saveError=clean(String(error));});process.exitCode=1;}
finally{
  report.executionPolicy=await ask<CollaborationPolicyView>('ai.collaboration.policy@1').catch(()=>undefined);
  if(latest?.run?.state==='running')await dispatch('ai.collaboration.control@1',{runId:latest.run.id,action:'pause'}).catch(()=>undefined);
  for(const plugin of app.plugins.list().reverse())if(plugin.status==='active')await app.plugins.stop(plugin.id);
  await Promise.allSettled([...audits]);await writeTail;globalThis.fetch=originalFetch;
  report.finishedAt=new Date().toISOString();await save('report.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify({passed:report.passed,error:report.error,requests:requests.length,output:directory}));
}

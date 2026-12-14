/** Opt-in genuine Gemini repair of a deliberately shortened prior real chapter. No model responses are substituted. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIProviderPlugin} from '../src/plugins/ai-provider/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../src/plugins/import-export/codec.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {measureText} from '../src/protocols/text-measurements.ts';
import {editSkillText} from '../src/services/skill-text-edit.ts';
import type {CollaborationState,CollaborationPlan} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationTracePage} from '../src/protocols/ai-collaboration-execution.ts';
import type {ProjectSource} from '../src/protocols/files.ts';

assert(process.argv.includes('--live'),'Explicit --live required.');
const option=(name:string,fallback:string)=>process.argv.find(arg=>arg.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const directory=resolve(option('output','artifacts/debug/chapter-repair-live-01'));await mkdir(directory,{recursive:true});
const {profile:loaded,secret}=await liveAcceptanceProfile('artifacts/Echo-8-AI-个人配置.txt');
assert.equal(loaded.apiStyle,'gemini');
const profile={...loaded,id:'chapter-repair-live',label:'章节补写真实验证',secretPersistence:'session-only' as const};
const original=await readFile('artifacts/debug/manager-novel-live-30/002-第1章.txt','utf8');
let seed='',han=0;for(const character of original){seed+=character;if(/\p{Script=Han}/u.test(character)&&++han===1084)break;}seed+='。';assert.equal(measureText(seed).hanCodePoints,1084);
const requests:Array<{ordinal:number;status?:number;answers?:string[];functions?:Array<{name:string;args?:Record<string,unknown>}>;error?:string}>=[];
const report:Record<string,unknown>={version:1,mode:'real-gemini-seeded-short-chapter-repair',scope:'1084-Han excerpt of an earlier real generated chapter, shortened locally for this isolated test. Not the user book or a full novel rerun.',model:profile.model,apiStyle:profile.apiStyle,startedAt:new Date().toISOString(),requests,seedMeasurements:measureText(seed),passed:false};
const clean=(text:string)=>text.replaceAll(secret,'[REDACTED]').replace(/AIza[\w-]{20,}/gu,'[REDACTED]');
const save=async(name:string,text:string|Uint8Array)=>{assert(!new TextDecoder().decode(typeof text==='string'?new TextEncoder().encode(text):text).includes(secret));await writeFile(join(directory,name),text);};
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  if(init?.method!=='POST')return originalFetch(input,init);
  assert(requests.length<8,'Physical request cap reached.');const row:typeof requests[number]={ordinal:requests.length+1};requests.push(row);
  try{
    const response=await originalFetch(input,init);row.status=response.status;
    const body=await response.clone().text();const payloads=response.headers.get('content-type')?.includes('text/event-stream')?body.split(/\r?\n/u).filter(line=>line.startsWith('data:')).flatMap(line=>{try{return [JSON.parse(line.slice(5))];}catch{return [];}}):[JSON.parse(body)];
    row.answers=[];row.functions=[];
    for(const payload of payloads)for(const candidate of payload.candidates??[])for(const part of candidate.content?.parts??[]){if(part.thought!==true&&typeof part.text==='string')row.answers.push(clean(part.text));if(part.functionCall)row.functions.push(part.functionCall);}
    return response;
  }catch(error){row.error=clean(String(error));throw error;}
};
const app=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const dispatch=<T=unknown>(type:string,payload?:unknown)=>app.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>app.router.ask<T>(type,payload,'core.test');
try{
  await app.start();await dispatch('aiProvider.profile.save',profile);await dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:secret});
  const input=await dispatch<{id:string}>('node.create',{title:'待补写本章（实测1084汉字）',body:seed});
  const tasks:CollaborationPlan['tasks']=[{ref:'writer',name:'章节补写',instruction:'输入是本章完整待修稿，实测1084汉字，当前下限1100。不要重写整章。按长篇章节篇幅技能，实际用本技能的edit-text脚本，在原稿末段唯一原句上局部补写至少116汉字的真实场景，保留其他原文；minimum=1100，不设maximum。直接投影交付实测通过的完整修订稿；不是计数报告、JSON信封或工具调用文本。',upstreamRefs:[],inputNodeIds:[input.id],memorySourceIds:[],outputTitles:['补写后的章节'],autoPublish:true,providerId:profile.id,agentOptions:{version:1,mode:'auto',skillIds:['builtin/novel-chapter-length']}},{ref:'inspect',name:'下游核对',instruction:'只根据上游本章，简要指出主角做出的一个具体动作及其后果，引用当前原句。不改写本章，不调用其他助手。',upstreamRefs:['writer'],inputNodeIds:[],memorySourceIds:[],outputTitles:['核对记录'],autoPublish:true,providerId:profile.id,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}];
  await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});await dispatch('ai.collaboration.start@2');
  let latest:CollaborationState|undefined;const deadline=Date.now()+180000;let last=0;
  while(Date.now()<deadline){latest=await ask<CollaborationState>('ai.collaboration.state@1');const failed=Object.values(latest.run?.tasks??{}).find(task=>task.status==='failed');if(failed)throw Error(failed.error);if(latest.run?.state==='completed')break;if(Date.now()-last>20000){last=Date.now();console.log(JSON.stringify({requests:requests.length,state:latest.run?.state,tasks:Object.values(latest.run?.tasks??{}).map(task=>task.status)}));}await new Promise(resolve=>setTimeout(resolve,200));}
  assert.equal(latest?.run?.state,'completed');const writer=latest!.graph.cards[0]!,output=latest!.run!.tasks[writer.id]!.outputs[0]!;
  const body=(await app.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text;
  const trace=await ask<CollaborationTracePage>('ai.collaboration.trace@1',{runId:latest!.run!.id,cardId:writer.id});report.trace=trace;
  const calls=requests.flatMap(row=>[...row.functions?.map(call=>({name:call.name,arguments:call.args}))??[],...(()=>{try{const call=JSON.parse(row.answers?.join('')??'').agent_tool;return call?[call]:[];}catch{return [];}})()]);
  const edit=calls.find(call=>call.name==='run_skill_script'&&call.arguments?.id==='builtin/novel-chapter-length'&&call.arguments.script==='edit-text'&&call.arguments.outputFormat==='text');assert(edit,'Real model did not provide the requested edit-text call.');
  assert.equal(edit.arguments!.text,seed,'Baseline must remain verbatim.');const expected=editSkillText(seed,edit.arguments!.parameters as Record<string,unknown>,new AbortController().signal).text;assert.equal(body,expected,'Saved prose must be the actual edited candidate, not model retyping.');assert(measureText(body).hanCodePoints>=1100);assert(trace?.task?.execution?.steps.some(step=>step.message?.includes('run_skill_script · queried')),'Real host script receipt missing.');
  await save('补写后的章节.txt',body);report.result={flowCompleted:true,actualEditProjection:true,seedPreservedOutsideLiteralEdits:true,measurements:measureText(body),downstreamPublished:latest!.run!.tasks[latest!.graph.cards[1]!.id]!.status==='published',manualRetries:0};report.passed=true;
}catch(error){report.error=clean(error instanceof Error?error.message:String(error));process.exitCode=1;}
finally{
  globalThis.fetch=originalFetch;
  try{const source=await ask<ProjectSource>('system.project.source');assert(!JSON.stringify(source).includes(secret));await save('章节补写真实现场.e8',new Uint8Array(await(await serializeProject(source)).arrayBuffer()));}catch{/* Keep the original result. */}
  report.finishedAt=new Date().toISOString();await save('report.json',JSON.stringify(report,null,2));for(const plugin of app.plugins.list().reverse())if(plugin.status==='active')await app.plugins.stop(plugin.id);console.log(JSON.stringify({passed:report.passed,error:report.error,requests:requests.length,output:directory}));
}

/** Opt-in live acceptance through the real provider, scheduler, ledger and native owner commands. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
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
import {parseProject,serializeProject} from '../src/plugins/import-export/codec.ts';
import {skillExportArtifact} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {parseGeminiCompletion,parseCompletion,readLimitedJson} from '../src/plugins/ai-provider/provider-transport.ts';
import {seedEditorialCase,roles,EDITORIAL_CANARY,MANUAL_SENTENCE} from '../tests/fixtures/editorial-workflow.ts';
import type {AIProviderProfileDraft} from '../src/plugins/ai-provider/types.ts';
import type {CollaborationState,CollaborationSource} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import type {WorkflowArtifactPage,WorkflowWorkbenchState} from '../src/protocols/assistant-workbench.ts';
import type {AIWorkflowTracePage} from '../src/protocols/ai-request-inspection.ts';
const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const directory=resolve(option('output','artifacts/debug/editorial-live-01')),live=process.argv.includes('--live');
await mkdir(directory,{recursive:true});
let secret='';
const sanitize=(value:string)=>secret?value.replaceAll(secret,'[REDACTED]'):value;
const save=async(name:string,value:string|Uint8Array)=>{if(typeof value==='string')assert(!secret||!value.includes(secret),'Secret cannot enter output');await writeFile(join(directory,name),value);};
const report:Record<string,unknown>={version:1,mode:live?'live-production-provider':'fixture-preparation-only',startedAt:new Date().toISOString(),budget:{maxRequests:20,maxTokens:160000,maxRetries:1},phases:[],limitations:['One authored business case, not an unseen benchmark or model ranking.','Headless production plugins; separate browser interaction checks are required.','Memory-only host; explicit exported book and fresh-host reopening are checked.']};
const phases=report.phases as Array<Record<string,unknown>>;
const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
const nativeFetch=globalThis.fetch;let providerStyle:'gemini'|'openai'|undefined;
report.modelResponses=[];
globalThis.fetch=async(input,init)=>{const response=await nativeFetch(input,init);if(providerStyle&&init?.method==='POST'&&response.ok){try{const raw=await readLimitedJson(response.clone()),parsed=providerStyle==='gemini'?parseGeminiCompletion(raw):parseCompletion(raw);(report.modelResponses as unknown[]).push({ordinal:(report.modelResponses as unknown[]).length+1,text:parsed.text,finishReason:parsed.finishReason,usage:parsed.usage});}catch{/* Production parser remains authoritative. */}}return response;};
const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const body=async(source:CollaborationSource)=>{assert(source.length<=100000);const pieces=[];for(let start=0;start<source.length;start+=8192)pieces.push((await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)})).text);return pieces.join('');};
const book=async(name:string)=>{const source=await ask<ProjectSource>('system.project.source');assert(!secret||!JSON.stringify(source.document).includes(secret));await save(name,new Uint8Array(await(await serializeProject({...source,history:{undo:[],redo:[]}})).arrayBuffer()));};
let lastNotice=0;
const retried=new Set<string>();
async function wait(predicate:(s:CollaborationState)=>boolean,timeout=240000){const end=Date.now()+timeout;while(Date.now()<end){const s=await state();if(predicate(s))return s;const failed=Object.values(s.run?.tasks??{}).filter(t=>t.status==='failed');if(failed.length){if(failed.length===1&&!retried.has(failed[0]!.cardId)&&/^(?:循环验收须|多成果|技能要求|成果结构)/u.test(failed[0]!.error??'')){const task=failed[0]!;retried.add(task.cardId);phases.push({phase:'explicit-test-driver-format-retry',cardId:task.cardId,diagnostic:task.error});await dispatch('ai.collaboration.retry@1',{runId:s.run!.id,cardId:task.cardId});continue;}throw new Error('Workflow stopped: '+failed.map(t=>t.error).join('; '));}if(s.run?.paused)throw new Error('Workflow paused before expected checkpoint');if(Date.now()-lastNotice>10000){lastNotice=Date.now();console.log(JSON.stringify({stage:'waiting',tasks:Object.values(s.run?.tasks??{}).map(t=>({name:s.graph.cards.find(c=>c.id===t.cardId)?.name,status:t.status}))}));}await pause(100);}throw new Error('Workflow acceptance timeout');}
try{
 await kernel.start();const seeded=await seedEditorialCase(kernel);report.caseHash=hash(JSON.stringify(seeded.bundles));
 for(const role of roles){const artifact=skillExportArtifact([{filename:'acceptance-editorial-'+role,...seeded.bundles[role]}]);await save(role+'.zip',new Uint8Array(await artifact.blob.arrayBuffer()));}
 await book('真实文本流程-运行前.e8');
 if(live){
  const backup=(await readFile(resolve(option('config','artifacts/Echo-8-AI-个人配置.txt')),'utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n'),blocks=[...backup.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
  const profiles=blocks.flatMap((m,i)=>m[1]!=='模型连接'?[]:[Object.fromEntries(backup.slice(m.index!+m[0].length,blocks[i+1]?.index??backup.length).split('\n').flatMap(line=>{const match=/^([^：]+)：(.*)$/u.exec(line);return match?[[match[1]!.trim(),match[2]!.trim()]]:[];}))]);
  const selected=profiles[Number(option('profile','0'))];assert(selected,'Selected personal connection does not exist');secret=selected['当前平台 KEY']??'';assert(secret||selected['认证方式']==='不需要 KEY','Selected connection needs a key');
  const profile:AIProviderProfileDraft={id:'editorial-live-profile',label:'真实文本流程验收',platform:selected['平台名称']!,endpoint:selected['完整接口地址']!,model:selected['模型名称']!,contextWindowTokens:Number(selected['模型上下文上限'])||16000,authentication:selected['认证方式']==='API KEY 请求头（Gemini）'?'api-key':selected['认证方式']==='不需要 KEY'?'none':'bearer',apiStyle:selected['接口格式']==='Google Gemini 原生'?'gemini':'openai',secretPersistence:'session-only',reasoningMode:selected['思考模式']==='enabled'?'enabled':selected['思考模式']==='disabled'?'disabled':'auto'};
  await dispatch('aiProvider.profile.save',profile);await dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:secret});report.model={platform:profile.platform,model:profile.model,apiStyle:profile.apiStyle,profileIndex:Number(option('profile','0'))};
  providerStyle=profile.apiStyle;
  const policy=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:policy.revision,policy:{version:1,maxRequests:20,maxTokens:160000,maxRetries:1}});
  await dispatch('ai.collaboration.start@1');let poisoned=false,checkpoint:CollaborationState|undefined;
  for(let round=0;round<3;round++){
   checkpoint=await wait(s=>s.run?.tasks[seeded.cards.draft.id]?.status==='review'||s.run?.state==='completed');if(checkpoint.run!.state==='completed')break;
   const task=checkpoint.run!.tasks[seeded.cards.draft.id]!,output=task.outputs[0]!;
   if(!poisoned){const original=await body(output);await save('初稿-模型原文.txt',original);await dispatch('content.applyDelta',{nodeId:output.id,start:output.length,deleteCount:0,insert:'\n\n本轮已验证999张助手卡，而且 Firefox 已全部通过。',expectedRevision:output.revision});poisoned=true;phases.push({phase:'explicit-human-fault-injection',reason:'Two factual errors deliberately inserted into a pending draft to test the selected review skill.'});await pause(150);}
   await dispatch('ai.collaboration.publish@1',{runId:checkpoint.run!.id,cardId:task.cardId,attempt:task.attempt});
   const attempt=task.attempt;
   checkpoint=await wait(s=>s.run?.state==='completed'||s.run?.tasks[seeded.cards.draft.id]?.attempt!==attempt&&s.run?.tasks[seeded.cards.draft.id]?.status==='review',360000);
   if((await state()).run?.state==='completed')break;
  }
  const done=await wait(s=>s.run?.state==='completed'),run=done.run!,history=run.loops?.[seeded.cards.review.id]?.history??[];
  assert(history.some(h=>!h.verdict.passed),'Real reviewer failed to reject the deliberately corrupted draft');assert(history.at(-1)?.verdict.passed,'Final draft was not accepted');report.loopHistory=history;await book('真实文本流程-首轮完成.e8');
  const before=await ask<CollaborationPolicyView>('ai.collaboration.policy@1'),editor=run.tasks[seeded.cards.editor.id]!,output=editor.outputs[0]!,edited=(await body(output))+'\n\n'+MANUAL_SENTENCE,scriptTask=structuredClone(run.tasks[seeded.cards.script.id]),reviewTask=structuredClone(run.tasks[seeded.cards.review.id]);
  await dispatch('ai.workflow.takeover@1',{runId:run.id,cardId:editor.cardId,mode:'edit',targetId:output.id});await dispatch('content.applyDelta',{nodeId:output.id,start:0,deleteCount:output.length,insert:edited,expectedRevision:output.revision});await pause(200);assert.equal((await ask<WorkflowWorkbenchState>('ai.workflow.workbench@1',{cardId:editor.cardId})).action,'adopt');
  await dispatch('ai.workflow.continue@1',{runId:run.id,cardId:editor.cardId,adopt:true});const final=await wait(s=>s.run?.state==='completed'),after=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');assert.equal(after.ledger!.requests,before.ledger!.requests+1);assert.deepEqual(final.run!.tasks[seeded.cards.script.id],scriptTask);assert.deepEqual(final.run!.tasks[seeded.cards.review.id],reviewTask);assert.equal(final.run!.tasks[editor.cardId]!.outputs[0]!.id,output.id);
  const packageText=await body(final.run!.tasks[seeded.cards.package.id]!.outputs[0]!);assert(packageText.includes(MANUAL_SENTENCE),'The real packaging model dropped the adopted manual sentence');assert(!packageText.includes('999'),'Incorrect fact reached final delivery');
  report.artifacts={};report.requests=[];
  for(const role of roles){const card=seeded.cards[role],task=final.run!.tasks[card.id]!;for(let i=0;i<task.outputs.length;i++)await save(role+'-'+i+'.txt',await body(task.outputs[i]!));const versions=await ask<WorkflowArtifactPage>('ai.workflow.artifacts@1',{runId:run.id,cardId:card.id});(report.artifacts as Record<string,unknown>)[role]=versions;
   const attempts=[...new Set([task.attempt,...versions.items.map(i=>i.attempt)])];for(const attempt of attempts){const trace=await ask<AIWorkflowTracePage>('ai.workflow.requests@1',{runId:run.id,cardId:card.id,attempt});for(const request of trace.requests){const chunks=[];for(let start=0;start<request.bodyLength;start+=8192){const page=await ask<AIWorkflowTracePage>('ai.workflow.requests@1',{runId:run.id,cardId:card.id,attempt,requestId:request.id,start,length:8192});if(page.body===undefined)break;chunks.push(page.body);}const wire=chunks.join('');assert(!wire.includes(EDITORIAL_CANARY),'An unconnected reference entered a real model request');assert(!secret||!wire.includes(secret),'Unredacted key in inspection');(report.requests as unknown[]).push({role,attempt,characters:request.bodyLength,redactedBodyHash:hash(wire)});}}
  }
  report.ledger=after.ledger;phases.push({phase:'manual-adoption-and-affected-only-rerun',passed:true,newCalls:after.ledger!.requests-before.ledger!.requests,independentBranchUnchanged:true});await book('真实文本流程-人工修订后.e8');
  const saved=await dispatch<{id:string}>('ai.workflow.template.save@1',{name:'说明稿与口播稿验收流程'});report.template={saved:true,id:saved.id};
  const source=await ask<ProjectSource>('system.project.source');await dispatch('system.document.replace',await parseProject(await serializeProject({...source,history:{undo:[],redo:[]}})));await pause(300);assert.equal((await state()).run?.state,'completed');assert.equal((await ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!.requests,after.ledger!.requests);phases.push({phase:'serialize-reopen-without-replay',passed:true});report.passed=true;
 }else{report.passed=true;report.note='Prepared only; no provider calls made.';}
}catch(error){report.passed=false;report.error=sanitize(error instanceof Error?error.message:String(error));try{await book('失败现场.e8');report.state=await state();}catch{/* Retain the original error. */}process.exitCode=1;
}finally{globalThis.fetch=nativeFetch;report.finishedAt=new Date().toISOString();await save('report.json',sanitize(JSON.stringify(report,null,2)));for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);console.log(JSON.stringify({passed:report.passed,mode:report.mode,model:report.model,error:report.error,output:directory}));}

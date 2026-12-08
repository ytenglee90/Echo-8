/** Opt-in real provider test. No generated answer is substituted by a fixture. */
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
import {parseProject,serializeProject} from '../src/plugins/import-export/codec.ts';
import {readLimitedJson,parseCompletion,parseGeminiCompletion} from '../src/plugins/ai-provider/provider-transport.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import {PROFESSIONAL_LIBRARY_VERSION} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import {measureText} from '../src/services/text-measurements.ts';
import {executeScriptProgram,parseScriptProgram} from '../src/services/skill-script-program.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import type {CollaborationState,CollaborationPlan,CollaborationSource} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import type {SkillRecordState} from '../src/protocols/skill-scripts.ts';

assert(process.argv.includes('--live'),'Explicit --live required');
const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const output=resolve(option('output','artifacts/debug/skill-depth-live-01'));await mkdir(output,{recursive:true});
const {profile,secret}=await liveAcceptanceProfile(resolve('artifacts/Echo-8-AI-个人配置.txt'),Number(option('profile','0')));
const report:Record<string,unknown>={version:1,libraryVersion:PROFESSIONAL_LIBRARY_VERSION,librarySha256:createHash('sha256').update(JSON.stringify(PROFESSIONAL_SKILLS)).digest('hex'),model:profile.model,requests:[],phases:[],limitations:['Authored fictional scenario, not an unseen benchmark.','One real model performs separate role calls.','Tool correctness does not imply literary or factual correctness.']};
const requests=report.requests as Array<Record<string,unknown>>,phases=report.phases as Array<Record<string,unknown>>;
let phase='prepare',nextSend=0;const original=globalThis.fetch;
const clean=(s:string)=>secret?s.replaceAll(secret,'[REDACTED]'):s;
globalThis.fetch=async(input,init)=>{
 if(init?.method!=='POST')return original(input,init);assert(requests.length<50,'Safety request cap');
 const at=Math.max(Date.now(),nextSend);nextSend=at+6200;if(at>Date.now())await new Promise(r=>setTimeout(r,at-Date.now()));init.signal?.throwIfAborted();
 const row:Record<string,unknown>={ordinal:requests.length+1,phase};requests.push(row);
 let gemini=false;if(typeof init.body==='string'){const data=JSON.parse(init.body);gemini=!!data.contents;row.messages=gemini?{systemInstruction:data.systemInstruction,contents:data.contents}:data.messages;}
 try{const response=await original(input,init);row.status=response.status;if(response.ok){let data:unknown;try{data=await readLimitedJson(response.clone());const parsed=gemini?parseGeminiCompletion(data):parseCompletion(data);Object.assign(row,{text:parsed.text,toolCalls:parsed.toolCalls,finishReason:parsed.finishReason,usage:parsed.usage});}catch{row.parseFailed=true;const d=data as {candidates?:Array<{finishReason?:string;finishMessage?:string}>};row.providerError=d?.candidates?.map(c=>({finishReason:c.finishReason,finishMessage:c.finishMessage}));}}return response;}catch(e){row.error=clean(String(e));throw e;}
};
// Keep the production plugin graph, provider transport and native executor unchanged.
const app=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const dispatch=<T=unknown>(type:string,payload?:unknown)=>app.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>app.router.ask<T>(type,payload,'core.test');
const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
const stop=async()=>{for(const p of app.plugins.list().reverse())if(p.status==='active')await app.plugins.stop(p.id);};
async function save(name:string,value:unknown){const text=typeof value==='string'?value:JSON.stringify(value,null,2);assert(!secret||!text.includes(secret));await writeFile(join(output,name),text,'utf8');}
async function body(source:CollaborationSource){let text='';for(let start=0;start<source.length;start+=8192)text+=(await app.capabilities.request<{text:string}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)})).text;return text;}
async function book(name:string){const source=await ask<ProjectSource>('system.project.source');assert(!secret||!JSON.stringify(source).includes(secret));const blob=await serializeProject(source);await writeFile(join(output,name),new Uint8Array(await blob.arrayBuffer()));return blob;}
async function wait(){let last=0;const retries=new Map<string,number>(),until=Date.now()+720000;while(Date.now()<until){const s=await state();if(s.run?.state==='completed')return s;const failed=Object.values(s.run?.tasks??{}).find(t=>t.status==='failed');if(failed){const count=retries.get(failed.cardId)??0;if(count<1&&/HTTP (?:429|50[0234])|terminated|Gemini 返回了空内容|模型工具调用格式无效/u.test(failed.error??'')){retries.set(failed.cardId,count+1);phases.push({phase,explicitRetry:failed.error});await new Promise(r=>setTimeout(r,15000));await dispatch('ai.collaboration.retry@1',{runId:s.run!.id,cardId:failed.cardId});continue;}throw Error('Workflow failed: '+failed.error);}
 if(Date.now()-last>15000){last=Date.now();process.stdout.write(JSON.stringify({phase,requests:requests.length,tasks:Object.values(s.run?.tasks??{}).map(t=>[s.graph.cards.find(c=>c.id===t.cardId)?.name,t.status])})+'\n');}await new Promise(r=>setTimeout(r,150));}throw Error('Live workflow timed out');}
try{
 await app.start();await dispatch('aiProvider.profile.save',{...profile,id:'depth-live',label:'技能深度实测'});await dispatch('aiProvider.setSessionKey',{profileId:'depth-live',apiKey:secret});
 const resume=option('resume','');
 if(resume){const previous=JSON.parse(await readFile(resolve(resume,'report.json'),'utf8'));assert.equal(previous.librarySha256,report.librarySha256,'Resume requires exactly the same skill build');requests.push(...previous.requests);report.inheritedRequests=requests.length;report.resumeSource=resume;await dispatch('system.document.replace',await parseProject(new Blob([new Uint8Array(await readFile(resolve(resume,'失败现场.e8')))])));const snap=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:snap.identity.epoch});assert.equal((await state()).run?.state,'completed');}
 else{
 const brief=await dispatch<{id:string}>('node.create',{title:'本次委托',body:'写一场冷静克制的工坊夜景，汉字数500至700（不含标点，可无标题）。主角学徒林砚采用有限视角；师父周衡严厉，却须通过可观察行动帮助林砚看清细小零件。铜钥匙始终在周衡手里。08:20到08:27之内结束，最后只到门外有人敲门，门不能打开、不揭示来人身份、不替周衡直述内心。保留下一章可能追查停钟的空间。所有新增情节为本次原创方案。'});
 const initial=await dispatch<{id:string}>('node.create',{title:'原始状态',body:JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]})});
 const author=await dispatch<{id:string}>('node.create',{title:'人工修订',body:'目前没有额外修改。'});
 const task=(ref:string,name:string,instruction:string,skill:string,upstreamRefs:string[]=[],extra:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name,instruction:instruction+' 工具调用时整段只输出一条JSON信封，不能前后附说明或连续多个JSON。收到真实回执后再完成任务，禁止只说将要做。',upstreamRefs,inputNodeIds:[brief.id,...extra],memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:['builtin/'+skill]}});
 const tasks=[
 task('plan','结构方案','读specialist-handbook.md及相关方法，交付180字以内场景结构计划，明确停止点与不能揭示的信息。','story-structure-specialist'),
 task('write','场景正文','读chapter-drafting.md和script-operations.md，依据委托与上游计划写本场正文。必须实际调用inspect-text检查最终候选500至700汉字，必要时修改后重新计算；最终仅输出已检查的完整正文，不输出检查报告。','fiction-longform',['plan']),
 task('state','状态提取','读specialist-handbook.md、state-records.md、script-operations.md和state-template.json。对正文提取一条event记录，objective为本场确已发生的事件，readerKnown只写读者确知；来源含实际来源ID与修订。本卡只输出状态JSON。必须调用validate-state，再propose-state生成候选；propose-state同次调用在顶层加outputPath:["candidate"]，让应用直接采用真实结果结束本卡，不能由你重抄或删除operations。原始状态作为初始输入。','chapter-fact-extractor',['write'],[initial.id]),
 task('next','续写交接','先读specialist-handbook.md与script-operations.md。对上游状态实际调用query-state查event记录，输出150字以内可支持的当前状态和下一场注意事项。人工修订资料有额外保留句时须原样包含。不得打开门或猜来人。','manuscript-librarian',['state'],[author.id]),
 ];
 await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});
 const policy=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:policy.revision,policy:{version:1,maxRequests:45,maxTokens:450000,maxRetries:2}});
 phase='initial';await dispatch('ai.collaboration.start@1');}
 let done=await wait();const results:Record<string,string>={};for(const card of done.graph.cards){results[card.name]=await body(done.run!.tasks[card.id]!.outputs[0]!);await save(card.name+'.txt',results[card.name]);}report.outputs=results;
 const measures=measureText(results['场景正文']!);report.measurements=measures;assert(measures.hanCodePoints>=500&&measures.hanCodePoints<=700,'Real model did not satisfy exact length');
 const current:SkillRecordState=JSON.parse(results['状态提取']!);assert.equal(current.revision,1);assert.equal(current.records.length,1);assert.equal(current.records[0]!.kind,'event');
 const actualCalls=requests.flatMap(q=>(q.toolCalls??[]) as Array<{name:string;arguments:string}>).filter(c=>c.name==='run_skill_script').map(c=>JSON.parse(c.arguments));
 const proposal=actualCalls.findLast(c=>c.script==='propose-state'&&c.outputPath?.[0]==='candidate');assert(proposal,'State must use an actual direct-result submission');
 const program=parseScriptProgram(PROFESSIONAL_SKILLS.find(s=>s.id==='builtin/chapter-fact-extractor')!.files.find(f=>f.path==='scripts/propose-state.json')!.text);
 const oracle=await executeScriptProgram(program,[JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]})],proposal.parameters,new AbortController().signal) as {candidate:SkillRecordState};assert.deepEqual(current,oracle.candidate,'Final state must exactly equal the real computed candidate, including idempotency ledger');report.exactStateProjection=true;
 for(const id of ['inspect-text','propose-state','validate-state','query-state'])assert(actualCalls.some(c=>c.script===id),'No actual invocation of '+id);
 const producer=done.graph.cards.find(c=>c.name==='状态提取')!,consumer=done.graph.cards.find(c=>c.name==='续写交接')!,out=done.run!.tasks[producer.id]!.outputs[0]!,before=structuredClone(done.run!.tasks),count=requests.length;
 phase='manual-adoption';await dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:producer.id,mode:'edit',targetId:out.id});
 current.records[0]!.fields.objective=String(current.records[0]!.fields.objective)+'；作者人工确认：钥匙仍归周衡保管。';current.revision++;current.records[0]!.revision++;
 await dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:JSON.stringify(current),expectedRevision:out.revision});
 const saved=await book('人工改稿-暂停待采用.e8');await dispatch('system.document.replace',await parseProject(saved));const snap=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:snap.identity.epoch});assert.equal(requests.length,count);
 await dispatch('ai.workflow.continue@1',{runId:done.run!.id,cardId:producer.id,adopt:true});done=await wait();assert.deepEqual(done.run!.tasks[done.graph.cards[0]!.id],before[done.graph.cards[0]!.id]);assert.deepEqual(done.run!.tasks[done.graph.cards[1]!.id],before[done.graph.cards[1]!.id]);
 const modified=await body(done.run!.tasks[producer.id]!.outputs[0]!);assert.equal(JSON.parse(modified).records[0].fields.objective,current.records[0]!.fields.objective);assert.deepEqual(JSON.parse(modified).operations,current.operations);report.manual={requestsAdded:requests.length-count,preservedPlanAndDraft:true,adoptedState:JSON.parse(modified),consumer:await body(done.run!.tasks[consumer.id]!.outputs[0]!)};
 await book('真实模型-技能工具与状态续跑.e8');report.workflowPassed=true;report.passed=true;
}catch(error){report.passed=false;report.error=clean(error instanceof Error?error.stack??error.message:String(error));process.exitCode=1;try{await book('失败现场.e8');}catch{/* preserve report regardless */}}
finally{report.finishedAt=new Date().toISOString();await stop();await save('report.json',report);globalThis.fetch=original;process.stdout.write(JSON.stringify({passed:report.passed,requests:requests.length,error:report.error,output})+'\n');}

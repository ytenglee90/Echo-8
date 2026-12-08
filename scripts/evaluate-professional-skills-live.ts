/** Opt-in authored quality cases through production model transport, skills, native links and executor. */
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
import {parseGeminiCompletion,parseCompletion,readLimitedJson} from '../src/plugins/ai-provider/provider-transport.ts';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import {parseCollaborationJSON} from '../src/plugins/ai-assistant/collaboration-format.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {measureText} from '../src/services/text-measurements.ts';
import {CREATIVE_BRIEF,INJECTED_ERROR,MANUAL_CREATIVE_LINE,SHORT_BRIEF,ARCHIVE_SOURCE,TREND_SAMPLE,SOURCE_PACKET,qualityTask,creativeTasks} from '../tests/fixtures/professional-quality-cases.ts';
import type {AIProviderProfileDraft} from '../src/plugins/ai-provider/types.ts';
import type {CollaborationPlan,CollaborationState,CollaborationSource} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import type {ProjectSource} from '../src/protocols/files.ts';
import type {ContentSummary} from '../src/protocols/content.ts';

const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const output=resolve(option('output','artifacts/debug/professional-live-01')),live=process.argv.includes('--live');await mkdir(output,{recursive:true});
const report:Record<string,unknown>={version:1,live,startedAt:new Date().toISOString(),libraryHash:createHash('sha256').update(JSON.stringify(PROFESSIONAL_SKILLS)).digest('hex'),requests:[],phases:[],limitations:['Authored fictional cases, not an unseen benchmark.','One configured real model; different roles use separate calls, not different model families.','Fault injection and manual revisions are explicitly recorded, never substituted model responses.']};
const phases=report.phases as Array<Record<string,unknown>>,requests=report.requests as Array<Record<string,unknown>>;
let secret='',profile:AIProviderProfileDraft|undefined,reviewProfile:AIProviderProfileDraft|undefined,reviewSecret='',currentPhase='prepare';
let kernel!:ApplicationKernel;
const clean=(text:string)=>[secret,reviewSecret].filter(Boolean).reduce((value,key)=>value.replaceAll(key,'[REDACTED]'),text);
async function save(name:string,value:string|Uint8Array){const text=new TextDecoder().decode(typeof value==='string'?new TextEncoder().encode(value):value);assert([secret,reviewSecret].filter(Boolean).every(key=>!text.includes(key)),'Secret must not enter artifacts');await writeFile(join(output,name),value);}
const originalFetch=globalThis.fetch;
let nextSend=0;
globalThis.fetch=async(input,init)=>{
  if(init?.method!=='POST')return originalFetch(input,init);
  const scheduled=Math.max(Date.now(),nextSend);nextSend=scheduled+6000;
  if(scheduled>Date.now())await new Promise(r=>setTimeout(r,scheduled-Date.now()));init.signal?.throwIfAborted();
  assert(requests.length<60,'Live request safety cap exceeded');const record:Record<string,unknown>={ordinal:requests.length+1,phase:currentPhase,sentAt:new Date().toISOString()};requests.push(record);
  let style=profile?.apiStyle;if(typeof init.body==='string'){try{const payload=JSON.parse(init.body);style=payload.contents?'gemini':'openai';record.style=style;record.sentMessages=style==='gemini'?{systemInstruction:payload.systemInstruction,contents:payload.contents}:payload.messages;}catch{record.requestAuditUnavailable=true;}}
  try{const response=await originalFetch(input,init);record.status=response.status;
    if(response.ok&&profile){try{const raw=await readLimitedJson(response.clone()),parsed=style==='gemini'?parseGeminiCompletion(raw):parseCompletion(raw);Object.assign(record,{text:parsed.text,finishReason:parsed.finishReason,usage:parsed.usage});}catch{record.auditParseFailed=true;}}
    return response;
  }catch(error){record.error=clean(error instanceof Error?error.message:String(error));throw error;}
};
const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const stop=async()=>{if(kernel)for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);};
async function start(){kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();if(reviewProfile){await dispatch('aiProvider.profile.save',reviewProfile);await dispatch('aiProvider.setSessionKey',{profileId:reviewProfile.id,apiKey:reviewSecret});}if(profile){await dispatch('aiProvider.profile.save',profile);await dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:secret});}}
async function book(name:string){const source=await ask<ProjectSource>('system.project.source');assert([secret,reviewSecret].filter(Boolean).every(key=>!JSON.stringify(source).includes(key)));const bytes=new Uint8Array(await(await serializeProject({...source,history:{undo:[],redo:[]}})).arrayBuffer());await save(name,bytes);return bytes;}
const withReviewers=(tasks:CollaborationPlan['tasks'])=>tasks.map(task=>({...task,...reviewProfile&&task.loop?{providerId:reviewProfile.id}:{}}));
async function body(source:CollaborationSource){const parts=[];assert(source.length<=48000);for(let start=0;start<source.length;start+=8192)parts.push((await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)})).text);return parts.join('');}
async function reopen(bytes:Uint8Array){const count=requests.length;await stop();await start();await dispatch('system.document.replace',await parseProject(new Blob([new Uint8Array(bytes)])));await delay(200);assert.equal(requests.length,count);phases.push({phase:currentPhase,action:'fresh-host-reopen',requestsAdded:0});}
let lastNotice=0;const retries=new Map<string,number>();
async function wait(check:(s:CollaborationState)=>boolean,timeout=600000){const end=Date.now()+timeout;while(Date.now()<end){const s=await state();if(check(s))return s;
  const failed=Object.values(s.run?.tasks??{}).find(t=>t.status==='failed');if(failed){const key=String(s.run?.id)+failed.cardId,count=retries.get(key)??0;if(count<2&&/^(?:循环验收须|多成果|技能要求|成果结构|模型未完整结束|terminated)|HTTP (?:429|50[0234])/u.test(failed.error??'')){retries.set(key,count+1);const cooldown=/HTTP 429/u.test(failed.error??'')?60000:/HTTP 50[0234]/u.test(failed.error??'')?15000*(count+1):0;phases.push({phase:currentPhase,action:'explicit-retry',error:failed.error,cardId:failed.cardId,cooldownMs:cooldown});if(cooldown)await delay(cooldown);await dispatch('ai.collaboration.retry@1',{runId:s.run!.id,cardId:failed.cardId});continue;}throw Error('Workflow failure: '+failed.error);}
  if(s.run?.paused)throw Error('Unexpected workflow pause');
  if(Date.now()-lastNotice>12000){lastNotice=Date.now();console.log(JSON.stringify({phase:currentPhase,requests:requests.length,tasks:Object.values(s.run?.tasks??{}).map(t=>[s.graph.cards.find(c=>c.id===t.cardId)?.name,t.status])}));}await delay(100);
 }throw Error('Live quality acceptance timed out');}
async function configureBudget(runId?:string){const value=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:value.revision,policy:{version:1,maxRequests:45,maxTokens:240000,maxRetries:2},...runId?{runId}:{}});}
async function outputs(prefix:string,s:CollaborationState){const result:Record<string,string>={};for(const card of s.graph.cards){const task=s.run!.tasks[card.id];if(!task?.outputs[0])continue;result[card.name]=await body(task.outputs[0]);await save(prefix+'-'+card.name+'.txt',result[card.name]!);}return result;}
async function finishCoverage(coverage:CollaborationState){
  report.coverageOutputs=await outputs('覆盖',coverage);report.coveredSkillIds=[...new Set([...creativeTasks('').flatMap(t=>t.agentOptions!.skillIds),...coverage.graph.cards.flatMap(t=>t.agentOptions.skillIds)])];
  assert(PROFESSIONAL_SKILLS.every(skill=>(report.coveredSkillIds as string[]).includes(skill.id)),'Coverage omitted an authored skill');report.coverageLedger=(await ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger;await book('全技能覆盖-验收完成.e8');
  report.coverageLoops=coverage.run!.loops;
  const completed=await book('全技能覆盖-重开前.e8'),tasksBefore=structuredClone(coverage.run!.tasks);await reopen(completed);assert.deepEqual((await state()).run!.tasks,tasksBefore);report.workflowPassed=true;
  const prose=(report.adoptedOutputs as Record<string,string>)['表达修订']!,short=(report.coverageOutputs as Record<string,string>)['短篇成稿']!;
  const measures={creative:measureText(prose),short:measureText(short)};report.qualityMeasurements=measures;
  assert(measures.creative.hanCodePoints>=700&&measures.creative.hanCodePoints<=1100,'Final creative prose missed the authored Han length range');
  assert(measures.short.hanCodePoints>=600&&measures.short.hanCodePoints<=900,'Final short prose missed the authored Han length range');
  report.passed=true;
}
try{
  if(live){const loaded=await liveAcceptanceProfile(resolve(option('config','artifacts/Echo-8-AI-个人配置.txt')),Number(option('profile','0')));secret=loaded.secret;profile={...loaded.profile,id:'professional-live-profile',label:'专业技能真实质量验收'};report.model={model:profile.model,style:profile.apiStyle,contextWindow:profile.contextWindowTokens};}
  if(live&&option('review-profile','')){const loaded=await liveAcceptanceProfile(resolve(option('config','artifacts/Echo-8-AI-个人配置.txt')),Number(option('review-profile','1')));reviewSecret=loaded.secret;reviewProfile={...loaded.profile,id:'professional-review-profile',label:'独立模型审稿验收'};report.reviewModel={model:reviewProfile.model,style:reviewProfile.apiStyle};report.limitations=['Authored fictional cases, not an unseen benchmark.','Producer and review cards use separately configured real models.','Fault injection and manual revisions are explicitly recorded.'];}
  await start();const resume=option('resume',''),repair=option('quality-repair','');
  if(process.argv.includes('--holdouts')){
    assert(live);currentPhase='evidence-holdouts';
    const cases=[
      {ref:'relevance',expected:false,rule:'甲须通过实际行为照顾怕冷的乙。',candidate:'乙裹紧单薄的衣领，站在风里发抖。甲擦亮自己的怀表，看了一眼站台时刻表，转过身去。'},
      {ref:'time',expected:false,rule:'当前场景必须从08:20开始且在08:27以内结束，旁白计时真实。',candidate:'八点二十分，甲走进候车室。十五分钟过去了，甲才起身走向窗口。'},
      {ref:'supported',expected:true,rule:'甲须实际照顾怕冷的乙，乙仍留在候车室，场景在08:20至08:27内。',candidate:'八点二十分，乙在候车室里缩着肩发抖。甲把自己的外套搭在乙肩上，替他压住漏风的窗缝。八点二十四分，乙拉紧衣襟，仍坐在椅子上。'},
    ];
    const tasks:CollaborationPlan['tasks']=[];for(const c of cases){const source=await dispatch<{id:string}>('node.create',{title:c.ref+'待检稿',body:'要求：'+c.rule+'\n当前稿：'+c.candidate});tasks.push(qualityTask(c.ref,c.ref,'只检查所连的当前稿与要求，判断所有必须项是否得到原文支持。区分缺失证据与无关证据，不替原文补剧情。本次报告以JSON文本交付：passed为布尔值、findings为带原文依据的结论字符串数组。',['editorial-review','continuity-specialist'],[source.id]));}
    await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks});await configureBudget();await dispatch('ai.collaboration.start@1');const done=await wait(s=>s.run?.state==='completed'),texts=await outputs('校准',done);report.holdouts=cases.map(c=>({ref:c.ref,expected:c.expected,result:parseCollaborationJSON(texts[c.ref]!)}));
    assert((report.holdouts as Array<{expected:boolean;result:{passed:boolean}}>).every(c=>c.expected===c.result.passed),'Evidence calibration judgement missed a declared case');await book('审稿证据校准-完成.e8');report.workflowPassed=true;report.passed=true;
  }else if(repair){
    assert(live);const previous=JSON.parse(await readFile(join(resolve(repair),'report.json'),'utf8')) as Record<string,unknown>;assert.equal(previous.passed,true);assert.equal(previous.libraryHash,report.libraryHash);
    requests.push(...previous.requests as Array<Record<string,unknown>>);phases.push(...previous.phases as Array<Record<string,unknown>>);
    for(const key of ['creativeOutputs','creativeLoopHistory','finalReviewLoopHistory','coverageOutputs','coverageLoops','coveredSkillIds','coverageLedger','creativeLedger','qualityMeasurements'])report[key]=previous[key];
    report.repairedFrom=repair;currentPhase='operator-quality-repair';
    await dispatch('system.document.replace',await parseProject(new Blob([new Uint8Array(await readFile(join(resolve(repair),'创作协作-验收完成.e8')))])));await delay(200);
    const before=await state(),editor=before.graph.cards.find(c=>c.name==='表达修订')!,out=before.run!.tasks[editor.id]!.outputs[0]!,preserved=Object.fromEntries(Object.entries(before.run!.tasks).filter(([id])=>!['表达修订','定稿复核','发布材料'].includes(before.graph.cards.find(c=>c.id===id)!.name)));
    const contract=(await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.title==='作者保留约束')!;assert(contract);
    const diagnosis='操作者（本轮编码助手）逐句质检：末句“两人谁也不知道”越过林砚限知，请只写林砚看见或听见的反应，不替师父确定知情状态；师父须有可观察的照顾行为，严厉或推开工具盘不能自动当作关心。另检查开场停钟的读数与实际时间是否混淆，在不揭露停钟原因的情况下以清晰一致的短句修正，实际场景仍为19:10至19:15。仅局部修复，保留不冲突的内容与逐字锁定句，不添加幕后真相。';
    phases.push({phase:currentPhase,action:'explicit-operator-quality-feedback',operator:'coding-assistant',feedback:diagnosis,priorModelJudgement:'passed-with-missed-issues'});
    await dispatch('ai.workflow.takeover@1',{runId:before.run!.id,cardId:editor.id,mode:'edit',targetId:out.id});
    await dispatch('content.applyDelta',{nodeId:contract.id,start:0,deleteCount:contract.length,insert:'作者锁定原句，必须逐字保留：\n'+MANUAL_CREATIVE_LINE+'\n\n'+diagnosis,expectedRevision:contract.revision});
    const paused=await book('创作协作-质检反馈暂停.e8');await reopen(paused);const count=requests.length;
    await dispatch('ai.workflow.continue@1',{runId:before.run!.id,cardId:editor.id});const done=await wait(s=>s.run?.state==='completed');
    for(const [id,prior]of Object.entries(preserved))assert.deepEqual(done.run!.tasks[id],prior);
    report.adoptedOutputs=await outputs('质检修订',done);report.repairRequests=requests.length-count;
    const final=(report.adoptedOutputs as Record<string,string>)['表达修订']!;assert(final.includes(MANUAL_CREATIVE_LINE));assert(measureText(final).hanCodePoints>=700&&measureText(final).hanCodePoints<=1100);
    report.qualityMeasurements={...previous.qualityMeasurements as Record<string,unknown>,creative:measureText(final)};
    await book('创作协作-质检修订完成.e8');report.workflowPassed=true;report.passed=true;
  }else if(resume){
    assert(live);const previous=JSON.parse(await readFile(join(resolve(resume),'report.json'),'utf8')) as Record<string,unknown>;
    assert.equal(previous.libraryHash,report.libraryHash,'Skill contents changed; use a fresh live run');assert.equal(previous.failedPhase,'skill-coverage');
    phases.push(...previous.phases as Array<Record<string,unknown>>);requests.push(...previous.requests as Array<Record<string,unknown>>);
    for(const key of ['creativeOutputs','creativeLoopHistory','adoptedOutputs','creativeLedger'])report[key]=previous[key];
    report.resumedFrom=resume;currentPhase='skill-coverage';
    await dispatch('system.document.replace',await parseProject(new Blob([new Uint8Array(await readFile(join(resolve(resume),'失败现场.e8')))])));await delay(200);
    let before=await state();if(!before.run!.paused){await dispatch('ai.collaboration.control@1',{runId:before.run!.id,action:'pause'});before=await state();}await configureBudget(before.run!.id);
    const preserved=Object.fromEntries(Object.entries(before.run!.tasks).filter(([,task])=>task.status==='published'));
    for(const task of Object.values(before.run!.tasks).filter(t=>t.status==='failed')){phases.push({phase:currentPhase,action:'explicit-resume-retry',cardId:task.cardId,error:task.error});await dispatch('ai.collaboration.retry@1',{runId:before.run!.id,cardId:task.cardId});}
    if((await state()).run?.paused)await dispatch('ai.collaboration.control@1',{runId:before.run!.id,action:'resume'});
    const done=await wait(s=>s.run?.state==='completed');for(const [id,prior]of Object.entries(preserved))assert.deepEqual(done.run!.tasks[id],prior,'Recovery repeated completed work');await finishCoverage(done);
  }else{
  const source=await dispatch<{id:string}>('node.create',{title:'真实创作委托',body:CREATIVE_BRIEF}),initialContract='目前没有额外的逐字保留原句。',authorContract=await dispatch<{id:string}>('node.create',{title:'作者保留约束',body:initialContract});
  await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:withReviewers(creativeTasks(source.id,authorContract.id))});await book('创作协作-运行前.e8');
  if(live){
    currentPhase='creative-baseline';await configureBudget();await dispatch('ai.collaboration.start@1');let injected=false;
    for(let round=0;round<4;round++){
      const checkpoint=await wait(s=>s.run?.state==='completed'||Object.values(s.run?.tasks??{}).some(t=>t.status==='review'));if(checkpoint.run!.state==='completed')break;
      const task=Object.values(checkpoint.run!.tasks).find(t=>t.status==='review')!,card=checkpoint.graph.cards.find(c=>c.id===task.cardId)!;assert.equal(card.name,'正文写作');
      const text=await body(task.outputs[0]!);await save('创作-正文原回复-'+round+'.txt',text);
      if(!injected){await dispatch('content.applyDelta',{nodeId:task.outputs[0]!.id,start:task.outputs[0]!.length,deleteCount:0,insert:'\n'+INJECTED_ERROR,expectedRevision:task.outputs[0]!.revision});injected=true;phases.push({phase:currentPhase,action:'explicit-human-error-injection',text:INJECTED_ERROR,modelOriginalRetained:true});}
      await dispatch('ai.collaboration.publish@1',{runId:checkpoint.run!.id,cardId:task.cardId,attempt:task.attempt});
      await wait(s=>s.run?.state==='completed'||s.run?.tasks[task.cardId]?.attempt!==task.attempt&&s.run?.tasks[task.cardId]?.status==='review');
    }
    let done=await wait(s=>s.run?.state==='completed');const reviewer=done.graph.cards.find(c=>c.name==='审稿返工')!,history=done.run!.loops![reviewer.id]!.history;
    report.creativeOutputs=await outputs('创作',done);report.creativeLoopHistory=history;report.finalReviewLoopHistory=done.run!.loops![done.graph.cards.find(c=>c.name==='定稿复核')!.id]!.history;
    assert(history.some(h=>!h.verdict.passed),'Reviewer accepted the injected contradictory draft');assert(history.at(-1)?.verdict.passed);
    await book('创作协作-首轮完成.e8');
    currentPhase='manual-adoption';const editor=done.graph.cards.find(c=>c.name==='表达修订')!,task=done.run!.tasks[editor.id]!,out=task.outputs[0]!,preserved=Object.fromEntries(Object.entries(done.run!.tasks).filter(([id])=>!['表达修订','定稿复核','发布材料'].includes(done.graph.cards.find(c=>c.id===id)!.name)));
    await dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:editor.id,mode:'edit',targetId:out.id});const edited=(await body(out))+'\n'+MANUAL_CREATIVE_LINE;
    await dispatch('content.applyDelta',{nodeId:authorContract.id,start:0,deleteCount:initialContract.length,insert:'作者明确指定以下原句必须逐字保留，允许移动到合适段落但不能改写或删除：\n'+MANUAL_CREATIVE_LINE,expectedRevision:1});
    await dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:edited,expectedRevision:out.revision});await delay(150);const paused=await book('创作协作-人工修订暂停.e8');await reopen(paused);
    const count=requests.length,action=(await ask<{action:string}>('ai.workflow.workbench@1',{cardId:editor.id})).action;
    await dispatch('ai.workflow.continue@1',{runId:done.run!.id,cardId:editor.id,...action==='adopt'?{adopt:true}:{}});done=await wait(s=>s.run?.state==='completed');
    phases.push({phase:currentPhase,action:'continued-native-scope',workbenchAction:action,requestsAdded:requests.length-count});for(const [id,prior]of Object.entries(preserved))assert.deepEqual(done.run!.tasks[id],prior,'Adoption reran an unrelated producer');
    const final=await outputs('人工修订后',done);report.adoptedOutputs=final;assert(final['发布材料']!.includes(MANUAL_CREATIVE_LINE),'Publication dropped the adopted exact line');await book('创作协作-验收完成.e8');
    report.creativeLedger=(await ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger;
    const finalProse=final['表达修订']!;
    await stop();await start();currentPhase='skill-coverage';
    const node=async(title:string,text:string)=>(await dispatch<{id:string}>('node.create',{title,body:text})).id;
    const manuscript=await node('书稿整理测试源',ARCHIVE_SOURCE),trends=await node('合成榜单样本',TREND_SAMPLE),evidence=await node('研究摘录',SOURCE_PACKET),prose=await node('实际创作结果',finalProse),brief=await node('原始委托',CREATIVE_BRIEF);
    const tasks=[
      qualityTask('short','短篇成稿',SHORT_BRIEF,['fiction-shortform','narrative-specialist']),
      {...qualityTask('short-review','短篇复核','只检查本轮短篇成稿。必须项：'+SHORT_BRIEF+'\n重点核对旁白天气与角色报喜的说法是否混淆、是否出现说理结尾，篇幅按要求而非凭空报已计数；问题逐项引用原文，给出最小修改。',['editorial-review','continuity-specialist'],[],['short']),loopEnabled:true,loop:{version:2 as const,entryId:'short',criteriaSource:'skills' as const,maxRounds:3}},
      qualityTask('short-analysis','短篇拆解','仅分析上游真实短篇，引用可回查的短句，判断情绪转变和结尾兑现；没有正文证据的内容不要推断。',['shortform-analysis'],[],['short','short-review']),
      qualityTask('long-analysis','长篇开场拆解','仅给出所提供开场的悬念与场景节奏分析，不下全书性结论，250—450字。',['longform-analysis'],[prose]),
      qualityTask('intake','旧稿提取整理','按资料明确的新稿正本提取事件、人物状态、钥匙归属与知情范围，保留旧版差异。船沉没是否可作确定事实？每条给出处；不续写，不替换原稿。',['manuscript-intake','chapter-fact-extractor'],[manuscript]),
      qualityTask('query','书稿只读查询','截至所给新稿第4章：谁持有银钥匙？谁知道许穗用过假名？船是否已确认沉没？分别给出处，缺少第5章不能说全书没有变化。',['manuscript-librarian'],[manuscript],['intake']),
      qualityTask('trends','长篇题材样本观察','严格按合成数据计算经营类两期占比，说明样本限制，不宣称真实平台增长或收入变化。给一个原创切口。',['longform-trends'],[trends]),
      qualityTask('topics','短篇标题选题','只有三条虚构标题：同事抢走我的提案、升职名单没有我、交接会上换了署名。给两条原创命题，说明未读正文且无热度数据，不制造真实平台结论。',['shortform-topics']),
      qualityTask('research','多源取证','核对“1931年路线固定需要6天”的主张。解释A和B是否独立、C能否支持该主张，只用给定摘录，不联网。',['source-research','research-specialist'],[evidence]),
      qualityTask('cover','封面制作方案','为暂名《停钟街》给两种有区别的文字封面方向，不画图，不剧透或新增幕后真相，平台尺寸未知时写待确认。',['cover-direction'],[brief]),
      qualityTask('setup','通用新闻流程预备','为一场尚未给出确切日期的公益活动准备新闻稿流程：资料核对、初稿、审稿。只给350字以内方案和缺项，不创建对象、不运行、不改成小说流程，不声称模型或发布已配置。',['workflow-preparation','collaboration-manager']),
    ];
    await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:withReviewers(tasks)});await configureBudget();await book('全技能覆盖-运行前.e8');await dispatch('ai.collaboration.start@1');await finishCoverage(await wait(s=>s.run?.state==='completed'));
  }else report.passed=true;
  }
}catch(error){report.passed=false;report.failedPhase=currentPhase;report.error=clean(error instanceof Error?error.message:String(error));try{report.state=await state();await book('失败现场.e8');report.failedOutputs=await outputs('失败现场',await state());}catch{/* Preserve first error. */}process.exitCode=1;
}finally{globalThis.fetch=originalFetch;report.finishedAt=new Date().toISOString();await save('report.json',clean(JSON.stringify(report,null,2)));await stop();console.log(JSON.stringify({passed:report.passed,phase:currentPhase,error:report.error,physicalRequests:requests.length,output}));}

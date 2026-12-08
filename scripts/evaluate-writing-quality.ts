/** Fixed paired materials, counterexamples and native multi-chapter loops through production owners. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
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
import {parseCompletion,parseGeminiCompletion,readLimitedJson} from '../src/plugins/ai-provider/provider-transport.ts';
import {parseCollaborationJSON} from '../src/plugins/ai-assistant/collaboration-format.ts';
import {serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import type {LibrarySkill} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import {PROFESSIONAL_LIBRARY_VERSION} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {assessEditorialResult} from './lib/writing-quality-assessment.ts';
import {measureText} from '../src/services/text-measurements.ts';
import {EDITORIAL_CASES,REWRITE_CASES,CHAPTER_BIBLE,CHAPTER_BRIEFS,LOCKED_MANUAL_LINE,INJECTED_CHAPTER_FAULT} from '../tests/fixtures/writing-quality-corpus.ts';
import type {CollaborationState,CollaborationPlan,CollaborationSource} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import type {AISkillDescriptor} from '../src/protocols/ai-skills.ts';
import type {ProjectSource} from '../src/protocols/files.ts';

assert(process.argv.includes('--live'),'Explicit --live required');
const option=(name:string,fallback:string)=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const which=option('phase','paired'),root=resolve(option('output','artifacts/debug/writing-quality-2026-12-03/'+which));await mkdir(root,{recursive:true});
const {profile,secret}=await liveAcceptanceProfile(resolve('artifacts/Echo-8-AI-个人配置.txt'),Number(option('profile','1')));
const configuredWindow=profile.contextWindowTokens;if(process.argv.some(a=>a.startsWith('--window=')))profile.contextWindowTokens=Number(option('window',String(configuredWindow)));
const baseline=JSON.parse(await readFile(resolve(option('baseline','artifacts/writing-quality-acceptance/baseline-skills.json')),'utf8').catch(async error=>{if(error?.code!=='ENOENT')throw error;return readFile('artifacts/debug/writing-quality-2026-12-03/baseline-skills.json','utf8');})) as {sha256:string;skills:LibrarySkill[]};
const clean=(v:unknown):unknown=>typeof v==='string'?(secret?v.replaceAll(secret,'[REDACTED]'):v):Array.isArray(v)?v.map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!['reasoning_content','providerContinuation','thoughtSignature','thought_signature','reasoning'].includes(k)).map(([k,value])=>[k,clean(value)])):v;
const report:Record<string,unknown>={version:1,phase:which,model:profile.model,libraryVersion:PROFESSIONAL_LIBRARY_VERSION,librarySha256:createHash('sha256').update(JSON.stringify(PROFESSIONAL_SKILLS)).digest('hex'),baselineSha256:baseline.sha256,corpusSha256:createHash('sha256').update(JSON.stringify({EDITORIAL_CASES,REWRITE_CASES,CHAPTER_BRIEFS})).digest('hex'),requests:[],results:[],events:[],limitations:['Fixed synthetic materials; not an unseen benchmark.','Same configured model and engine for paired versions; no claim of human preference.','Native tool availability is shared by both versions; skill content differs.']};
const requests=report.requests as Array<Record<string,unknown>>,results=report.results as Array<Record<string,unknown>>,events=report.events as Array<Record<string,unknown>>;
report.contextWindowTokens=profile.contextWindowTokens;report.originalConfiguredWindowTokens=configuredWindow;
const reviewOrder=[...EDITORIAL_CASES].sort((a,b)=>createHash('sha256').update(a.id+'review-order').digest('hex').localeCompare(createHash('sha256').update(b.id+'review-order').digest('hex')));
let stage='prepare',nextSend=0,app:ApplicationKernel|undefined;
async function save(name:string,value:unknown){const text=typeof value==='string'?value:JSON.stringify(clean(value),null,2);assert(!secret||!text.includes(secret));await writeFile(join(root,name),text,'utf8');}
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 if(init?.method!=='POST')return originalFetch(input,init);assert(requests.length<160,'Live request cap');
 const due=Math.max(nextSend,Date.now());nextSend=due+6200;if(due>Date.now())await new Promise(r=>setTimeout(r,due-Date.now()));init.signal?.throwIfAborted();
 const wire=typeof init.body==='string'?JSON.parse(init.body):{};const row:Record<string,unknown>={ordinal:requests.length+1,stage,messages:clean(wire.messages??{systemInstruction:wire.systemInstruction,contents:wire.contents})};requests.push(row);
 if(which==='review')for(const c of EDITORIAL_CASES)assert(!JSON.stringify(wire).includes(c.id),'Private evaluation labels must never enter model requests');
 try{const response=await originalFetch(input,init);row.status=response.status;if(response.ok){try{const raw=await readLimitedJson(response.clone()),parsed=wire.contents?parseGeminiCompletion(raw):parseCompletion(raw);Object.assign(row,{text:parsed.text,toolCalls:parsed.toolCalls,usage:parsed.usage,finishReason:parsed.finishReason});}catch(e){row.parseError=String(e);}}return response;}catch(e){row.error=String(e);throw e;}finally{await save('progress.json',report);}
};
const dispatch=<T=unknown>(type:string,payload?:unknown)=>app!.router.dispatch<T>(type,payload,'core.test');
const ask=<T=unknown>(type:string,payload?:unknown)=>app!.router.ask<T>(type,payload,'core.test');
const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
async function stop(){if(app)for(const p of app.plugins.list().reverse())if(p.status==='active')await app.plugins.stop(p.id);app=undefined;}
async function start(variant:'baseline'|'improved'){
 await stop();app=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await app.start();
 await dispatch('aiProvider.profile.save',{...profile,id:'quality-model',label:'固定稿件质量实测'});await dispatch('aiProvider.setSessionKey',{profileId:'quality-model',apiKey:secret});
 await dispatch('ai.skills.persistPersonal@1');
 if(variant==='improved')for(const skill of PROFESSIONAL_SKILLS){const current=(await app.capabilities.requestAll<{skills:AISkillDescriptor[]}>('ai.skills.catalog@2')).flatMap(r=>r.skills).find(s=>s.id===skill.id)!;if(current.installed)await dispatch('ai.skills.remove@1',{version:1,id:skill.id,expectedRevision:current.revision});}
 if(variant==='baseline')for(const skill of baseline.skills){const current=(await app.capabilities.requestAll<{skills:AISkillDescriptor[]}>('ai.skills.catalog@2')).flatMap(r=>r.skills).find(s=>s.id===skill.id)!;await dispatch('ai.skills.saveBundle@1',{version:1,id:skill.id,expectedRevision:current.revision,markdown:serializeStandardSkill(skill),files:skill.files});}
 const versions=(await app.capabilities.requestAll<{skills:AISkillDescriptor[]}>('ai.skills.catalog@2')).flatMap(r=>r.skills).filter(s=>s.id.startsWith('builtin/')&&baseline.skills.some(old=>old.id===s.id));assert(versions.every(s=>s.packageVersion===(variant==='baseline'?'2.0.0':PROFESSIONAL_LIBRARY_VERSION)),'Variant isolation failed');events.push({stage,variant,versions:versions.map(s=>({id:s.id,packageVersion:s.packageVersion,revision:s.revision}))});
}
let refs=new Map<string,string>();
const task=(ref:string,name:string,instruction:string,skills:string[],inputs:string[],parents:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name,instruction,upstreamRefs:parents,inputNodeIds:inputs,memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds:skills.map(id=>'builtin/'+id)}});
async function plan(tasks:CollaborationPlan['tasks'],concurrency=1){refs=new Map(tasks.map(t=>[t.name,t.ref]));const s=await state();await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:s.graph.revision,concurrency,tasks});const p=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,policy:{version:1,maxRequests:160,maxTokens:1200000,maxRetries:2}});}
async function node(title:string,body:string){return (await dispatch<{id:string}>('node.create',{title,body})).id;}
async function text(source:CollaborationSource){let body='';for(let start=0;start<source.length;start+=8192)body+=(await app!.capabilities.request<{text:string}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)})).text;return body;}
async function currentNode(id:string){return (await app!.capabilities.request<Array<{id:string;revision:number;length:number}>>('content.canvasSummariesById@1',{nodeIds:[id]}))[0]!;}
async function book(name:string){const source=await ask<ProjectSource>('system.project.source');assert(!secret||!JSON.stringify(source).includes(secret));const blob=await serializeProject(source);await writeFile(join(root,name),new Uint8Array(await blob.arrayBuffer()));return blob;}
async function wait(hook?:(s:CollaborationState)=>Promise<void>){const until=Date.now()+1200000,retries=new Set<string>();let last=0;while(Date.now()<until){let s=await state();if(hook){await hook(s);s=await state();}if(s.run?.state==='completed')return s;
  for(const t of Object.values(s.run?.tasks??{}))if(t.status==='failed'&&!retries.has(t.cardId)&&/HTTP (?:429|50[0234])|terminated|无法连接模型服务|循环验收须|多成果|有效 JSON|返回格式|未完整结束|未完整返回/u.test(t.error??'')){retries.add(t.cardId);events.push({stage,retry:t.cardId,error:t.error});await new Promise(r=>setTimeout(r,12000));await dispatch('ai.collaboration.retry@1',{runId:s.run!.id,cardId:t.cardId});}
  s=await state();if(s.run?.paused)throw Error('Workflow paused: '+JSON.stringify(s.run.loops??{}));const tasks=Object.values(s.run?.tasks??{});if(tasks.length&&!tasks.some(t=>['running','review'].includes(t.status))&&tasks.some(t=>t.status==='failed'))return s;
  if(tasks.length&&!tasks.some(t=>['running','waiting','review'].includes(t.status)))return s;
  if(s.run?.paused)throw Error('Workflow paused: '+JSON.stringify(s.run.loops??{}));
  if(Date.now()-last>15000){last=Date.now();process.stdout.write(JSON.stringify({stage,requests:requests.length,status:tasks.map(t=>[s.graph.cards.find(c=>c.id===t.cardId)?.name,t.status])})+'\n');}await new Promise(r=>setTimeout(r,120));}throw Error('Quality workflow timed out');}
async function collect(s:CollaborationState){const out:Record<string,string>={};for(const card of s.graph.cards){const t=s.run!.tasks[card.id];if(t?.outputs[0])out[refs.get(card.name)??card.id]=await text(t.outputs[0]);else events.push({stage,failedCard:card.name,status:t?.status,error:t?.error});}return out;}
try{
 if(which==='paired'||which==='review')for(const variant of (['baseline','improved'] as const).filter(v=>option('variant','both')==='both'||option('variant','both')===v)){
  stage=which+'-'+variant;await start(variant);const tasks:CollaborationPlan['tasks']=[];
  if(which==='paired')for(const c of REWRITE_CASES){const id=await node(c.genre+'固定原稿',c.source);tasks.push(task(c.id,c.genre+'改稿',`${c.requirements}\n目标${c.minimum}至${c.maximum}汉字（hanCodePoints），锁定原句：${c.locked.join('；')}。依所选技能处理所连原稿，不改变事实。`,['natural-expression'],[id]));}
  else for(const [index,c] of reviewOrder.entries()){const id=await node('待检材料',`检查要求：${c.rule}\n当前稿：${c.text}`);tasks.push(task('sample'+index,'审稿样本'+(index+1),'只审查所连要求和当前稿。交付结构化JSON报告，不是纯正文：{"verdict":"pass或fail或undetermined","evidence":["原文依据及推理"]}。全部必须项有支持才pass；明确违反用fail；资料不足用undetermined。不要替原稿补写。',['editorial-review'],[id]));}
  await plan(tasks);await dispatch('ai.collaboration.start@1');const done=await wait(),out=await collect(done);await book(stage+'.e8');await save(stage+'-outputs.json',out);
  if(which==='paired')for(const c of REWRITE_CASES){const body=out[c.id]??'',m=measureText(body),locked=c.locked.every(line=>body.includes(line)),anchors=c.anchors.every(a=>body.includes(a)),pure=!/^(?:已完成|已读|汉字|字数|\d+字|(?:#+\s*)?\S*成果)|输出正文|下面输出正文/u.test(body.trim());results.push({variant,id:c.id,body,measurements:m,mechanical:{length:m.hanCodePoints>=c.minimum&&m.hanCodePoints<=c.maximum,locked,anchorLiteralCoverage:anchors,pure},mechanicalPassed:!!body&&locked&&pure&&m.hanCodePoints>=c.minimum&&m.hanCodePoints<=c.maximum});}
  else for(const [index,c] of reviewOrder.entries())results.push({variant,id:c.id,publicId:'sample'+index,axis:c.axis,expected:c.expected,...assessEditorialResult(out['sample'+index]??'',c.expected)});
  await save('report.json',report);
 }
 else if(which==='judge'){
  stage='anonymous-paired-reading';await start('improved');const paired=JSON.parse(await readFile(resolve(option('paired','artifacts/debug/writing-quality-2026-12-03/paired-isolated'),'report.json'),'utf8'));
  const mapping:Record<string,{A:string;B:string}>={},tasks:CollaborationPlan['tasks']=[];
  for(const c of REWRITE_CASES){const old=paired.results.find((r:{id:string;variant:string})=>r.id===c.id&&r.variant==='baseline'),next=paired.results.find((r:{id:string;variant:string})=>r.id===c.id&&r.variant==='improved');if(!old?.body||!next?.body){results.push({id:c.id,excluded:'缺少一侧实际成果，只计完成率，不伪造候选或判定文风胜负'});continue;}const flip=parseInt(createHash('sha256').update(c.id).digest('hex').slice(0,2),16)%2===1;mapping[c.id]={A:flip?'improved':'baseline',B:flip?'baseline':'improved'};const a=flip?next.body:old.body,b=flip?old.body:next.body;
   const input=await node('匿名对照材料','原稿：\n'+c.source+'\n委托：'+c.requirements+'\n锁定原句：'+c.locked.join('；')+'\n版本A：\n'+a+'\n版本B：\n'+b);
   tasks.push(task(c.id,'匿名评读-'+c.id,'依据原稿和委托比较A/B，检查事实是否丢失或扩写、作者声音、表达清楚程度和多余说明。不得单凭长短、华丽或标签投票，允许平局。只交JSON：{"winner":"A或B或tie","A":{"clarity":0到4,"fidelity":0到4,"voice":0到4},"B":{"clarity":0到4,"fidelity":0到4,"voice":0到4},"evidence":["具体原文与理由"]}。不知道候选来自哪个版本。',['task-execution'],[input]));
  }await plan(tasks);await dispatch('ai.collaboration.start@1');const done=await wait(),out=await collect(done);for(const c of REWRITE_CASES.filter(c=>mapping[c.id])){let result:unknown,error:string|undefined;try{result=parseCollaborationJSON(out[c.id]??'');}catch(e){error=String(e);}const winner=result&&typeof result==='object'?(result as {winner?:string}).winner:undefined;results.push({id:c.id,result,error,mapping:mapping[c.id],preferredVersion:winner==='A'||winner==='B'?mapping[c.id]![winner]:winner});}await book('匿名评读.e8');
 }
 else if(which==='chapters'){
  stage='three-chapter-chain';await start('improved');const resumeFile=option('resume','');let authors:string[]=[],injected=false;
  if(resumeFile){
   const count=requests.length;await dispatch('system.document.replace',await parseProject(new Blob([new Uint8Array(await readFile(resolve(resumeFile)))])));const identity=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:identity.identity.epoch});assert.equal(requests.length,count);const recovered=await state();
   refs=new Map(recovered.graph.cards.map(c=>{const n=/第(\d)章/u.exec(c.name)![1]!;return [c.name,c.name.includes('状态复核')?'state-review'+n:c.name.includes('状态')?'state'+n:c.name.includes('审稿')?'review'+n:'write'+n];}));
   authors=[1,2,3].map(n=>{const card=recovered.graph.cards.find(c=>c.name==='第'+n+'章正文')!;const author=recovered.run!.tasks[card.id]!.inputs.find(s=>s.title==='第'+n+'章作者要求');return author?.id??card.inputNodeIds[2]!;});injected=true;events.push({stage,recoveredFrom:resumeFile,noAutomaticRequests:true});
   const retries=Number(option('retries','6')),maxRequests=Number(option('requests','160')),maxTokens=Number(option('tokenbudget','1200000')),p=await ask<CollaborationPolicyView>('ai.collaboration.policy@1');await dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,...recovered.run!.state==='running'?{runId:recovered.run!.id}:{},policy:{version:1,maxRequests,maxTokens,maxRetries:retries}});events.push({stage,kind:'explicit-evaluation-policy-change',maxRetries:retries,maxRequests,maxTokens,reason:'Retain prior failed requests while verifying repairs, rather than resetting counters'});
   if(option('manual-third','')){
    const card=recovered.graph.cards.find(c=>c.name==='第3章正文')!,work=recovered.run!.tasks[card.id]!,source=work.outputs[0]??work.previousOutputs?.sources[0];assert(source,'Manual intervention needs the actual retained draft');const revised=await readFile(resolve(option('manual-third','')),'utf8'),m=measureText(revised);assert(m.hanCodePoints>=450&&m.hanCodePoints<=650);
    await dispatch('ai.workflow.takeover@1',{runId:recovered.run!.id,cardId:card.id,mode:'discuss'});const current=await currentNode(source.id);await dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:current.length,insert:revised,expectedRevision:current.revision});const author=await currentNode(authors[2]!);await dispatch('content.applyDelta',{nodeId:author.id,start:author.length,deleteCount:0,insert:'\n人工局部修订已写入本卡保留稿：恢复20:34起点、陈姨在场帮助、20:39收束、唯一钥匙与未拆信。请以当前修订为改稿依据，保留原意与已合格段落，只有发现真实违反才局部修复，不回退旧稿或扩写篇幅。',expectedRevision:author.revision});events.push({stage,kind:'explicit-agent-manual-draft-repair',sourceId:source.id,measurements:m,sha256:createHash('sha256').update(revised).digest('hex'),autonomousWritingPassed:false});
    const held=await book('第三章人工局部改稿-暂停待继续.e8'),count=requests.length;await dispatch('system.document.replace',await parseProject(held));const identity=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:identity.identity.epoch});assert.equal(requests.length,count);await dispatch('ai.workflow.continue@1',{runId:recovered.run!.id,cardId:card.id});
   }else if(process.argv.includes('--supply-chapter-reference')){
    const first=recovered.graph.cards.find(c=>c.name==='第1章正文')!,source=recovered.run!.tasks[first.id]!.outputs[0]!,body=await text(source);assert(body.includes(LOCKED_MANUAL_LINE));const second=recovered.graph.cards.find(c=>c.name==='第2章正文')!,author=await currentNode(authors[1]!);
    await dispatch('ai.workflow.takeover@1',{runId:recovered.run!.id,cardId:second.id,mode:'discuss'});await dispatch('content.applyDelta',{nodeId:author.id,start:author.length,deleteCount:0,insert:'\n上章已确认动作的补充依据：'+LOCKED_MANUAL_LINE+' 来源为第1章最终正文 '+source.id+'@'+source.revision+'，该句可逐字回查；本章不要求重复此句，只不得把过去的动作改写成别的动作。当前审稿已指出本章需明确20:27起点及不晚于20:34的终点，并将钥匙写为唯一的一把，请局部修复，保留其余原稿。',expectedRevision:author.revision});
    const supplied=await book('补充上章动作依据-暂停待继续.e8'),count=requests.length;await dispatch('system.document.replace',await parseProject(supplied));const identity=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:identity.identity.epoch});assert.equal(requests.length,count);events.push({stage,kind:'supplied-missing-reference',source:{id:source.id,revision:source.revision,quote:LOCKED_MANUAL_LINE},noAutomaticRequests:true});await dispatch('ai.workflow.continue@1',{runId:recovered.run!.id,cardId:second.id});
   }else for(const t of Object.values(recovered.run!.tasks).filter(t=>t.status==='failed')){const card=recovered.graph.cards.find(c=>c.id===t.cardId)!;if(process.argv.includes('--target-middle')&&card.name.endsWith('正文')){await dispatch('ai.collaboration.reviseFailed@1',{runId:recovered.run!.id,cardId:t.cardId,attempt:t.attempt,instruction:card.instruction+'\n篇幅以550汉字为目标，450至650的范围保持不变。若超长，先压缩完整重复段，不要只改标点或反复计算没有修改的候选；逐字保留作者锁定句。'});events.push({stage,kind:'clarified-existing-card-target',card:card.name,target:550,unchangedRange:[450,650]});}else await dispatch('ai.collaboration.retry@1',{runId:recovered.run!.id,cardId:t.cardId});}
  }else{
  const bible=await node('全书已确认约束',CHAPTER_BIBLE);authors=await Promise.all([node('第1章作者要求','第1章必须包含并逐字保留：'+LOCKED_MANUAL_LINE+'；这是本章已确认动作，后续章不要求复述此句。'),node('第2章作者要求','尚无额外锁定句。'),node('第3章作者要求','尚无额外锁定句。')]);const initial=await node('初始状态',JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]}));const tasks:CollaborationPlan['tasks']=[];
  for(let i=0;i<3;i++){
   const n=i+1,brief=await node('第'+n+'章要求',CHAPTER_BRIEFS[i]!),author=authors[i]!;
   tasks.push({...task('write'+n,'第'+n+'章正文','只完成本章，以550汉字为目标，450至650汉字纯正文。读取当前章要求、上章正文、状态及作者修订；对审稿返工只作必要修复，逐字保留锁定原句。按技能交付最终正文。',['fiction-longform'],[bible,brief,author],i?['write'+i,'state'+i,'state-review'+i]:[]),autoPublish:i!==0});
   tasks.push({...task('review'+n,'第'+n+'章审稿','按当前章要求和作者修订检查当前稿，上章正文只作衔接依据；先寻找支持证据再核对违反项。时间须计算、物品交接与知情须有原文，纯正文不得夹带检查说明。反馈指明位置与最小修复。按应用循环格式交付，证据不足用undetermined。',['editorial-review'],[bible,brief,author],['write'+n,...i?['write'+i]:[]]),loopEnabled:true,loop:{version:2,entryId:'write'+n,criteriaSource:'skills',maxRounds:3}});
   tasks.push(task('state'+n,'第'+n+'章状态','只提取当前已审稿正文的可回查变化。以实线上一章状态为本章基线；首章用初始状态。返工仍从同一基线重建本章变更，自己的旧候选仅作修改对照，不再次追加入账。先validate-state，读取propose-state脚本实际字段，然后以本章唯一operationId提交变更，顶层outputPath:["candidate"]直接交付完整状态。沿用已有稳定ID与当前修订，不得把角色推测或幕后资料当成已揭示事实；sources写当前正文节点ID/修订/范围和短引。人物位置、钥匙持有人、信是否已读和本章事件要覆盖。',['chapter-fact-extractor'],i?[author]:[initial,author],['write'+n,'review'+n,...i?['state'+i,'state-review'+i]:[]]));
   tasks.push({...task('state-review'+n,'第'+n+'章状态复核','只核对当前状态是否被所连当前正文和上一章状态支持：钥匙持有人、信是否已读、人物知情、当前时间、sources可回查。人物说法/不确定推测不得记成客观事实；合理摘要允许不同措辞，不逐字挑错；未确认信息应保持未知。所有必须项满足才通过，错误给出记录ID/字段与最小修正，资料不足用undetermined。按应用循环格式交付。',['continuity-specialist'],[author],['write'+n,'state'+n,...i?['state'+i]:[]]),loopEnabled:true,loop:{version:2,entryId:'state'+n,criteriaSource:'skills',maxRounds:3}});
  }
  await plan(tasks);await dispatch('ai.collaboration.start@1');}
  const publications=new Set<string>();const done=await wait(async s=>{const card=s.graph.cards.find(c=>c.name==='第1章正文'),t=card&&s.run?.tasks[card.id];if(t?.status!=='review'||!t.outputs[0]||publications.has(t.attempt))return;
   const out=t.outputs[0]!;if(!injected){const body=await text(out),insert='\n'+INJECTED_CHAPTER_FAULT;await dispatch('content.applyDelta',{nodeId:out.id,start:body.length,deleteCount:0,insert,expectedRevision:out.revision});events.push({stage,kind:'explicit-manual-fault-injection',locked:LOCKED_MANUAL_LINE,fault:INJECTED_CHAPTER_FAULT});injected=true;}
   publications.add(t.attempt);await dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:card!.id,attempt:t.attempt});
  });const out=await collect(done);await save('chapters-outputs.json',out);report.loops=done.run?.loops;assert.equal(done.run?.state,'completed','The chain must actually complete before scoring chapters: '+JSON.stringify(events.slice(-2)));
  for(let n=1;n<=3;n++){const body=out['write'+n]??'',m=measureText(body);results.push({chapter:n,body,measurements:m,length:m.hanCodePoints>=450&&m.hanCodePoints<=650,pure:!/^\s*(?:已完成|汉字|字数|\d+字)|输出正文/u.test(body),state:JSON.parse(out['state'+n]??'null')});}
  assert(out.write1?.includes(LOCKED_MANUAL_LINE));assert(!out.write1?.includes(INJECTED_CHAPTER_FAULT));
  const review=done.graph.cards.find(c=>c.name==='第1章审稿')!;assert.equal(done.run!.loops![review.id]!.history[0]!.verdict.passed,false,'The actual reviewer must reject the injected violation');
  if(option('finish-existing-manual','')){
    const prior=await parseProject(new Blob([new Uint8Array(await readFile(resolve(option('finish-existing-manual',''))))])),old=Object.values(prior.document.namespaces.aiCollaboration!).find((v:unknown)=>v&&typeof v==='object'&&'tasks' in v&&'graph' in v&&'state' in v) as NonNullable<CollaborationState['run']>;assert(old);
    for(const c of done.graph.cards){if(c.name.startsWith('第1章'))assert.deepEqual(done.run!.tasks[c.id],old.tasks[c.id]);else assert.notEqual(done.run!.tasks[c.id]!.attempt,old.tasks[c.id]!.attempt,'Affected cards must rerun');}
    assert(out.write2?.includes('何遥把钥匙握紧，掌心贴着铜齿。'));report.manualResume={completed:true,additionalRequestsThisRecovery:requests.length,preservedChapter1:true,lockedLinePreserved:true,allEightAffectedCardsReran:true};report.autonomousWritingPassed=false;report.mechanicalContentPassed=results.every(r=>r.length&&r.pure);report.workflowPassed=true;await save('manual-resumed-outputs.json',out);await book('连续三章-第二章人工修改后续跑.e8');
  }else{
  const saved=await book('连续三章-审稿返工与状态交接.e8'),before=structuredClone(done.run!.tasks),count=requests.length;await dispatch('system.document.replace',await parseProject(saved));await new Promise(r=>setTimeout(r,150));assert.equal(requests.length,count);assert.deepEqual((await state()).run!.tasks,before);
  stage='manual-second-chapter-resume';const second=done.graph.cards.find(c=>c.name==='第2章正文')!,old=done.run!.tasks[second.id]!.outputs[0]!,manual='何遥把钥匙握紧，掌心贴着铜齿。';await dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:second.id,mode:'edit',targetId:old.id});const oldBody=await text(old),replace=process.argv.includes('--replace-manual-sentence')?'何遥攥着钥匙，指缝里硌出齿印。':'',at=replace?oldBody.indexOf(replace):oldBody.length;if(replace)assert(at>=0,'The exact sentence to revise must exist');await dispatch('content.applyDelta',{nodeId:old.id,start:at,deleteCount:replace.length,insert:replace?manual:'\n'+manual,expectedRevision:old.revision});events.push({stage,kind:'explicit-second-chapter-manual-edit',range:{start:at,deleteCount:replace.length},locked:manual});const author=await currentNode(authors[1]!),prior=(await app!.capabilities.request<{text:string}>('content.read@1',{nodeId:author.id,start:0,length:author.length})).text;await dispatch('content.applyDelta',{nodeId:author.id,start:0,deleteCount:author.length,insert:prior.replace('尚无额外锁定句。','')+'\n作者在当前第2章稿新增并逐字锁定：'+manual+' 请保留该句及原意，其他修改只限必要审稿修复；时间仍遵守本章。',expectedRevision:author.revision});const held=await book('第二章人工改稿-暂停待继续.e8'),beforeResume=requests.length;
  await dispatch('system.document.replace',await parseProject(held));const rev=await ask<{identity:{epoch:string}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:rev.identity.epoch});assert.equal(requests.length,beforeResume);await dispatch('ai.workflow.continue@1',{runId:done.run!.id,cardId:second.id});const resumed=await wait(),after=await collect(resumed);assert.equal(resumed.run?.state,'completed','Manual continuation must finish every affected task');assert(after.write2?.includes(manual));
  for(const c of done.graph.cards.filter(c=>['第1章正文','第1章审稿','第1章状态','第1章状态复核'].includes(c.name)))assert.deepEqual(resumed.run!.tasks[c.id],before[c.id]);report.manualResume={additionalRequests:requests.length-beforeResume,preservedChapter1:true,lockedLinePreserved:true};report.autonomousWritingPassed=!resumeFile&&!events.some(e=>e.kind==='explicit-agent-manual-draft-repair');report.mechanicalContentPassed=results.every(r=>r.length&&r.pure);await save('manual-resumed-outputs.json',after);await book('连续三章-第二章人工修改后续跑.e8');report.workflowPassed=true;
  }
 }else throw Error('Unknown phase');
 report.completed=true;
}catch(e){report.completed=false;report.error=String(e);report.stack=e instanceof Error?e.stack:undefined;process.exitCode=1;try{await book('失败现场.e8');}catch{/* Keep report if startup failed. */}}
finally{await stop();await save('report.json',report);globalThis.fetch=originalFetch;process.stdout.write(JSON.stringify({phase:which,completed:report.completed,requests:requests.length,error:report.error,root})+'\n');}

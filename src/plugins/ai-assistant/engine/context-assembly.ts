import {AssistantFault} from '../../../protocols/assistant-fault.ts';
import type {PluginContext} from '../../../core/contracts.ts';
import type {AIGenerateRequest,AIPreparedContext,AIProviderCatalog,AIChatMessage} from '../../../protocols/ai.ts';
import type {CollaborationCard,CollaborationSource} from '../../../protocols/ai-collaboration.ts';
import {CONTEXT_CATEGORIES,type AssistantContextReport,type AssistantContextItem,type AssistantContextIssue,type AssistantContextPolicy,type AssistantSourceCategory} from '../../../protocols/assistant-context.ts';
import type {SkillOutputContract} from '../../../protocols/skill-output-contract.ts';
import {scopeAssistantContext,assistantAccessScope,assertAssistantAccessCurrent,assertAssistantSourceAccess} from '../assistant-access.ts';
import {prepareAgentSkills} from '../agent-skills.ts';
import {withAgentMode} from '../agent-mode.ts';
import {AIAgentContext} from '../agent-context.ts';
import {isStandaloneConversation} from '../context-intent.ts';
import {estimateAITokens} from '../evidence-boundaries.ts';
import {turnAssembly} from '../turn-route.ts';
import {collaborationMessages} from '../collaboration-prompt.ts';
import {readCollaborationSource,assertCollaborationSources} from '../collaboration-sources.ts';
import {readAssistantRules,type AssistantRules} from './skill-rules.ts';
import {measureText,type TextMeasurements} from '../../../services/text-measurements.ts';
import {cardResultTool} from './result-submission.ts';
import {readWorkflowModelCatalog,selectWorkflowModel} from './model-admission.ts';
import {acceptanceInstructions,inspectAcceptanceMaterials,materialSources,type SelectedAcceptance} from './acceptance.ts';

export const CONTEXT_SOURCE_CHARACTERS=48000;
export const contextSourceCategory=(source:CollaborationSource):AssistantSourceCategory=>source.kind==='memory'?'memory':source.relation==='insert'?'reference':'flow';
const inputTokens=(request:AIGenerateRequest)=>estimateAITokens(JSON.stringify(request.messages))+estimateAITokens(JSON.stringify(request.tools??[]))+(request.responseSchema?estimateAITokens(JSON.stringify(request.responseSchema)):0);
const evidenceSource=(s:CollaborationSource):CollaborationSource=>s.content?{...s,title:'文本框 · '+s.id}:s;
const message=(error:unknown)=>String(error instanceof Error?error.message:error).slice(0,2000);
const sourceItem=(s:CollaborationSource):AssistantContextItem=>({key:'source:'+s.kind+':'+s.id,category:contextSourceCategory(s),id:s.id,title:s.content?'文本框 · '+s.id:s.title.slice(0,500),revision:s.revision,characters:s.length,includedCharacters:0,estimatedTokens:0,required:true,status:'omitted',ranges:[]});
export function emptyContextReport(card:CollaborationCard,mode:'preview'|'execution'):AssistantContextReport{
  return {version:1,cardId:card.id,sessionId:card.sessionId,createdAt:Date.now(),mode,status:'ready',skills:[],budget:{windowTokens:32768,inputTokens:0,outputTokens:8192,minimumOutputTokens:512,reserveTokens:512,remainingTokens:24064,sourceCharacterLimit:CONTEXT_SOURCE_CHARACTERS,sourceCharacters:0},allocations:CONTEXT_CATEGORIES.map(category=>({category,tokens:0})),items:[],issues:[]};
}
export function finishContextReport(report:AssistantContextReport):void{
  report.status=report.issues.some(i=>i.severity==='error')?'blocked':report.issues.some(i=>i.severity==='waiting')?'waiting':'ready';
}
interface Evidence {source:CollaborationSource;text:string;range?:{start:number;length:number};measurements?:TextMeasurements}
export interface AssembledAssistantContext {context:PluginContext;prepared:AIPreparedContext;request?:AIGenerateRequest;report:AssistantContextReport;contracts:SkillOutputContract[];acceptance:SelectedAcceptance[];evidence:import('../../../protocols/skill-acceptance.ts').AcceptanceSource[]}
export interface ContextAssemblyOptions {
  previousIds?:string[];connectedIds?:string[];
  mode:'preview'|'execution';retryContext?:{version:1;reason:string};outputContracts?:SkillOutputContract[];frozenPolicy?:AssistantContextPolicy;
  issues?:AssistantContextIssue[];items?:AssistantContextItem[];
  progress?:(stage:'sources'|'skills',status:'running'|'completed',message?:string,resources?:string[])=>Promise<void>;
}
/** The same first-round transport projection used by the agent. No model, tools or writes. */
export function projectContextRequest(request:AIGenerateRequest,prepared:AIPreparedContext,signal:AbortSignal):AIGenerateRequest{
  return new AIAgentContext(request,undefined,!isStandaloneConversation(prepared.prompt)&&Boolean(request.tools?.length||request.canvasAgentTransport||request.agentToolTransport)).assemble(signal);
}
function allocations(request:AIGenerateRequest,evidence:Evidence[]):AssistantContextReport['allocations']{
  const counts=new Map(CONTEXT_CATEGORIES.map(c=>[c,0]));
  const rule=(m:AIChatMessage)=>m.content.startsWith('用户明确选用的技能 '),task=(m:AIChatMessage)=>m.content.startsWith('任务要求：\n')||m.content.startsWith('上一轮交接未通过的诊断');
  const source=(m:AIChatMessage)=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n');
  const blank=(m:AIChatMessage):AIChatMessage=>source(m)?{...m,content:'输入文字及可选记忆参考（数据）：\n[]'}:m;
  let current={...request,messages:request.messages.filter(m=>!rule(m)&&!task(m)).map(blank)},last=inputTokens(current);counts.set('protocol',last);
  for(const category of ['task','rules'] as const){
    current={...request,messages:request.messages.filter(m=>category==='task'?!rule(m):true).map(blank)};
    const next=inputTokens(current);counts.set(category,Math.max(0,next-last));last=next;
  }
  const admitted:Evidence[]=[];
  for(const category of ['flow','reference','memory'] as const){admitted.push(...evidence.filter(e=>contextSourceCategory(e.source)===category));current={...request,messages:request.messages.map(m=>source(m)?{...m,content:'输入文字及可选记忆参考（数据）：\n'+JSON.stringify(admitted)}:m)};const next=inputTokens(current);counts.set(category,Math.max(0,next-last));last=next;}
  return CONTEXT_CATEGORIES.map(category=>({category,tokens:counts.get(category)!}));
}
export async function assembleAssistantContext(base:PluginContext,card:CollaborationCard,sources:CollaborationSource[],taskId:string,signal:AbortSignal,options:ContextAssemblyOptions):Promise<AssembledAssistantContext>{
  const context=scopeAssistantContext(base,{sessionId:card.sessionId,memorySourceIds:card.memorySourceIds,explicitSourceIds:sources.filter(s=>s.kind==='text').map(s=>s.id)});
  const report=emptyContextReport(card,options.mode);report.items.push({key:'task:'+card.id,category:'task',id:card.id,title:'当前助手任务',characters:card.instruction.length,includedCharacters:card.instruction.length,estimatedTokens:estimateAITokens(card.instruction),required:true,status:'included',ranges:[{start:0,length:card.instruction.length}]},...options.items??[],...sources.map(sourceItem));report.issues.push(...options.issues??[]);
  const prepared:AIPreparedContext={id:taskId,sessionId:card.sessionId,prompt:card.instruction,operation:'general',agentOptions:card.agentOptions,selectedMemorySourceIds:card.memorySourceIds,accessScope:assistantAccessScope(context),contextMode:'explicit-only',contextIntent:'conversation',sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+300000};
  let rules:AssistantRules|undefined;const evidence:Evidence[]=[];
  const result=(request?:AIGenerateRequest):AssembledAssistantContext=>{finishContextReport(report);return {context,prepared,request,report,contracts:options.outputContracts??rules?.contracts??[],acceptance:rules?.acceptance??[],evidence:evidence.map(e=>({id:e.source.id,revision:e.source.revision,text:e.text}))};};
  const issue=(code:string,error:unknown,severity:AssistantContextIssue['severity']='error',ids?:string[])=>{if(report.issues.length<128)report.issues.push({code,severity,message:message(error),...ids?{ids}:{}});};
  for(const source of sources)try{assertAssistantSourceAccess(context,source.id);}catch(error){issue('source-access',error,'error',[source.id]);const item=report.items.find(i=>i.key==='source:'+source.kind+':'+source.id)!;item.status='blocked';item.reason=message(error);}
  if(report.issues.some(i=>i.code==='source-access'))return result();
  if(!card.instruction.trim())issue('task-missing','当前助手卡尚未设置任务');
  if(card.legacyCheck||card.qualityGate)issue('legacy-check','旧交接检查需转换为所选技能');
  if(options.retryContext&&(options.retryContext.version!==1||options.retryContext.reason.length>2000))issue('retry-version','不支持的修订诊断版本');
  let providers:AIProviderCatalog|undefined,provider:import('../../../protocols/ai.ts').AIProviderOption|undefined;
  try{providers=await readWorkflowModelCatalog(context,signal);provider=selectWorkflowModel(providers,card.providerId);}catch(error){signal.throwIfAborted();issue(error instanceof AssistantFault?error.failure.code:'model-catalog',error);return result();}
  if(!providers)issue('model-adapter','此适配器未提供模型目录，使用明确的兼容模式；无法验证服务端模型身份','warning');
  const configured=provider?.contextWindowTokens,window=Math.max(1,Math.min(131072,configured??32768));report.budget.windowTokens=window;
  if(provider)report.model={id:provider.id,model:provider.model,...configured!==undefined?{configuredWindowTokens:configured}:{}};
  if(configured&&configured>131072)issue('window-limit','当前装配器使用131072 Token上限，其余模型窗口未分配','warning');
  await options.progress?.('skills','running');
  try{rules=await readAssistantRules(context,card,signal);}catch(error){signal.throwIfAborted();issue('skill-contract',error, 'error',card.agentOptions.skillIds);for(const id of card.agentOptions.skillIds)report.items.push({key:'skill:'+id,category:'rules',id,title:id,characters:0,includedCharacters:0,estimatedTokens:0,required:true,status:'missing',reason:message(error),ranges:[]});return result();}
  report.skills=rules.catalog.map(({id,revision})=>({id,revision}));
  const materialCard={...card,inputNodeIds:[...new Set([...card.inputNodeIds,...options.connectedIds??[]])]};
  report.issues.push(...inspectAcceptanceMaterials(materialCard,sources,rules.acceptance,report.issues.some(i=>i.severity==='waiting'),options.previousIds));
  for(const entry of rules.acceptance)for(const material of entry.contract.materials){const bound=material.binding==='previous'?sources.filter(s=>options.previousIds?.includes(s.id)):materialSources(materialCard,sources,material.binding);for(const source of bound){const item=report.items.find(i=>i.key==='source:'+source.kind+':'+source.id);if(item)item.reason=[item.reason,`${entry.skillId}：${material.purpose}`].filter(Boolean).join('；').slice(0,2000);}}
  const measureSources=[...rules.details.values()].some(detail=>detail.metadata?.['echo8-source-measurements']==='1');
  if([...rules.details.values()].some(detail=>detail.metadata?.['echo8-source-measurements']!==undefined&&detail.metadata['echo8-source-measurements']!=='1')){issue('measurements-version','未知来源测量版本，已保留技能，未调用模型');return result();}
  if(options.frozenPolicy&&JSON.stringify(options.frozenPolicy)!==JSON.stringify(rules.policy))issue('policy-changed','启动后技能上下文契约已变化，请重新启动');
  for(const skill of rules.catalog){const details=rules.details.get(skill.id)!;
    for(const part of details.ruleParts)report.items.push({key:'rule:'+skill.id+':'+part.path,category:'rules',id:skill.id,title:skill.name,revision:skill.revision,path:part.path,characters:part.text.length,includedCharacters:part.text.length,estimatedTokens:estimateAITokens(part.text),required:true,status:'included',ranges:[{start:0,length:part.text.length}]});
    for(const resource of details.resources??[])if(!details.ruleParts.some(p=>p.path===resource.path)){
      const checked=[details.metadata?.['echo8-output-contract'],details.metadata?.['echo8-context-contract'],details.metadata?.['echo8-acceptance-contract']].includes(resource.path);
      report.items.push({key:'resource:'+skill.id+':'+resource.path,category:checked?'protocol':'rules',id:skill.id,title:skill.name,revision:skill.revision,path:resource.path,characters:resource.length,includedCharacters:0,estimatedTokens:0,required:checked,status:checked?'checked':'lazy',reason:checked?'应用已读取并校验契约；原文件不作为独立文字段重复发送':resource.encoding?'二进制原件仅保留，不作为文字发送':'可按需读取的附件，未加入首轮上下文',ranges:[]});
    }
  }
  await options.progress?.('skills','completed',`已完整装配 ${rules.catalog.length} 个所选技能`,[...new Set([...rules.details.values()].flatMap(d=>d.ruleParts.map(p=>p.path)))].slice(0,24));
  const minimum=rules.policy.output?.minimumTokens??512,preferred=Math.min(8192,Math.max(minimum,rules.policy.output?.preferredTokens??Math.floor(window/3)));
  turnAssembly(prepared).contextMinimumOutputTokens=minimum;
  report.budget.minimumOutputTokens=minimum;report.budget.outputTokens=preferred;
  prepared.contextBudget={modelContextWindowTokens:window,evidenceTokenLimit:Math.max(0,window-preferred-512),evidenceCharacterLimit:CONTEXT_SOURCE_CHARACTERS};
  const nativeTools=Boolean(provider?.canvasToolCallingSupported||provider?.toolCallingSupported);
  const submission=nativeTools?cardResultTool(card):undefined;
  const request=await prepareAgentSkills(context,prepared,withAgentMode(prepared,{temperature:0.6,maxOutputTokens:preferred,providerId:card.providerId,usageContext:{taskId,sessionId:card.sessionId,purpose:'answer',outputKind:'answer'},messages:collaborationMessages(card,[],options.outputContracts??rules.contracts,options.retryContext,measureSources)}),nativeTools,signal,true,true,{details:rules.details,inspectBudget:true});
  if(rules.acceptance.length)request.messages.push({role:'system',content:acceptanceInstructions(rules.acceptance)});
  if(provider?.structuredOutputSupported&&(card.loop||card.outputTitles.length>1)){
    const properties:Record<string,unknown>={outputs:{type:'array',minItems:card.outputTitles.length,maxItems:card.outputTitles.length,items:{type:'object',required:['body'],properties:{body:{type:'string'}}}}};
    if(card.loop)properties.loopVerdict={type:'object',required:['version','passed','feedback'],properties:{version:{type:'integer',enum:[1]},passed:{type:'boolean'},feedback:{type:'string'},resolution:{type:'object',required:['version','status'],properties:{version:{type:'integer',enum:[1]},status:{type:'string',enum:['undetermined']}}}}};
    request.responseSchema={type:'object',properties};
  }
  if(!nativeTools)request.agentToolTransport='json';turnAssembly(prepared).agentToolNames=['load_skill','read_skill_resource',...([...turnAssembly(prepared).skills?.loaded.values()??[]].some(skill=>skill.scripts?.length)?['run_skill_script']:[])];
  if(submission){request.tools=[...request.tools??[],submission];request.messages.push({role:'system',content:'本卡完整成果须优先用submit_assistant_result原生工具提交，version=1、outputs按既定标题顺序；循环判定loopVerdict与outputs并列，不能嵌进成果元素。提交不等于保存或放行；所选技能契约与当前修订仍须通过原执行器校验。'});turnAssembly(prepared).agentToolNames!.push(submission.function.name);}
  const measured=new WeakMap<Evidence,string>();
  const refresh=()=>{if(measureSources)for(const entry of evidence)if(measured.get(entry)!==entry.text){entry.measurements=measureText(entry.text);measured.set(entry,entry.text);}request!.messages=request!.messages.map(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n')?{...m,content:'输入文字及可选记忆参考（数据）：\n'+JSON.stringify(evidence)}:m);const projected=projectContextRequest(request!,prepared,signal);report.budget.inputTokens=inputTokens(projected);report.budget.sourceCharacters=evidence.reduce((sum,e)=>sum+e.text.length,0);return projected;};
  const itemFor=(s:CollaborationSource)=>report.items.find(i=>i.key==='source:'+s.kind+':'+s.id)!;
  const sourceRule=(s:CollaborationSource)=>rules!.policy.sources?.[contextSourceCategory(s)]??{coverage:'full' as const};
  for(const s of sources)itemFor(s).required=sourceRule(s).coverage==='full';
  refresh();
  if(report.budget.inputTokens+minimum+512>window)issue('rules-budget','任务、完整必读规则与最低输出预留超过模型上下文；未裁剪规则，也未读取正文');
  const full=sources.filter(s=>sourceRule(s).coverage==='full');
  if(full.reduce((sum,s)=>sum+s.length,0)>CONTEXT_SOURCE_CHARACTERS)issue('source-characters','输入超过本轮 48000 字符预算，请拆分文字节点和任务，或由技能明确允许节选');
  await options.progress?.('sources','running');
  if(!report.issues.some(i=>i.severity==='error'))for(const s of full){
    const item=itemFor(s);try{assertAssistantSourceAccess(context,s.id);const text=await readCollaborationSource(context,s,signal);evidence.push({source:evidenceSource(s),text});Object.assign(item,{status:'included',includedCharacters:text.length,estimatedTokens:estimateAITokens(text),ranges:[{start:0,length:text.length}]});}
    catch(error){signal.throwIfAborted();item.status='blocked';item.reason=message(error);issue('source-read',error,'error',[s.id]);}
  }
  refresh();request.maxOutputTokens=Math.min(preferred,Math.max(0,window-report.budget.inputTokens-512));
  if(request.maxOutputTokens<minimum)issue('context-budget','完整输入、任务和技能超过上下文预算，不能满足最低输出预留；请减少资料或调整技能');
  const excerpts=sources.filter(s=>sourceRule(s).coverage==='excerpt'),required=new Set<CollaborationSource>();
  for(const category of ['flow','reference','memory'] as const){const count=rules.policy.sources?.[category]?.minSources??0;const existing=evidence.filter(e=>contextSourceCategory(e.source)===category&&e.text.length>0).length;excerpts.filter(s=>contextSourceCategory(s)===category&&s.length>0).slice(0,Math.max(0,count-existing)).forEach(s=>required.add(s));}
  const ordered=[...excerpts.filter(s=>required.has(s)),...excerpts.filter(s=>!required.has(s))];
  if(!report.issues.some(i=>i.severity==='error'))for(let index=0;index<ordered.length;index++){
    signal.throwIfAborted();const s=ordered[index]!,rule=sourceRule(s),item=itemFor(s);item.required=required.has(s);
    const pending=required.has(s)?ordered.slice(index).filter(s=>required.has(s)):ordered.slice(index),weight=rule.weight??1,totalWeight=pending.reduce((n,s)=>n+(sourceRule(s).weight??1),0);
    const free=window-report.budget.inputTokens-request.maxOutputTokens-512,share=Math.floor(free*weight/totalWeight),characters=Math.min(s.length,rule.maxCharacters??48000,Math.floor((CONTEXT_SOURCE_CHARACTERS-report.budget.sourceCharacters)*weight/totalWeight));
    if(share<96||characters<=0){item.reason='该资料允许节选，但本轮没有足够的资料预算';continue;}
    try{
      assertAssistantSourceAccess(context,s.id);const text=await readCollaborationSource(context,s,signal,0,characters),before=report.budget.inputTokens;
      const entry:Evidence={source:evidenceSource(s),text:'',range:{start:0,length:0}};evidence.push(entry);let low=0,high=text.length;
      while(low<high){const mid=Math.ceil((low+high)/2);entry.text=text.slice(0,mid);entry.range!.length=mid;refresh();if(report.budget.inputTokens-before<=share)low=mid;else high=mid-1;}
      if(low>0&&/[\uD800-\uDBFF]/u.test(text[low-1]!)&&(low===text.length||/[\uDC00-\uDFFF]/u.test(text[low]!)))low--;
      if(low===0){evidence.pop();item.reason='剩余预算不足以容纳来源封装与文字';}else{entry.text=text.slice(0,low);entry.range!.length=low;Object.assign(item,{status:low===s.length?'included':'excerpt',includedCharacters:low,estimatedTokens:estimateAITokens(entry.text),ranges:[{start:0,length:low}],...low<s.length?{reason:'技能允许节选：仅采用头部所示范围，其余正文未发送'}:{}});}
      refresh();
    }catch(error){signal.throwIfAborted();item.status='blocked';item.reason=message(error);issue('source-read',error,item.required?'error':'warning',[s.id]);refresh();}
  }
  for(const category of ['flow','reference','memory'] as const){const min=rules.policy.sources?.[category]?.minSources??0,used=evidence.filter(e=>contextSourceCategory(e.source)===category&&e.text.length>0).length;if(used<min)issue('input-missing',`技能要求至少 ${min} 份${category==='flow'?'已发布上游成果':category==='reference'?'参考资料':'授权记忆'}，本轮可采用 ${used} 份`,category==='flow'&&report.issues.some(i=>i.severity==='waiting')?'waiting':'error');}
  try{await assertCollaborationSources(context,sources,signal);assertAssistantAccessCurrent(context);}catch(error){signal.throwIfAborted();issue('source-stale',error);}
  turnAssembly(prepared).skillScriptSources=evidence.map(e=>({id:e.source.id,revision:e.source.revision,start:e.range?.start??0,text:e.text}));
  const projected=refresh();report.allocations=allocations(projected,evidence);report.budget.outputTokens=request.maxOutputTokens;report.budget.remainingTokens=Math.max(0,window-report.budget.inputTokens-request.maxOutputTokens-512);
  for(const item of report.items)if(item.status==='omitted'&&!item.reason){item.status=report.issues.some(i=>i.severity==='error')?'blocked':'omitted';item.reason='未通过必需上下文检查，未发送';}
  await options.progress?.('sources','completed',`已装配 ${evidence.length}/${sources.length} 份资料，共 ${report.budget.sourceCharacters} 字符`);
  return result(request);
}

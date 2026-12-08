import {isRecord,type PluginContext} from '../../core/contracts.ts';
import {invalidAssistantArgument} from '../../protocols/assistant-fault.ts';
import type {AIToolDefinition,AIChatToolCall,AIChatMessage,AIPreparedContext} from '../../protocols/ai.ts';
import type {AISkillDescriptor,AISkillReadContribution,AISkillResourceReadContribution} from '../../protocols/ai-skills.ts';
import type {SkillScriptDescriptor,SkillScriptArguments} from '../../protocols/skill-scripts.ts';
import {parseScriptManifest,parseScriptProgram,executeScriptProgram} from '../../services/skill-script-program.ts';
import {turnAssembly} from './turn-route.ts';
import {SkillScriptBatches,isSkillScriptBatch} from './skill-script-batches.ts';
import {assertAssistantAccessCurrent} from './assistant-access.ts';
const batches=new WeakMap<object,SkillScriptBatches>();
const digest=async(text:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const canonical=(value:unknown,depth=0):unknown=>{if(depth>32)throw invalidAssistantArgument('skill-script-depth','脚本参数超过32层');return Array.isArray(value)?value.map(v=>canonical(v,depth+1)):isRecord(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k],depth+1)])):value;};
function admittedSource(state:ReturnType<typeof turnAssembly>,ref:{id:string;revision:number}){
 const source=state.skillScriptSources?.find(s=>s.id===ref.id&&s.revision===ref.revision);if(source)return source;
 const current=state.skillScriptSources?.find(s=>s.id===ref.id);if(current)throw invalidAssistantArgument('skill-source-revision',`只能计算本轮已装配来源和修订：${ref.id}提交修订${ref.revision}，本轮实际修订${current.revision}。请使用本轮来源的实际修订，不重查或重放旧版本`);
 throw Error('只能计算本轮已装配的来源和修订');
}
const batchBinding=(state:ReturnType<typeof turnAssembly>,skill:AISkillDescriptor,script:string,programText:string)=>digest(JSON.stringify([skill.provider,skill.id,skill.revision,script,programText,state.skillBatchRecovery?.binding,state.skillScriptSources??[]]));

/** Revalidate before even showing the recovery directory to a fresh model turn. */
export async function validSkillBatchRecovery(context:PluginContext,prepared:AIPreparedContext,signal:AbortSignal){
 const state=turnAssembly(prepared),valid=[];
 for(const checkpoint of state.skillBatchRecovery?.checkpoints??[]){
  const skill=state.skills?.catalog.find(s=>s.id===checkpoint.input.id),loaded=skill&&state.skills?.loaded.get(skill.id),script=loaded?.scripts?.find(s=>s.id===checkpoint.input.script),file=script&&loaded?.resources?.find(r=>r.path===script.path&&!r.encoding);
  if(!skill||!script||!file)continue;
  const programText=await asset(context,skill,script.path,file.length,signal),program=parseScriptProgram(programText);
  if(program.version>=4&&program.parameterBatch?.recovery?.mode==='source-bound'&&checkpoint.binding===await batchBinding(state,skill,script.id,programText))valid.push(checkpoint);
 }
 return valid;
}

export const RUN_SKILL_SCRIPT_TOOL:AIToolDefinition={type:'function',function:{name:'run_skill_script',description:'运行已加载技能声明的受限数据脚本。只能计算已装配来源或提交文字，不能执行代码、联网、读文件或直接写画布。可用outputPath选择真实结果作为最终成果，免去模型誊写；仍由原执行器保存。',parameters:{type:'object',additionalProperties:false,required:['id','script'],properties:{id:{type:'string',maxLength:100},script:{type:'string',maxLength:80},sourceIds:{type:'array',maxItems:8,items:{type:'object',additionalProperties:false,required:['id','revision'],properties:{id:{type:'string'},revision:{type:'integer',minimum:1}}}},text:{type:'string',maxLength:24000},texts:{type:'array',minItems:1,maxItems:8,items:{type:'string',maxLength:24000},description:'多份未保存文字，顺序由脚本决定；合计最多24000字符。与text、sourceIds互斥，版本对照用两份'},parameters:{type:'object'},batch:{type:'object',additionalProperties:false,required:['version','action'],properties:{version:{type:'integer',enum:[1]},action:{type:'string',enum:['begin','append','replace','read','finish','discard']},id:{type:'string'},partId:{type:'string'}},description:'脚本v3及以上声明后可分批暂存长数组参数；v4来源绑定片段可保存恢复，read核对片段。begin传来源、固定parameters和空数组；append传返回的id、唯一partId及该数组片段；finish只传id和outputPath，不重抄参数。中间不计算、不保存，片段1至3条为宜'},outputFormat:{type:'string',enum:['json','text'],description:'默认JSON诊断；json不填outputPath则只返回计数/结果，继续对话，不提交成果。text须由脚本声明，outputPath用空数组，直接交付通过检查的原文或修订稿'},outputPath:{type:'array',maxItems:4,items:{type:'string',maxLength:80},description:'可选。指定结果内的字段路径并结束本轮，作为完整JSON成果；状态候选用["candidate"]。须单独调用，未填写则继续对话。'}}}}};
async function asset(context:PluginContext,skill:AISkillDescriptor,path:string,length:number,signal:AbortSignal):Promise<string>{
  if(length>16000)throw Error('技能脚本文件超过16000字符');const parts:string[]=[];
  for(let start=0;start<length;start+=8192){const size=Math.min(8192,length-start),reads=await context.capabilities.requestAll<AISkillResourceReadContribution>('ai.skills.resourceRead@1',{version:1,id:skill.id,expectedRevision:skill.revision,path,start,length:size},signal);signal.throwIfAborted();const found=reads.filter(r=>r.handled&&r.provider===skill.provider&&r.revision===skill.revision&&r.id===skill.id&&r.path===path&&r.start===start&&r.totalCharacters===length&&r.text?.length===size);if(found.length!==1)throw Error('技能脚本缺失或修订已变化');parts.push(found[0]!.text!);}
  return parts.join('');
}
export async function readSkillScriptCatalog(context:PluginContext,skill:AISkillDescriptor,details:AISkillReadContribution,signal:AbortSignal):Promise<SkillScriptDescriptor[]>{
  const path=details.metadata?.['echo8-script-manifest'];if(!path)return [];
  if(path!=='scripts/tools.json')throw Error('未知技能脚本目录路径，请保留原件并适配');
  const resource=details.resources?.find(r=>r.path===path&&!r.encoding);if(!resource)throw Error('缺少技能脚本目录');
  const manifest=parseScriptManifest(await asset(context,skill,path,resource.length,signal));
  for(const script of manifest.scripts){const file=details.resources?.find(r=>r.path===script.path&&!r.encoding);if(!file)throw Error('缺少声明的技能脚本：'+script.path);parseScriptProgram(await asset(context,skill,script.path,file.length,signal));}
  return manifest.scripts;
}
export async function executeSkillScript(context:PluginContext,prepared:AIPreparedContext,call:AIChatToolCall,signal:AbortSignal,allowOutput=true):Promise<AIChatMessage&{finalText?:string}>{
  signal.throwIfAborted();assertAssistantAccessCurrent(context);if(call.arguments.length>28000)throw Error('技能脚本参数超过28000字符');const v:unknown=JSON.parse(call.arguments);
  if(isRecord(v)&&v.batch!==undefined){
    if(!isSkillScriptBatch(v.batch))throw invalidAssistantArgument('skill-batch-shape','分批参数无效：batch.version=1；begin只传action，不带batch.id/partId。append、replace、read须传工具实际返回的batch.id及partId；finish/discard只传id，不带partId。不能用技能id代替批次id。');
    if(v.batch.action!=='begin'&&(v.sourceIds!==undefined||v.text!==undefined||v.texts!==undefined))throw invalidAssistantArgument('skill-batch-input','分批参数无效：只有begin携带sourceIds、text或texts。append/replace只传parameters:{声明的数组:[完整条目]}；read/finish/discard不重传来源。固定参数也只在begin提交。');
  }
  if(!isRecord(v)||Object.keys(v).some(k=>!['id','script','sourceIds','text','texts','parameters','batch','outputPath','outputFormat'].includes(k))||typeof v.id!=='string'||typeof v.script!=='string'||v.text!==undefined&&(typeof v.text!=='string'||v.text.length>24000)||v.texts!==undefined&&(!Array.isArray(v.texts)||v.texts.length<1||v.texts.length>8||v.texts.some(t=>typeof t!=='string')||v.texts.reduce((n,t)=>n+String(t).length,0)>24000)||v.parameters!==undefined&&!isRecord(v.parameters)||v.sourceIds!==undefined&&(!Array.isArray(v.sourceIds)||v.sourceIds.length<1||v.sourceIds.length>8||v.sourceIds.some(s=>!isRecord(s)||Object.keys(s).some(k=>!['id','revision'].includes(k))||typeof s.id!=='string'||!Number.isSafeInteger(s.revision)||Number(s.revision)<1))||v.batch!==undefined&&!isSkillScriptBatch(v.batch)||([v.text!==undefined,v.texts!==undefined,v.sourceIds!==undefined].filter(Boolean).length!==(isSkillScriptBatch(v.batch)&&v.batch.action!=='begin'?0:1))||v.outputFormat!==undefined&&(!['json','text'].includes(String(v.outputFormat))||v.outputFormat==='text'&&v.outputPath===undefined))throw Error('脚本参数无效：id须为已加载技能ID，script须为其脚本标识；只能选择sourceIds、text、texts其中一种；两份未保存稿用texts:[原稿,新稿]。读取附件应单独调用read_skill_resource，不能把工具名填进id或script。尚未执行任何操作');
  if(v.outputPath!==undefined&&(!allowOutput||!Array.isArray(v.outputPath)||v.outputPath.length>4||v.outputPath.some(k=>typeof k!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u.test(k)||['__proto__','constructor','prototype'].includes(k))))throw Error('结果提交路径无效，或本阶段必须使用专属提交工具');
  let input=v as unknown as SkillScriptArguments;const state=turnAssembly(prepared),skill=state.skills?.catalog.find(s=>s.id===input.id),loaded=skill&&state.skills?.loaded.get(skill.id),script=loaded?.scripts?.find(s=>s.id===input.script);
  if(!skill||!loaded||!script||loaded.revision!==skill.revision)throw Error('脚本不属于本轮已加载技能，不能扩大能力');
  const file=loaded.resources?.find(r=>r.path===script.path&&!r.encoding);if(!file)throw Error('脚本资料缺失');
  const programText=await asset(context,skill,script.path,file.length,signal),program=parseScriptProgram(programText);
  let settle:((accepted:boolean)=>void)|undefined,acceptedBatch=false;
  try{
  if(input.batch){
    const binding=await batchBinding(state,skill,script.id,programText);signal.throwIfAborted();assertAssistantAccessCurrent(context);
    // Verify admission even for a prepare-only receipt. No batch can load additional sources.
    input.sourceIds?.forEach(ref=>admittedSource(state,ref));
    const checks=await context.capabilities.requestAll<AISkillReadContribution>('ai.skills.read@1',{version:1,id:skill.id,expectedRevision:skill.revision},signal);signal.throwIfAborted();if(checks.filter(r=>r.handled&&r.skill?.provider===skill.provider&&r.skill.revision===skill.revision).length!==1)throw Error('暂存期间技能修订已变化');
    let store=batches.get(state);if(!store){store=new SkillScriptBatches(state.skillBatchRecovery?.checkpoints);batches.set(state,store);}const staged=store.resolve(input,program,binding);
    if(staged.receipt){await state.skillBatchRecovery?.save(store.snapshot());signal.throwIfAborted();return {role:'tool',toolCallId:call.id,content:JSON.stringify(staged.receipt)};}input=staged.input!;settle=staged.settle;
  }
  const bound=input.sourceIds?.map(ref=>admittedSource(state,ref));
  const texts=bound?.map(s=>s.text)??input.texts??[input.text!];
  const result=await executeScriptProgram(program,texts,input.parameters??{},signal);signal.throwIfAborted();assertAssistantAccessCurrent(context);
  const inputSha256=await digest(JSON.stringify(canonical([skill.provider,skill.id,skill.revision,programText,bound?.map(s=>({id:s.id,revision:s.revision,start:s.start})),texts,input.parameters??{},input.outputPath,input.outputFormat])));signal.throwIfAborted();
  let finalText:string|undefined,projection:{format:'text';accepted:boolean;input?:number;result?:'text';reason?:string}|undefined;
  if(input.outputFormat==='text'){
    const rule=program.textProjection;if(program.version<2||!rule||input.outputPath?.length!==0)throw Error('脚本未声明文字投影，或文字投影路径不是空数组');
    if(!isRecord(result)||!Number.isSafeInteger(result.errorCount))throw Error('计算结果缺少可校验的错误计数');
    const accepted=!rule.requireNoErrors||result.errorCount===0;projection={format:'text',accepted,...rule.result?{result:rule.result}:{input:rule.input},...accepted?{}:{reason:'技能声明的错误尚未解决；原文未提交。分批修订仍保留，可append新修订或replace原片段后再finish'}};
    if(accepted){finalText=rule.result==='text'?typeof result.text==='string'?result.text:undefined:texts[rule.input!];if(finalText===undefined||finalText.length>16000)throw Error('提交原文超过16000字符或不存在，请按范围拆分');}
  }else if(input.outputPath!==undefined){let selected=result;for(const key of input.outputPath){if(!isRecord(selected)||!Object.hasOwn(selected,key))throw Error('计算结果中不存在提交路径，未接受成果');selected=selected[key];}finalText=JSON.stringify(selected);if(finalText===undefined||finalText.length>16000)throw Error('提交结果超过预算或无效');}
  // Revalidate skill revision after asynchronous computation; no stale result can impersonate current rules.
  const checks=await context.capabilities.requestAll<AISkillReadContribution>('ai.skills.read@1',{version:1,id:skill.id,expectedRevision:skill.revision},signal);signal.throwIfAborted();if(checks.filter(r=>r.version===1&&r.handled&&r.skill?.id===skill.id&&r.skill.provider===skill.provider&&r.skill.revision===skill.revision).length!==1)throw Error('计算期间技能修订已变化');
  const exposedResult=finalText!==undefined?{...isRecord(result)&&isRecord(result.measurements)?{measurements:result.measurements}:{},projected:true,characters:finalText.length,sha256:await digest(finalText)}:program.operation==='edit-text'&&isRecord(result)?Object.fromEntries(Object.entries(result).filter(([key])=>key!=='text')):result;signal.throwIfAborted();assertAssistantAccessCurrent(context);
  const content=JSON.stringify({version:2,inputSha256,id:skill.id,revision:skill.revision,script:input.script,operation:program.operation,inputKind:bound?'admitted-source':input.texts?'submitted-texts':'submitted-text',...input.texts?{inputCount:input.texts.length}:{},sources:bound?.map(s=>({id:s.id,revision:s.revision,start:s.start,length:s.text.length})),result:exposedResult,...projection?{projection}:{},...program.textProjection&&input.outputPath===undefined?{nextAction:isRecord(result)&&result.errorCount===0?'当前检查已无错误。不要重复计数；若这是最终文字，单独调用本脚本并保留当前输入/批次，增加outputPath:[]、outputFormat:"text"提交检查过的原文或修订稿。':'当前结果尚有错误。请实际修改文字/修订片段后再检查，不要重复查询相同输入。'}:{},saved:false,scope:'计算结果或提案，不证明语义真实或画布已保存；写入必须沿用原有成果事务。'}).replaceAll('<','\\u003c').replaceAll('>','\\u003e');
  if(content.length>16000)throw Error('脚本结果超过16000字符，请分页查询或拆分状态，未写入任何内容');
  acceptedBatch=program.operation==='edit-text'?projection?.accepted===true&&finalText!==undefined:projection?.accepted!==false;return {role:'tool',toolCallId:call.id,content,...finalText!==undefined?{finalText}:{}};
  }finally{settle?.(acceptedBatch);if(settle&&!signal.aborted){const store=batches.get(state);if(store)await state.skillBatchRecovery?.save(store.snapshot());}}
}

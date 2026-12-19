import { createId,isRecord } from '../../core/contracts.ts';
import { MAX_SKILL_BATCH_PARTS } from '../../protocols/assistant-execution-limits.ts';
import { invalidAssistantArgument } from '../../protocols/assistant-fault.ts';
import { isSkillBatchCheckpoints,type SkillBatchCheckpoint } from '../../protocols/skill-batch-recovery.ts';
import type { SkillScriptArguments,SkillScriptBatch,SkillScriptProgram } from '../../protocols/skill-scripts.ts';

const stable=(value:unknown):string=>JSON.stringify(value,(_,v)=>isRecord(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const same=(a:unknown,b:unknown)=>stable(a)===stable(b);
const checkpoint=(e:Entry):SkillBatchCheckpoint=>({version:1,binding:e.binding,input:{id:e.input.id,script:e.input.script,sourceIds:e.input.sourceIds,parameters:e.input.parameters},array:e.array,maxItems:e.maxItems,revision:e.revision,parts:[...e.parts].map(([id,items])=>({id,items}))});
const safe=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/u.test(v)&&!['__proto__','constructor','prototype'].includes(v);
export function isSkillScriptBatch(v:unknown):v is SkillScriptBatch{
 return isRecord(v)&&v.version===1&&['begin','append','replace','read','finish','discard'].includes(String(v.action))&&Object.keys(v).every(k=>['version','action','id','partId'].includes(k))&&(v.action==='begin'?v.id===undefined&&v.partId===undefined:safe(v.id)&&(['append','replace','read'].includes(String(v.action))?safe(v.partId):v.partId===undefined));
}
interface Entry {binding:string;input:SkillScriptArguments;array:string;maxItems:number;parts:Map<string,unknown[]>;busy:boolean;revision:number;recoverable:boolean}
export interface BatchResolution {receipt?:Record<string,unknown>;input?:SkillScriptArguments;settle?:(accepted:boolean)=>void}
/** Inert arguments only. Persistence is explicitly opted into by v4 source-bound programs. */
export class SkillScriptBatches {
 private entries=new Map<string,Entry>();private issued=0;
 private pending:SkillBatchCheckpoint[];
 constructor(checkpoints:SkillBatchCheckpoint[]=[]){if(!isSkillBatchCheckpoints(checkpoints))throw invalidAssistantArgument('skill-checkpoint-invalid','暂存恢复数据版本或内容无效，原件保留');this.pending=structuredClone(checkpoints);}
 snapshot():SkillBatchCheckpoint[]{
  const current=[...this.entries.values()].filter(e=>e.recoverable&&e.parts.size).map(checkpoint);
  const result=[...this.pending,...current];if(!isSkillBatchCheckpoints(result))throw invalidAssistantArgument('skill-checkpoint-budget','恢复片段超过总量预算，请完成或丢弃已有批次');return structuredClone(result);
 }
 resolve(input:SkillScriptArguments,program:SkillScriptProgram,binding:string):BatchResolution{
  const b=input.batch!;if(program.version<3||!program.parameterBatch)throw invalidAssistantArgument('skill-script-invalid','脚本未声明分批参数能力，不能暂存');
  const receipt=(id:string,e:Entry,unchanged=false)=>({version:1,id:input.id,script:input.script,batch:{version:1,id,status:'open',revision:e.revision,array:e.array,parts:e.parts.size,partIds:[...e.parts.keys()],items:[...e.parts.values()].reduce((n,a)=>n+a.length,0)},unchanged,saved:false,scope:'只暂存完整参数片段，尚未保存成果；最后须finish。恢复须重新begin取得新id，read可核对完整片段'});
  if(b.action==='begin'){
   if(input.outputPath!==undefined||input.outputFormat!==undefined)throw invalidAssistantArgument('skill-script-invalid','分批begin不能提交成果');
   const array=program.parameterBatch.array;if(!isRecord(input.parameters)||!Array.isArray(input.parameters[array])||(input.parameters[array] as unknown[]).length)throw invalidAssistantArgument('skill-script-invalid','分批begin须提供固定参数及空数组：'+array);
   if(this.entries.size>=4||this.issued>=32)throw invalidAssistantArgument('skill-script-invalid','本次执行暂存批次超过预算');if(JSON.stringify(input.parameters).length>48000)throw invalidAssistantArgument('skill-script-invalid','暂存参数超过48000字符');
    const recoverable=program.version>=4&&program.parameterBatch.recovery?.mode==='source-bound'&&!!input.sourceIds?.length;
   const match=recoverable?this.pending.find(c=>c.binding===binding&&same(c.input,{id:input.id,script:input.script,sourceIds:input.sourceIds,parameters:input.parameters})):undefined;
   // Replaced sources/skills cannot smuggle an old preparation into a new attempt.
   this.pending=this.pending.filter(c=>c!==match&&!(c.input.id===input.id&&c.input.script===input.script&&c.binding!==binding));
   const id=createId('skill-batch'),e:Entry={binding,input:structuredClone({...input,batch:undefined}),array,maxItems:program.parameterBatch.maxItems,parts:new Map(match?.parts.map(p=>[p.id,structuredClone(p.items)])),busy:false,revision:match?.revision??0,recoverable};this.entries.set(id,e);this.issued++;return {receipt:{...receipt(id,e),restored:!!match}};
  }
  const e=this.entries.get(b.id!);if(!e||e.binding!==binding||e.input.id!==input.id||e.input.script!==input.script)throw invalidAssistantArgument('skill-script-invalid','分批标识不属于本次执行或技能/来源修订已变化；须重新begin');
  if(e.busy)throw invalidAssistantArgument('skill-script-invalid','分批正在计算，不能重复提交或修改');
  if(b.action==='read'){if(input.parameters!==undefined||input.outputPath!==undefined||input.outputFormat!==undefined)throw invalidAssistantArgument('skill-script-invalid','read只能核对片段，不能修改或提交');const items=e.parts.get(b.partId!);if(!items)throw invalidAssistantArgument('skill-script-invalid','read的partId不存在');return {receipt:{...receipt(b.id!,e),part:{id:b.partId,items:structuredClone(items)}}};}
  if(b.action==='discard'){this.entries.delete(b.id!);return {receipt:{version:1,batch:{id:b.id,status:'discarded'},saved:false}};}
  if(b.action==='append'||b.action==='replace'){
   if(input.outputPath!==undefined||input.outputFormat!==undefined||!isRecord(input.parameters)||Object.keys(input.parameters).some(k=>k!==e.array)||!Array.isArray(input.parameters[e.array])||!(input.parameters[e.array] as unknown[]).length)throw invalidAssistantArgument('skill-script-invalid','append/replace只能提交声明数组中的完整条目，不能改固定参数或提交成果');
   const part=input.parameters[e.array] as unknown[],encoded=JSON.stringify(part);if(encoded.length>8192)throw invalidAssistantArgument('skill-script-invalid','单片段超过8192字符，请拆为更小的完整条目');
   const old=e.parts.get(b.partId!);if(old&&JSON.stringify(old)===encoded)return {receipt:receipt(b.id!,e,true)};if(b.action==='append'&&old)throw invalidAssistantArgument('skill-script-invalid','同一partId内容冲突；明确修正须用replace');
   if(b.action==='replace'&&!old)throw invalidAssistantArgument('skill-script-invalid','replace的partId不存在');const next=new Map(e.parts);next.set(b.partId!,structuredClone(part));
   if(next.size>MAX_SKILL_BATCH_PARTS||[...next.values()].reduce((n,a)=>n+a.length,0)>e.maxItems||JSON.stringify({...e.input.parameters,[e.array]:[...next.values()].flat()}).length>48000)throw invalidAssistantArgument('skill-script-invalid','合并参数超过技能声明条数或48000字符预算');
   e.parts=next;e.revision++;return {receipt:receipt(b.id!,e)};
  }
  if(input.parameters!==undefined||!e.parts.size)throw invalidAssistantArgument('skill-script-invalid','finish须使用已暂存参数，不能重传或省略全部片段');e.busy=true;
  return {input:{...e.input,parameters:{...e.input.parameters,[e.array]:[...e.parts.values()].flat()},...input.outputPath!==undefined?{outputPath:input.outputPath}:{},...input.outputFormat!==undefined?{outputFormat:input.outputFormat}:{}},settle:accepted=>{if(accepted){if(e.recoverable)this.pending.push(checkpoint(e));this.entries.delete(b.id!);}else e.busy=false;}};
 }
}

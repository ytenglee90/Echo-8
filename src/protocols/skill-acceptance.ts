import { isRecord } from '../core/contracts.ts';
import { AssistantFault } from './assistant-fault.ts';

export const MATERIAL_PURPOSES=['current','previous','reference','comparison'] as const;
export type MaterialPurpose=typeof MATERIAL_PURPOSES[number];
export const MATERIAL_LABELS:Record<MaterialPurpose,string>={current:'当前稿',previous:'旧稿',reference:'参考资料',comparison:'对照依据'};
/** Skills describe purposes; native connections, never source titles or model guesses, select objects. */
export interface SkillAcceptanceContract {
  version:1;
  materials:Array<{purpose:MaterialPurpose;binding:'current'|'upstream'|'connected'|'previous';minSources:number;when?:'rerun'}>;
  checks:Array<{id:string;requirement:string}>;
}
export interface AcceptanceCheck {
  id:string;status:'pass'|'fail'|'undetermined';finding:string;change:string;
  evidence:Array<{sourceId:string;revision:number;quote:string}>;
}
export interface AcceptanceReport {version:1;checks:AcceptanceCheck[]}
export interface AcceptanceSource {id:string;revision:number;text:string}
const text=(v:unknown,max:number,min=1):v is string=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
export function isSkillAcceptanceContract(v:unknown):v is SkillAcceptanceContract {
  return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','materials','checks'].includes(k))&&
    Array.isArray(v.materials)&&v.materials.length<=4&&new Set(v.materials.map(m=>isRecord(m)&&m.purpose)).size===v.materials.length&&v.materials.every(m=>isRecord(m)&&Object.keys(m).every(k=>['purpose','binding','minSources','when'].includes(k))&&MATERIAL_PURPOSES.includes(m.purpose as MaterialPurpose)&&['current','upstream','connected','previous'].includes(String(m.binding))&&Number.isSafeInteger(m.minSources)&&Number(m.minSources)>=0&&Number(m.minSources)<=32&&(m.when===undefined||m.when==='rerun'))&&
    Array.isArray(v.checks)&&v.checks.length<=32&&new Set(v.checks.map(c=>isRecord(c)&&c.id)).size===v.checks.length&&v.checks.every(c=>isRecord(c)&&Object.keys(c).every(k=>['id','requirement'].includes(k))&&text(c.id,100)&&text(c.requirement,1000));
}
export function isAcceptanceReport(v:unknown):v is AcceptanceReport {
  return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','checks'].includes(k))&&Array.isArray(v.checks)&&v.checks.length<=32&&new Set(v.checks.map(c=>isRecord(c)&&c.id)).size===v.checks.length&&v.checks.every(c=>isRecord(c)&&Object.keys(c).every(k=>['id','status','finding','change','evidence'].includes(k))&&text(c.id,100)&&['pass','fail','undetermined'].includes(String(c.status))&&text(c.finding,1500)&&text(c.change,1500,c.status==='pass'?0:1)&&Array.isArray(c.evidence)&&c.evidence.length<=8&&c.evidence.every(e=>isRecord(e)&&Object.keys(e).every(k=>['sourceId','revision','quote'].includes(k))&&text(e.sourceId,240)&&Number.isSafeInteger(e.revision)&&Number(e.revision)>=0&&text(e.quote,240)));
}
/** Verifies evidence provenance and completeness, not semantic truth. Business judgements remain in skills. */
export function assertAcceptanceReport(body:string,contract:SkillAcceptanceContract,sources:AcceptanceSource[],verdict?:{passed:boolean;resolution?:{status:string}}):AcceptanceReport|undefined {
  if(!contract.checks.length)return;
  const fail=(message:string):never=>{throw new AssistantFault('acceptance-evidence-invalid',message,'invalid-arguments','correct-arguments');};
  let value:unknown;try{value=JSON.parse(body);}catch{return fail('技能要求证据验收 JSON 报告，未接受无逐项依据的结论');}
  if(!isAcceptanceReport(value))return fail('证据验收报告只允许 version=1 和 checks，不加summary等其他字段。每项只含 id、status、finding、change、evidence；status为pass/fail/undetermined，change必须为字符串（pass可空）；每条evidence只含sourceId、revision、quote，quote为1至240字符的逐字短引');
  if(value.checks.length!==contract.checks.length||contract.checks.some(c=>!value.checks.some(r=>r.id===c.id)))return fail('证据验收未覆盖本技能的全部检查项，或包含未知检查项');
  for(const check of value.checks){
    if(check.status!=='undetermined'&&!check.evidence.length)return fail('通过或退回必须引用实际来源；资料不足应返回 undetermined');
    for(const citation of check.evidence)if(!sources.some(s=>s.id===citation.sourceId&&s.revision===citation.revision&&s.text.includes(citation.quote)))return fail('验收引用不属于本次采用的来源、修订或已读范围：'+check.id+'；sourceId='+citation.sourceId+'，revision='+citation.revision+'，quote='+JSON.stringify(citation.quote)+'。只修复本项引用：使用对应当前稿中连续的短句，不拼接跨段或把换行写成字面反斜杠n；保留实际结论');
  }
  const passed=value.checks.every(c=>c.status==='pass'),unknown=value.checks.some(c=>c.status==='undetermined');
  if(verdict&&(verdict.passed!==passed||unknown!==(verdict.resolution?.status==='undetermined')))return fail('循环结论与逐项证据不一致；无法判断时须明确 resolution.status=undetermined');
  return value;
}

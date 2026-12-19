import { isRecord } from '../core/contracts.ts';
import { invalidAssistantArgument } from '../protocols/assistant-fault.ts';
import type { SkillRecord,SkillRecordSchema,SkillRecordState,SkillScriptManifest,SkillScriptProgram } from '../protocols/skill-scripts.ts';
import { editSkillText } from './skill-text-edit.ts';
import { measureText } from './text-measurements.ts';

const safe=(key:string)=>/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u.test(key)&&!['__proto__','constructor','prototype'].includes(key);
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
export function parseScriptManifest(text:string):SkillScriptManifest{
  if(text.length>12000)throw invalidAssistantArgument('skill-script-invalid','技能脚本目录超过12000字符');const v:unknown=JSON.parse(text);
  if(!isRecord(v)||v.version!==1||!keys(v,['version','scripts'])||!Array.isArray(v.scripts)||v.scripts.length>8||v.scripts.some(s=>!isRecord(s)||!keys(s,['id','path','description'])||typeof s.id!=='string'||!safe(s.id)||typeof s.path!=='string'||!/^scripts\/[a-z0-9-]+\.json$/u.test(s.path)||typeof s.description!=='string'||s.description.length>300))throw invalidAssistantArgument('skill-script-invalid','技能脚本目录版本或内容无效');
  if(new Set(v.scripts.map(s=>s.id)).size!==v.scripts.length)throw invalidAssistantArgument('skill-script-invalid','技能脚本标识重复');return v as unknown as SkillScriptManifest;
}
function validateSchema(v:unknown):v is SkillRecordSchema{
  return isRecord(v)&&keys(v,['id','kinds'])&&typeof v.id==='string'&&safe(v.id)&&isRecord(v.kinds)&&Object.keys(v.kinds).length>0&&Object.keys(v.kinds).length<=12&&Object.entries(v.kinds).every(([kind,fields])=>safe(kind)&&isRecord(fields)&&Object.keys(fields).length<=24&&Object.entries(fields).every(([name,f])=>safe(name)&&isRecord(f)&&keys(f,['type','required','enum'])&&['string','number','boolean','strings'].includes(String(f.type))&&(f.required===undefined||typeof f.required==='boolean')&&(f.enum===undefined||Array.isArray(f.enum)&&f.enum.length<=32&&f.enum.every(e=>typeof e==='string'&&e.length<=100))));
}
export function parseScriptProgram(text:string):SkillScriptProgram{
  if(text.length>16000)throw invalidAssistantArgument('skill-script-invalid','技能脚本超过16000字符');const v:unknown=JSON.parse(text);
  if(!isRecord(v)||![1,2,3,4,5].includes(Number(v.version))||!Number.isInteger(v.version)||!keys(v,Number(v.version)>=3?['version','operation','rules','schema','textProjection','parameterBatch']:v.version===2?['version','operation','rules','schema','textProjection']:['version','operation','rules','schema'])||!['audit-text','compare-text','validate-records','reduce-records','query-records','tally-records',...v.version===5?['edit-text']:[]].includes(String(v.operation)))throw invalidAssistantArgument('skill-script-invalid','技能脚本版本或操作不受支持');
  if(v.parameterBatch!==undefined&&(!isRecord(v.parameterBatch)||!keys(v.parameterBatch,Number(v.version)>=4?['array','maxItems','recovery']:['array','maxItems'])||typeof v.parameterBatch.array!=='string'||!safe(v.parameterBatch.array)||!Number.isSafeInteger(v.parameterBatch.maxItems)||Number(v.parameterBatch.maxItems)<1||Number(v.parameterBatch.maxItems)>128||v.parameterBatch.recovery!==undefined&&(!isRecord(v.parameterBatch.recovery)||!keys(v.parameterBatch.recovery,['version','mode'])||v.parameterBatch.recovery.version!==1||v.parameterBatch.recovery.mode!=='source-bound')))throw invalidAssistantArgument('skill-script-invalid','技能脚本的分批参数声明无效');
  if(v.textProjection!==undefined&&(!isRecord(v.textProjection)||typeof v.textProjection.requireNoErrors!=='boolean'||!(v.version===5&&v.operation==='edit-text'?keys(v.textProjection,['result','requireNoErrors'])&&v.textProjection.result==='text':keys(v.textProjection,['input','requireNoErrors'])&&Number.isInteger(v.textProjection.input)&&(v.operation==='audit-text'&&v.textProjection.input===0||v.operation==='compare-text'&&v.textProjection.input===1))))throw invalidAssistantArgument('skill-script-invalid','文字投影须指定检查输入；v5文字修订须投影result:text');
  if(v.operation==='edit-text'&&v.parameterBatch!==undefined&&(v.parameterBatch as Record<string,unknown>).array!=='edits')throw invalidAssistantArgument('skill-script-invalid','文字修订分批数组须为edits');
  if(v.schema!==undefined&&!validateSchema(v.schema))throw invalidAssistantArgument('skill-script-invalid','技能记录模式无效');
  if(['validate-records','reduce-records','query-records','tally-records'].includes(String(v.operation))&&!v.schema)throw invalidAssistantArgument('skill-script-invalid','此脚本缺少记录模式');
  if(v.rules!==undefined&&(!Array.isArray(v.rules)||v.rules.length>32||v.rules.some(r=>!isRecord(r)||!keys(r,['id','kind','severity','terms','metric','minimum','maximum'])||typeof r.id!=='string'||!safe(r.id)||!['contains-any','requires-any','length','repeat-paragraph'].includes(String(r.kind))||!['warning','error'].includes(String(r.severity))||r.terms!==undefined&&(!Array.isArray(r.terms)||r.terms.length>32||r.terms.some(t=>typeof t!=='string'||!t||t.length>120))||['contains-any','requires-any'].includes(String(r.kind))&&(!Array.isArray(r.terms)||!r.terms.length)||r.kind==='length'&&!['utf16Units','unicodeCodePoints','nonWhitespaceCodePoints','hanCodePoints'].includes(String(r.metric))||['minimum','maximum'].some(k=>r[k]!==undefined&&(!Number.isSafeInteger(r[k])||Number(r[k])<0||Number(r[k])>48000)))))throw invalidAssistantArgument('skill-script-invalid','技能检查规则无效');
  if(Array.isArray(v.rules)&&(new Set(v.rules.map(r=>r.id)).size!==v.rules.length||v.rules.some(r=>r.minimum!==undefined&&r.maximum!==undefined&&r.minimum>r.maximum)))throw invalidAssistantArgument('skill-script-invalid','技能检查规则重复或长度上下限冲突');
  if(isRecord(v.schema)&&isRecord(v.schema.kinds)&&Object.values(v.schema.kinds).some(fields=>isRecord(fields)&&Object.values(fields).some(f=>isRecord(f)&&f.enum!==undefined&&f.type!=='string')))throw invalidAssistantArgument('skill-script-invalid','枚举只适用于字符串字段');
  return v as unknown as SkillScriptProgram;
}
function records(text:string,schema:SkillRecordSchema):SkillRecordState{
  const v:unknown=text.trim()?JSON.parse(text):{version:1,schemaId:schema.id,revision:0,records:[]};
  if(!isRecord(v)||!keys(v,['version','schemaId','revision','records','operations'])||v.version!==1||v.schemaId!==schema.id||!Number.isSafeInteger(v.revision)||Number(v.revision)<0||!Array.isArray(v.records)||v.records.length>256)throw invalidAssistantArgument('skill-script-invalid','记录状态版本、模式或容量无效；原文未修改');
  if(v.operations!==undefined&&(!Array.isArray(v.operations)||v.operations.length>32||v.operations.some(o=>!isRecord(o)||!keys(o,['id','sha256'])||typeof o.id!=='string'||!safe(o.id)||typeof o.sha256!=='string'||!/^[a-f0-9]{64}$/u.test(o.sha256))||new Set(v.operations.map(o=>o.id)).size!==v.operations.length))throw invalidAssistantArgument('skill-script-invalid','状态幂等记录无效');
  const ids=new Set<string>();
  for(const record of v.records){
    if(!isRecord(record)||!keys(record,['id','kind','revision','fields','retired'])||typeof record.id!=='string'||!safe(record.id)||ids.has(record.id)||typeof record.kind!=='string'||!Object.hasOwn(schema.kinds,record.kind)||!Number.isSafeInteger(record.revision)||Number(record.revision)<1||!isRecord(record.fields)||record.retired!==undefined&&typeof record.retired!=='boolean')throw invalidAssistantArgument('skill-script-invalid','记录身份、种类、修订或字段无效');
    ids.add(record.id);const fields=schema.kinds[record.kind]!;
    if(Object.keys(record.fields).some(k=>!Object.hasOwn(fields,k)))throw invalidAssistantArgument('skill-script-invalid','记录包含模式未声明字段：'+record.id+'.'+Object.keys(record.fields).filter(k=>!Object.hasOwn(fields,k)).join(','));
    for(const [name,rule]of Object.entries(fields)){const value=record.fields[name];if(value===undefined){if(rule.required)throw invalidAssistantArgument('skill-script-invalid','记录缺少字段：'+record.id+'.'+name);continue;}
      if(rule.type==='string'?typeof value!=='string'||value.length>2400:rule.type==='strings'?!Array.isArray(value)||value.length>32||value.some(x=>typeof x!=='string'||x.length>300):rule.type==='number'?typeof value!=='number'||!Number.isFinite(value):typeof value!=='boolean')throw invalidAssistantArgument('skill-script-invalid','记录字段类型无效：'+record.id+'.'+name);
      if(rule.enum&&(typeof value!=='string'||!rule.enum.includes(value)))throw invalidAssistantArgument('skill-script-invalid','记录字段枚举无效：'+record.id+'.'+name+'；允许值='+JSON.stringify(rule.enum));
    }
  }
  return v as unknown as SkillRecordState;
}
const fingerprint=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
/** Returns data/proposals only. All business vocabulary and structural rules arrive from the skill. */
export async function executeScriptProgram(program:SkillScriptProgram,texts:string[],parameters:Record<string,unknown>,signal:AbortSignal):Promise<unknown>{
  signal.throwIfAborted();if(texts.length>8||texts.reduce((n,t)=>n+t.length,0)>48000)throw invalidAssistantArgument('skill-script-invalid','脚本输入超过范围预算');
  if(program.operation!=='compare-text'&&texts.length!==1)throw invalidAssistantArgument('skill-script-invalid','此脚本只处理一份明确文字或状态');
  const text=texts[0]??'';
  if(program.operation==='edit-text'){
    const edited=editSkillText(text,parameters,signal);
    const audit=await executeScriptProgram({version:2,operation:'audit-text',rules:program.rules},[edited.text],{...parameters.minimum!==undefined?{minimum:parameters.minimum}:{},...parameters.maximum!==undefined?{maximum:parameters.maximum}:{}},signal);
    return {...audit as Record<string,unknown>,...edited};
  }
  if(program.operation==='audit-text'){
    if(!keys(parameters,['minimum','maximum']))throw invalidAssistantArgument('skill-script-invalid','文字检查参数无效');
    const metrics=measureText(text),findings:Array<{rule:string;severity:string;start:number;length:number;quote:string;reason:string}>=[],lengths:Array<{metric:string;actual:number;minimum?:number;maximum?:number;adjustment:number}>=[];let total=0,errorCount=0;
    const add=(rule:NonNullable<SkillScriptProgram['rules']>[number],start:number,length:number,reason:string)=>{total++;if(rule.severity==='error')errorCount++;if(findings.length<32)findings.push({rule:rule.id,severity:rule.severity,start,length,quote:text.slice(start,start+Math.min(length,120)),reason});};
    for(const rule of program.rules??[]){signal.throwIfAborted();
      if(rule.kind==='contains-any')for(const term of rule.terms??[]){let at=text.indexOf(term);while(at>=0){add(rule,at,term.length,'命中技能声明的文字信号，需结合语境判断');at=text.indexOf(term,at+term.length);}}
      if(rule.kind==='requires-any'&&!rule.terms?.some(term=>text.includes(term)))add(rule,0,0,'未找到技能要求的任一文字标记');
      if(rule.kind==='length'){const min=parameters.minimum??rule.minimum,max=parameters.maximum??rule.maximum;if([min,max].some(v=>v!==undefined&&(!Number.isSafeInteger(v)||Number(v)<0||Number(v)>48000))||min!==undefined&&max!==undefined&&Number(min)>Number(max))throw invalidAssistantArgument('skill-script-invalid','长度参数无效');const value=metrics[rule.metric!],adjustment=min!==undefined&&value<Number(min)?Number(min)-value:max!==undefined&&value>Number(max)?Number(max)-value:0;lengths.push({metric:rule.metric!,actual:value,...min!==undefined?{minimum:Number(min)}:{},...max!==undefined?{maximum:Number(max)}:{},adjustment});if(adjustment)add(rule,0,0,`${rule.metric}=${value}，范围${min??'不限'}—${max??'不限'}；需${adjustment>0?'增加':'减少'}${Math.abs(adjustment)}`);}
      if(rule.kind==='repeat-paragraph'){const seen=new Set<string>();for(const m of text.matchAll(/[^\r\n]+/gu)){const paragraph=m[0].trim();if(paragraph.length<20)continue;if(seen.has(paragraph))add(rule,m.index!,m[0].length,'相同段落再次出现');seen.add(paragraph);}}
    }
    return {measurements:metrics,lengths,findings,totalFindings:total,errorCount,truncated:total>findings.length,semanticReviewRequired:true};
  }
  if(program.operation==='compare-text'){
    if(!keys(parameters,['locked']))throw invalidAssistantArgument('skill-script-invalid','版本对照参数无效');
    if(texts.length!==2)throw invalidAssistantArgument('skill-script-invalid','版本对照需要两份文字，顺序为原稿、新稿');const locked=parameters.locked??[];
    if(!Array.isArray(locked)||locked.length>32||locked.some(t=>typeof t!=='string'||!t||t.length>1000))throw invalidAssistantArgument('skill-script-invalid','锁定原句列表无效');
    let prefix=0;while(prefix<text.length&&prefix<texts[1]!.length&&text[prefix]===texts[1]![prefix])prefix++;
    let suffix=0;while(suffix<text.length-prefix&&suffix<texts[1]!.length-prefix&&text[text.length-1-suffix]===texts[1]![texts[1]!.length-1-suffix])suffix++;
    let jsonDifference:unknown;try{const before:unknown=JSON.parse(text),after:unknown=JSON.parse(texts[1]!);if(isRecord(before)&&isRecord(after)){const all=[...new Set([...Object.keys(before),...Object.keys(after)])],added=all.filter(k=>!Object.hasOwn(before,k)),removed=all.filter(k=>!Object.hasOwn(after,k)),canonical=(v:unknown,depth=0):unknown=>{if(depth>32)throw new Error('deep-json');return Array.isArray(v)?v.map(x=>canonical(x,depth+1)):isRecord(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k],depth+1)])):v;},changed=all.filter(k=>Object.hasOwn(before,k)&&Object.hasOwn(after,k)&&JSON.stringify(canonical(before[k]))!==JSON.stringify(canonical(after[k])));jsonDifference={version:1,added:added.slice(0,64),removed:removed.slice(0,64),changed:changed.slice(0,64),totals:{added:added.length,removed:removed.length,changed:changed.length},truncated:Math.max(added.length,removed.length,changed.length)>64,...['version','revision'].every(k=>Number.isSafeInteger(before[k])&&Number.isSafeInteger(after[k]))?{versions:{before:{version:before.version,revision:before.revision},after:{version:after.version,revision:after.revision}}}:{}};}}catch{/* Non-JSON and excessive nesting still have an exact text comparison. */}
    return {identical:text===texts[1],before:measureText(text),after:measureText(texts[1]!),firstDifference:prefix,change:{version:1,before:{start:prefix,length:text.length-prefix-suffix},after:{start:prefix,length:texts[1]!.length-prefix-suffix}},...jsonDifference?{jsonDifference}:{},locked:locked.map(t=>({text:t,wasPresent:text.includes(t),preserved:texts[1]!.includes(t)})),errorCount:locked.filter(t=>!texts[1]!.includes(t)).length,semanticReviewRequired:true};
  }
  const state=records(text,program.schema!);
  if(program.operation==='validate-records'){if(Object.keys(parameters).length)throw invalidAssistantArgument('skill-script-invalid','记录校验不接受额外参数');return {structurallyValid:true,schemaId:state.schemaId,revision:state.revision,records:state.records.length,semanticReviewRequired:true};}
  if(program.operation==='reduce-records'){
    if(!keys(parameters,['expectedRevision','operationId','changes'])||!Number.isSafeInteger(parameters.expectedRevision)||Number(parameters.expectedRevision)<0||typeof parameters.operationId!=='string'||!safe(parameters.operationId)||!Array.isArray(parameters.changes)||parameters.changes.length<1||parameters.changes.length>32)throw invalidAssistantArgument('skill-script-invalid','状态变更参数无效');
    const sha256=await fingerprint(JSON.stringify({changes:parameters.changes}));signal.throwIfAborted();const prior=state.operations?.find(o=>o.id===parameters.operationId);
    if(prior){if(prior.sha256!==sha256)throw invalidAssistantArgument('skill-script-invalid','幂等标识已用于不同变更');return {unchanged:true,candidate:state,saved:false};}
    if(state.revision!==parameters.expectedRevision)throw invalidAssistantArgument('skill-script-invalid','状态修订冲突，原记录未改变');
    const next=structuredClone(state),changed=new Set<string>();
    for(const change of parameters.changes){if(!isRecord(change)||!keys(change,['id','kind','fields','expectedRevision','retire'])||typeof change.id!=='string'||!safe(change.id))throw invalidAssistantArgument('skill-script-invalid','状态变更条目参数无效：须有合法id，且只能包含id/kind/fields/expectedRevision/retire');
      if(!Number.isSafeInteger(change.expectedRevision)||Number(change.expectedRevision)<0)throw invalidAssistantArgument('skill-script-invalid','记录变更参数无效：'+change.id+'.expectedRevision须为非负整数；新增记录填0，已有记录沿用本次基线记录revision。修正原片段后再finish');
      if(change.retire!==undefined&&typeof change.retire!=='boolean')throw invalidAssistantArgument('skill-script-invalid','记录变更参数无效：'+change.id+'.retire须为布尔值');
      const index=next.records.findIndex(r=>r.id===change.id),old=next.records[index];if((old?.revision??0)!==change.expectedRevision)throw invalidAssistantArgument('skill-script-invalid','记录修订冲突：'+change.id+'；参数expectedRevision='+change.expectedRevision+'，当前基线记录revision='+(old?.revision??0)+(old?'':'（新增记录）')+'。未计算候选；修正包含该记录的参数片段后再finish，保留原outputPath');
      if(changed.has(change.id))throw invalidAssistantArgument('skill-script-invalid','同批变更不能重复同一记录');changed.add(change.id);
      if(old&&change.kind!==undefined&&change.kind!==old.kind)throw invalidAssistantArgument('skill-script-invalid','记录种类不可隐式变更，请保留原记录并显式迁移');
      if(change.retire===true){if(change.fields!==undefined||change.kind!==undefined)throw invalidAssistantArgument('skill-script-invalid','停用条目不能同时提交种类或字段变更');if(!old)throw invalidAssistantArgument('skill-script-invalid','不能停用不存在的记录');next.records[index]={...old,revision:old.revision+1,retired:true};}
      else{if(typeof change.kind!=='string'||!isRecord(change.fields))throw invalidAssistantArgument('skill-script-invalid','新增或修改记录须提供完整种类与字段');const record:SkillRecord={id:change.id,kind:change.kind,revision:(old?.revision??0)+1,fields:structuredClone(change.fields)};if(index<0)next.records.push(record);else next.records[index]=record;}
    }
    next.revision++;next.operations=[...next.operations??[],{id:parameters.operationId,sha256}].slice(-32);records(JSON.stringify(next),program.schema!);
    return {candidate:next,saved:false,semanticReviewRequired:true};
  }
  const offset=parameters.offset??0,limit=parameters.limit??20;
  if(!keys(parameters,['kind','ids','query','offset','limit','field'])||!Number.isSafeInteger(offset)||Number(offset)<0||!Number.isSafeInteger(limit)||Number(limit)<1||Number(limit)>20||parameters.kind!==undefined&&typeof parameters.kind!=='string'||parameters.query!==undefined&&(typeof parameters.query!=='string'||parameters.query.length>200)||parameters.ids!==undefined&&(!Array.isArray(parameters.ids)||parameters.ids.length>32||parameters.ids.some(id=>typeof id!=='string')))throw invalidAssistantArgument('skill-script-invalid','查询参数无效');
  const selected=state.records.filter(r=>!r.retired&&(parameters.kind===undefined||r.kind===parameters.kind)&&(parameters.ids===undefined||(parameters.ids as string[]).includes(r.id))&&(parameters.query===undefined||JSON.stringify(r.fields).includes(parameters.query as string)));
  if(program.operation==='tally-records'){if(typeof parameters.field!=='string'||!safe(parameters.field))throw invalidAssistantArgument('skill-script-invalid','统计须指定字段');const counts:Record<string,number>=Object.create(null);let missing=0;for(const row of selected){const value=row.fields[parameters.field];if(typeof value!=='string'){missing++;continue;}counts[value]=(counts[value]??0)+1;}return {total:selected.length,missing,counts};}
  return {revision:state.revision,total:selected.length,records:selected.slice(Number(offset),Number(offset)+Number(limit)),...Number(offset)+Number(limit)<selected.length?{nextOffset:Number(offset)+Number(limit)}:{},semanticReviewRequired:true};
}

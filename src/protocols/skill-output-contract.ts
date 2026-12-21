import { isRecord } from '../core/contracts.ts';
import { invalidAssistantArgument } from './assistant-fault.ts';
import { isSkillAcceptanceContract,type SkillAcceptanceContract } from './skill-acceptance.ts';
import { measureText,TEXT_METRICS,type TextMetric } from './text-measurements.ts';

/** Bounded, deliberately small structural schema. No executable predicates or references. */
export interface OutputSchema {
  type:'object'|'array'|'string'|'number'|'integer'|'boolean'|'null';
  properties?:Record<string,OutputSchema>;required?:string[];additionalProperties?:boolean;
  items?:OutputSchema;minItems?:number;maxItems?:number;minLength?:number;maxLength?:number;
  minimum?:number;maximum?:number;enum?:Array<string|number|boolean|null>;
}
export interface SkillTextRule {metric:TextMetric;minimum?:number;maximum?:number}
export interface SkillOutputContract {version:1|2|3;kind:'text'|'json';schema?:OutputSchema;acceptance?:SkillAcceptanceContract;textRules?:SkillTextRule[]}
export const MAX_OUTPUT_ITEMS=2000;
export function isSkillOutputContract(value:unknown):value is SkillOutputContract{
  let nodes=0;
  const schema=(s:unknown,depth=0):s is OutputSchema=>{
    if(++nodes>256||depth>8||!isRecord(s)||!['object','array','string','number','integer','boolean','null'].includes(String(s.type)))return false;
    if(Object.keys(s).some(key=>!['type','properties','required','additionalProperties','items','minItems','maxItems','minLength','maxLength','minimum','maximum','enum'].includes(key)))return false;
    if(s.properties!==undefined&&(s.type!=='object'||!isRecord(s.properties)||Object.keys(s.properties).length>64||!Object.values(s.properties).every(v=>schema(v,depth+1))))return false;
    if(s.required!==undefined&&(s.type!=='object'||!Array.isArray(s.required)||s.required.length>64||new Set(s.required).size!==s.required.length||!s.required.every(k=>typeof k==='string'&&!!s.properties&&Object.hasOwn(s.properties,k))))return false;
    if(s.additionalProperties!==undefined&&(s.type!=='object'||typeof s.additionalProperties!=='boolean'))return false;
    if(s.items!==undefined&&(s.type!=='array'||!schema(s.items,depth+1)))return false;
    for(const key of ['minItems','maxItems','minLength','maxLength'])if(s[key]!==undefined&&(!Number.isSafeInteger(s[key])||Number(s[key])<0||Number(s[key])>(key.endsWith('Items')?MAX_OUTPUT_ITEMS:100000)))return false;
    if((s.minItems!==undefined||s.maxItems!==undefined)&&s.type!=='array'||(s.minLength!==undefined||s.maxLength!==undefined)&&s.type!=='string')return false;
    for(const key of ['minimum','maximum'])if(s[key]!==undefined&&(!['number','integer'].includes(String(s.type))||typeof s[key]!=='number'||!Number.isFinite(s[key])))return false;
    for(const [min,max]of [['minItems','maxItems'],['minLength','maxLength'],['minimum','maximum']])if(s[min!]!==undefined&&s[max!]!==undefined&&Number(s[min!])>Number(s[max!]))return false;
    return s.enum===undefined||Array.isArray(s.enum)&&s.enum.length>0&&s.enum.length<=100&&s.enum.every(v=>v===null||['string','boolean','number'].includes(typeof v)&&(!(typeof v==='number')||Number.isFinite(v)));
  };
  return isRecord(value)&&[1,2,3].includes(Number(value.version))&&Number.isInteger(value.version)&&['text','json'].includes(String(value.kind))&&Object.keys(value).every(k=>['version','kind','schema',...Number(value.version)>=2?['acceptance']:[],...value.version===3?['textRules']:[]].includes(k))&&(value.schema===undefined||value.kind==='json'&&schema(value.schema))&&(value.version===2?isSkillAcceptanceContract(value.acceptance):value.acceptance===undefined||isSkillAcceptanceContract(value.acceptance))&&(value.textRules===undefined||value.version===3&&value.kind==='text'&&Array.isArray(value.textRules)&&value.textRules.length>0&&value.textRules.length<=4&&new Set(value.textRules.map(r=>isRecord(r)?r.metric:undefined)).size===value.textRules.length&&value.textRules.every(r=>isRecord(r)&&Object.keys(r).every(k=>['metric','minimum','maximum'].includes(k))&&TEXT_METRICS.includes(r.metric as TextMetric)&&(r.minimum!==undefined||r.maximum!==undefined)&&['minimum','maximum'].every(k=>r[k]===undefined||Number.isSafeInteger(r[k])&&Number(r[k])>=0&&Number(r[k])<=100000)&&(r.minimum===undefined||r.maximum===undefined||Number(r.minimum)<=Number(r.maximum))));
}

export function assertOutputContract(text:string,contract:SkillOutputContract):void{
  if(!isSkillOutputContract(contract))throw new Error('成果结构契约版本或定义不受支持');
  if(contract.kind==='text'){
    const measurements=measureText(text);
    for(const rule of contract.textRules??[]){const actual=measurements[rule.metric];if(rule.minimum!==undefined&&actual<rule.minimum||rule.maximum!==undefined&&actual>rule.maximum){const delta=actual<(rule.minimum??0)?rule.minimum!-actual:rule.maximum!-actual;throw invalidAssistantArgument('skill-text-length',`成果字数不符合技能要求：${rule.metric} 实测 ${actual}，允许 ${rule.minimum??0}–${rule.maximum??100000}，需${delta>0?'增加':'减少'} ${Math.abs(delta)}；候选未发布，请实际修订后重新检查`);}}
    return;
  }
  let value:unknown;try{value=JSON.parse(text);}catch{throw new Error('技能要求有效 JSON 成果，候选未发布');}
  const check=(v:unknown,s:OutputSchema,path:string,depth=0):void=>{
    if(depth>8)throw new Error('成果结构超过深度上限');
    const type=v===null?'null':Array.isArray(v)?'array':typeof v;
    if(s.type==='integer'?!Number.isSafeInteger(v):type!==s.type)throw new Error(`成果结构不符合技能要求：${path} 应为 ${s.type}`);
    if(s.enum&&!s.enum.some(item=>Object.is(item,v)))throw new Error(`成果字段不在技能允许值中：${path}`);
    if(typeof v==='number'&&(!Number.isFinite(v)||s.minimum!==undefined&&v<s.minimum||s.maximum!==undefined&&v>s.maximum))throw new Error(`成果数值超出技能要求：${path}`);
    if(typeof v==='string'){const length=[...v].length;if(s.minLength!==undefined&&length<s.minLength||s.maxLength!==undefined&&length>s.maxLength)throw invalidAssistantArgument('skill-output-string-length',`成果字符串长度不符合技能要求：${path} 实际 ${length}，允许 ${s.minLength??0}–${s.maxLength??100000}，请按契约调整此字段`);}
    if(Array.isArray(v)){
      if(v.length>MAX_OUTPUT_ITEMS||s.minItems!==undefined&&v.length<s.minItems||s.maxItems!==undefined&&v.length>s.maxItems)throw invalidAssistantArgument('skill-output-array-length',`成果数组长度不符合技能要求：${path} 实际 ${v.length}，允许 ${s.minItems??0}–${s.maxItems??MAX_OUTPUT_ITEMS}；只调整此字段的条目数，保留其他正确字段`);
      if(s.items)for(let i=0;i<v.length;i++)check(v[i],s.items,`${path}[${i}]`,depth+1);
    }else if(isRecord(v)){
      for(const key of s.required??[])if(!Object.hasOwn(v,key))throw new Error(`成果缺少技能要求字段：${path}.${key}`);
      for(const [key,item]of Object.entries(v)){if(s.properties&&Object.hasOwn(s.properties,key))check(item,s.properties[key]!,`${path}.${key}`,depth+1);else if(s.additionalProperties===false)throw new Error(`成果包含未声明字段：${path}.${key}`);}
    }
  };
  if(contract.schema)check(value,contract.schema,'$',0);
}

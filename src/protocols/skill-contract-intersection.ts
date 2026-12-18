import { assertOutputContract,isSkillOutputContract,type OutputSchema,type SkillOutputContract } from './skill-output-contract.ts';

/** Structural intersection only. Optional impossible fields are excluded unless required. */
export function assertSkillContractsCompatible(entries:Array<{id:string;contract:SkillOutputContract}>):void{
  for(const entry of entries)if(!isSkillOutputContract(entry.contract))throw new Error(`技能 ${entry.id} 的成果契约不受支持`);
  if(new Set(entries.map(e=>e.contract.kind)).size>1)throw new Error('所选技能的成果格式冲突：'+entries.map(e=>e.id).join('、'));
  const textRules=entries.flatMap(e=>e.contract.textRules??[]);
  for(const metric of new Set(textRules.map(r=>r.metric))){const rules=textRules.filter(r=>r.metric===metric);if(Math.max(0,...rules.map(r=>r.minimum??0))>Math.min(100000,...rules.map(r=>r.maximum??100000)))throw new Error('所选技能的成果字数范围冲突：'+metric+'；请核对计数口径与上下限');}
  const schemas=entries.flatMap(e=>e.contract.schema?[e.contract.schema]:[]);
  let conflictPath='$';const fail=(path:string)=>{conflictPath=path;return false;};
  const compatible=(rules:OutputSchema[],path:string,depth=0):boolean=>{
    if(depth>8)return false;
    const types=new Set(rules.map(s=>s.type==='integer'?'number':s.type));if(types.size>1)return fail(path);
    const enumRules=rules.filter(s=>s.enum);
    if(enumRules.length)return enumRules[0]!.enum!.some(value=>rules.every(schema=>{try{assertOutputContract(JSON.stringify(value),{version:1,kind:'json',schema});return true;}catch{return false;}}))||fail(path);
    const low=(key:'minimum'|'minItems'|'minLength',fallback:number)=>Math.max(fallback,...rules.flatMap(s=>s[key]!==undefined?[s[key]!]:[]));
    const high=(key:'maximum'|'maxItems'|'maxLength',fallback:number)=>Math.min(fallback,...rules.flatMap(s=>s[key]!==undefined?[s[key]!]:[]));
    const type=rules[0]?.type;if(!type)return true;
    if(type==='number'||type==='integer'){const integer=rules.some(s=>s.type==='integer'),a=low('minimum',integer?Number.MIN_SAFE_INTEGER:-Infinity),b=high('maximum',integer?Number.MAX_SAFE_INTEGER:Infinity);return (integer?Math.ceil(a)<=Math.floor(b):a<=b)||fail(path);}
    if(type==='string')return low('minLength',0)<=high('maxLength',100000)||fail(path);
    if(type==='array'){const min=low('minItems',0),max=high('maxItems',2000);return min<=max&&(min===0||compatible(rules.flatMap(s=>s.items?[s.items]:[]),path+'[]',depth+1));}
    if(type==='object'){
      for(const field of new Set(rules.flatMap(s=>s.required??[]))){
        if(rules.some(s=>s.additionalProperties===false&&!Object.hasOwn(s.properties??{},field)))return fail(path+'.'+field);
        if(!compatible(rules.flatMap(s=>Object.hasOwn(s.properties??{},field)?[s.properties![field]!]:[]),path+'.'+field,depth+1))return false;
      }
    }
    return true;
  };
  if(!compatible(schemas,'$'))throw new Error('所选技能的成果结构冲突：'+entries.map(e=>e.id).join('、')+'，字段 '+conflictPath+'；请核对必需字段、类型、枚举及范围');
}

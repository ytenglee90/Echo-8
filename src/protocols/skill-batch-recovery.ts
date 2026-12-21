import { isRecord } from '../core/contracts.ts';
import type { SkillScriptArguments } from './skill-scripts.ts';
/** Completed inert data only. No source bodies, runtime tool IDs, messages or provider continuations. */
export interface SkillBatchCheckpoint {
 version:1;binding:string;input:Pick<SkillScriptArguments,'id'|'script'|'sourceIds'|'parameters'>;
 array:string;maxItems:number;revision:number;parts:Array<{id:string;items:unknown[]}>;
}
const safe=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/u.test(v)&&!['__proto__','constructor','prototype'].includes(v);
export function isSkillBatchCheckpoints(value:unknown):value is SkillBatchCheckpoint[]{
 if(!Array.isArray(value)||value.length>4||JSON.stringify(value).length>100000)return false;
 return value.every(c=>isRecord(c)&&c.version===1&&Object.keys(c).every(k=>['version','binding','input','array','maxItems','revision','parts'].includes(k))&&typeof c.binding==='string'&&/^[a-f0-9]{64}$/u.test(c.binding)&&safe(c.array)&&Number.isSafeInteger(c.maxItems)&&Number(c.maxItems)>0&&Number(c.maxItems)<=128&&Number.isSafeInteger(c.revision)&&Number(c.revision)>=0&&isRecord(c.input)&&Object.keys(c.input).every(k=>['id','script','sourceIds','parameters'].includes(k))&&(typeof c.input.id==='string'&&c.input.id.length>0&&c.input.id.length<=200)&&safe(c.input.script)&&Array.isArray(c.input.sourceIds)&&c.input.sourceIds.length>0&&c.input.sourceIds.length<=8&&c.input.sourceIds.every(s=>isRecord(s)&&typeof s.id==='string'&&s.id.length>0&&s.id.length<=200&&Number.isSafeInteger(s.revision)&&Number(s.revision)>0&&Object.keys(s).every(k=>['id','revision'].includes(k)))&&isRecord(c.input.parameters)&&Array.isArray(c.input.parameters[c.array])&&(c.input.parameters[c.array] as unknown[]).length===0&&Array.isArray(c.parts)&&c.parts.length>0&&c.parts.length<=32&&new Set(c.parts.map(p=>p?.id)).size===c.parts.length&&c.parts.every(p=>isRecord(p)&&safe(p.id)&&Object.keys(p).every(k=>['id','items'].includes(k))&&Array.isArray(p.items)&&p.items.length>0&&JSON.stringify(p.items).length<=8192)&&c.parts.reduce((n,p)=>n+p.items.length,0)<=Number(c.maxItems)&&JSON.stringify({...c.input.parameters,[c.array]:c.parts.flatMap(p=>p.items)}).length<=48000);
}

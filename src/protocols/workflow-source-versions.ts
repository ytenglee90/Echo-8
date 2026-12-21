import { isRecord } from '../core/contracts.ts';
import type { CollaborationTaskKey } from './ai-collaboration.ts';
import type { AcceptanceSource } from './skill-acceptance.ts';

export const SOURCE_VERSION_CHUNK=8192;
export const SOURCE_VERSION_LIMIT=48000;
export interface WorkflowSourceVersion {
 id:string;kind:'text'|'memory';revision:number;sourceLength:number;characters:number;
 ranges:Array<{start:number;length:number}>;
 chunks:Array<{digest:string;length:number}>;
}
export interface WorkflowSourceArchive {
 version:1;runId:string;cardId:string;attempt:string;createdAt:number;sources:WorkflowSourceVersion[];
}
export type WorkflowSourceArchiveInput=CollaborationTaskKey&{version:1;leaseId:string;evidence:AcceptanceSource[]};
const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=240;
export function isWorkflowSourceArchiveInput(v:unknown):v is WorkflowSourceArchiveInput{
 return isRecord(v)&&v.version===1&&['runId','cardId','attempt','leaseId'].every(k=>id(v[k]))&&Object.keys(v).every(k=>['version','runId','cardId','attempt','leaseId','evidence'].includes(k))&&Array.isArray(v.evidence)&&v.evidence.length<=2200&&v.evidence.every(e=>isRecord(e)&&id(e.id)&&count(e.revision)&&typeof e.text==='string'&&e.text.length<=SOURCE_VERSION_LIMIT&&Object.keys(e).every(k=>['id','revision','text'].includes(k)))&&v.evidence.reduce((sum,e)=>sum+e.text.length,0)<=SOURCE_VERSION_LIMIT;
}
export function isWorkflowSourceArchive(v:unknown):v is WorkflowSourceArchive{
 if(!isRecord(v)||v.version!==1||!['runId','cardId','attempt'].every(k=>id(v[k]))||!count(v.createdAt)||!Array.isArray(v.sources)||v.sources.length>2200)return false;
 let total=0;const seen=new Set<string>();
 for(const s of v.sources){
  if(!isRecord(s)||!id(s.id)||seen.has(s.kind+':'+s.id)||!['text','memory'].includes(String(s.kind))||!count(s.revision)||!count(s.sourceLength)||!count(s.characters)||Number(s.characters)>SOURCE_VERSION_LIMIT||!Array.isArray(s.ranges)||s.ranges.length>64||!Array.isArray(s.chunks)||s.chunks.length>6)return false;
  let end=0,ranges=0;
  for(const range of s.ranges){if(!isRecord(range)||!count(range.start)||!count(range.length)||Number(range.start)<end||Number(range.start)+Number(range.length)>Number(s.sourceLength))return false;end=Number(range.start)+Number(range.length);ranges+=Number(range.length);}
  if(ranges!==s.characters||s.chunks.some(c=>!isRecord(c)||typeof c.digest!=='string'||!/^[a-f0-9]{64}$/u.test(c.digest)||!count(c.length)||Number(c.length)<1||Number(c.length)>SOURCE_VERSION_CHUNK)||s.chunks.reduce((sum,c)=>sum+Number(c.length),0)!==s.characters)return false;
  seen.add(s.kind+':'+s.id);total+=Number(s.characters);
 }
 return total<=SOURCE_VERSION_LIMIT;
}
declare module './commands.ts'{interface ApplicationCommandMap {
 'ai.collaboration.sources.record@1':CommandContract<WorkflowSourceArchiveInput>;
}}

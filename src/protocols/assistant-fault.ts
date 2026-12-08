import {isRecord} from '../core/contracts.ts';
export type AssistantFailureCategory='invalid-arguments'|'stale-evidence'|'scope-denied'|'missing-target'|'unavailable'|'transient'|'budget'|'unknown';
export type AssistantRecovery='correct-arguments'|'reobserve'|'locate-or-clarify'|'retry-read'|'stop';
export interface AssistantFailure {version:1;code:string;category:AssistantFailureCategory;recovery:AssistantRecovery;writeConfirmed:false}
export function isAssistantFailure(v:unknown):v is AssistantFailure{return isRecord(v)&&v.version===1&&typeof v.code==='string'&&/^[a-z][a-z0-9-]{0,99}$/u.test(v.code)&&['invalid-arguments','stale-evidence','scope-denied','missing-target','unavailable','transient','budget','unknown'].includes(String(v.category))&&['correct-arguments','reobserve','locate-or-clarify','retry-read','stop'].includes(String(v.recovery))&&v.writeConfirmed===false&&Object.keys(v).every(k=>['version','code','category','recovery','writeConfirmed'].includes(k));}
/** Local typed failures; provider prose and imported JSON cannot authorize a recovery action. */
export class AssistantFault extends Error {
 readonly failure:AssistantFailure;
 constructor(code:string,message:string,category:AssistantFailureCategory,recovery:AssistantRecovery='stop'){
  super(message);this.name='AssistantFault';this.failure={version:1,code,category,recovery,writeConfirmed:false};
 }
}
export const invalidAssistantArgument=(code:string,message:string)=>new AssistantFault(code,message,'invalid-arguments','correct-arguments');

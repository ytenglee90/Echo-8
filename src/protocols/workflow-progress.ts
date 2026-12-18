import { isRecord } from '../core/contracts.ts';
export interface WorkflowProgressPolicy {version:1;maxUnchangedRounds:number;maxRepeatedFindings:number}
export interface WorkflowProgress {version:1;attempt:string;outputDigest:string;findingsDigest:string;unchangedRounds:number;repeatedFindings:number}
export function isWorkflowProgressPolicy(v:unknown):v is WorkflowProgressPolicy {return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','maxUnchangedRounds','maxRepeatedFindings'].includes(k))&&[v.maxUnchangedRounds,v.maxRepeatedFindings].every(n=>Number.isInteger(n)&&(n===0||Number(n)>=2&&Number(n)<=10));}
export function isWorkflowProgress(v:unknown):v is WorkflowProgress {return isRecord(v)&&v.version===1&&typeof v.attempt==='string'&&v.attempt.length>0&&v.attempt.length<=200&&[v.outputDigest,v.findingsDigest].every(d=>typeof d==='string'&&/^[a-f0-9]{64}$/u.test(d))&&[v.unchangedRounds,v.repeatedFindings].every(n=>Number.isSafeInteger(n)&&Number(n)>=1&&Number(n)<=10);}
export function advanceWorkflowProgress(previous:WorkflowProgress|undefined,attempt:string,outputDigest:string,findingsDigest:string):WorkflowProgress {
  if(previous?.attempt===attempt)return previous;
  return {version:1,attempt,outputDigest,findingsDigest,unchangedRounds:previous?.outputDigest===outputDigest?previous.unchangedRounds+1:1,repeatedFindings:previous?.findingsDigest===findingsDigest?previous.repeatedFindings+1:1};
}
export function workflowProgressStop(value:WorkflowProgress,policy:WorkflowProgressPolicy):string|undefined {
  return policy.maxUnchangedRounds>0&&value.unchangedRounds>=policy.maxUnchangedRounds?`连续 ${value.unchangedRounds} 轮成果未变化`:policy.maxRepeatedFindings>0&&value.repeatedFindings>=policy.maxRepeatedFindings?`连续 ${value.repeatedFindings} 轮出现相同未通过检查项`:undefined;
}

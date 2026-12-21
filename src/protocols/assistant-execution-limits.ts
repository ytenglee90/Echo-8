import { isRecord,MAX_TASK_TIMEOUT_MS } from '../core/contracts.ts';
export const MAX_SKILL_BATCH_PARTS=32;
export const MAX_ATTEMPT_TOOL_CALLS=256;
export interface AssistantAttemptLimits {version:1;maxToolCalls:number;timeoutMs:number}
export const DEFAULT_ASSISTANT_ATTEMPT_LIMITS:AssistantAttemptLimits={version:1,maxToolCalls:128,timeoutMs:900000};
export function isAssistantAttemptLimits(v:unknown):v is AssistantAttemptLimits{
 return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','maxToolCalls','timeoutMs'].includes(k))&&Number.isSafeInteger(v.maxToolCalls)&&Number(v.maxToolCalls)>=MAX_SKILL_BATCH_PARTS+4&&Number(v.maxToolCalls)<=MAX_ATTEMPT_TOOL_CALLS&&Number.isSafeInteger(v.timeoutMs)&&Number(v.timeoutMs)>=30000&&Number(v.timeoutMs)<=MAX_TASK_TIMEOUT_MS;
}
export function assistantAttemptLimits(policy:{attemptLimits?:AssistantAttemptLimits}):AssistantAttemptLimits{
 const limits=policy.attemptLimits??DEFAULT_ASSISTANT_ATTEMPT_LIMITS;if(!isAssistantAttemptLimits(limits))throw Error('单卡执行预算版本或配置无效，已保留原数据');return {...limits};
}

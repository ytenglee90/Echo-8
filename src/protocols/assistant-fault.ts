import { isRecord } from '../core/contracts.ts';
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

/** Host parser proof: the malformed model response was never admitted as a local tool call. */
export const isModelToolFormatFault=(error:unknown):error is AssistantFault=>error instanceof AssistantFault&&error.failure.code==='provider-tool-format-invalid';

/** Only explicit daily-limit evidence; a bare 429 may instead be a minute limit. */
export const isDailyProviderQuotaMessage=(detail:string):boolean=>/GenerateRequestsPerDay|(?:requests?|tokens?)\s+per\s+day\s+(?:limit|quota)\s+(?:was\s+)?(?:exceeded|exhausted)|(?:daily\s+(?:request\s+)?(?:quota|limit))[^.\n]{0,40}(?:exceeded|exhausted)|每日请求配额已(?:用尽|耗尽)/iu.test(detail.slice(0,65536));
/** Compatible projection of older typed 429 records; this never authorizes a retry. */
export const isDailyProviderQuota=(failure:AssistantFailure|undefined,detail=''):boolean=>failure?.code==='provider-quota-daily'||failure?.code==='provider-http-429'&&isDailyProviderQuotaMessage(detail);
export const DAILY_PROVIDER_QUOTA_HELP='模型平台每日请求额度已用尽，已有成果保留。等待平台额度恢复，或更换有可用额度的模型连接后，只重试失败助手。无需重建流程；增加本地 Token 预算不能恢复平台额度。';

import { isRecord } from '../../core/contracts.ts';
import type { AITokenUsage } from '../../protocols/ai.ts';
import { AssistantFault } from '../../protocols/assistant-fault.ts';

const FINISH_REASONS=['STOP','MAX_TOKENS','SAFETY','RECITATION','LANGUAGE','OTHER','BLOCKLIST','PROHIBITED_CONTENT','SPII','MALFORMED_FUNCTION_CALL','IMAGE_SAFETY','IMAGE_PROHIBITED_CONTENT','IMAGE_OTHER','NO_IMAGE','IMAGE_RECITATION','UNEXPECTED_TOOL_CALL','TOO_MANY_TOOL_CALLS','MISSING_THOUGHT_SIGNATURE','MALFORMED_RESPONSE','ESCALATION','PUP_LIMITED_DISABLED','CONTINUATION'] as const;
const BLOCK_REASONS=['SAFETY','OTHER','BLOCKLIST','PROHIBITED_CONTENT','IMAGE_SAFETY'] as const;
const FILTER_REASONS=new Set(['SAFETY','RECITATION','BLOCKLIST','PROHIBITED_CONTENT','SPII','IMAGE_SAFETY','IMAGE_PROHIBITED_CONTENT','IMAGE_RECITATION','ESCALATION','PUP_LIMITED_DISABLED']);
const failureUsages=new WeakMap<Error,AITokenUsage>();

/** Only enums, counts and provider usage survive a rejected response; never raw prose or arguments. */
export interface GeminiResponseState {
  candidates:number;
  textParts:number;
  thoughtParts:number;
  functionParts:number;
  otherParts:number;
  finish?:string;
  blocked?:string;
  usage?:AITokenUsage;
}
export function inspectGeminiResponse(payload:unknown,usage?:AITokenUsage):GeminiResponseState {
  const candidates=isRecord(payload)&&Array.isArray(payload.candidates)?payload.candidates:[];
  const candidate=candidates.find(isRecord);
  const parts=candidate&&isRecord(candidate.content)&&Array.isArray(candidate.content.parts)?candidate.content.parts.filter(isRecord):[];
  const finish=typeof candidate?.finishReason==='string'&&candidate.finishReason&&candidate.finishReason!=='FINISH_REASON_UNSPECIFIED'?(FINISH_REASONS.includes(candidate.finishReason as typeof FINISH_REASONS[number])?candidate.finishReason:'UNKNOWN'):undefined;
  const feedback=isRecord(payload)&&isRecord(payload.promptFeedback)?payload.promptFeedback:undefined;
  const blocked=typeof feedback?.blockReason==='string'&&feedback.blockReason&&feedback.blockReason!=='BLOCK_REASON_UNSPECIFIED'?(BLOCK_REASONS.includes(feedback.blockReason as typeof BLOCK_REASONS[number])?feedback.blockReason:'UNKNOWN'):undefined;
  return {candidates:Math.min(candidates.length,64),textParts:parts.filter(part=>part.thought!==true&&typeof part.text==='string'&&part.text.trim()).length,
    thoughtParts:parts.filter(part=>part.thought===true).length,functionParts:parts.filter(part=>Object.hasOwn(part,'functionCall')).length,
    otherParts:parts.filter(part=>['inlineData','fileData','executableCode','codeExecutionResult','functionResponse'].some(key=>Object.hasOwn(part,key))).length,
    finish,blocked,usage};
}
export function mergeGeminiResponse(previous:GeminiResponseState|undefined,next:GeminiResponseState):GeminiResponseState {
  if(!previous)return next;
  return {candidates:Math.max(previous.candidates,next.candidates),textParts:Math.min(100000,previous.textParts+next.textParts),thoughtParts:Math.min(100000,previous.thoughtParts+next.thoughtParts),
    functionParts:Math.min(100000,previous.functionParts+next.functionParts),otherParts:Math.min(100000,previous.otherParts+next.otherParts),
    finish:next.finish??previous.finish,blocked:next.blocked??previous.blocked,
    usage:next.usage?{...previous.usage,...Object.fromEntries(Object.entries(next.usage).filter(([,value])=>value!==undefined))}:previous.usage};
}
export function geminiFailureUsage(error:unknown):AITokenUsage|undefined {return error instanceof Error?failureUsages.get(error):undefined;}

export function throwGeminiResponseFault(state:GeminiResponseState,reasoningOnly=false):never {
  const detail=`（停止原因 ${state.finish??'未提供'}，拦截 ${state.blocked??'无'}，候选 ${state.candidates}，文本片段 ${state.textParts}，思考片段 ${state.thoughtParts}，函数片段 ${state.functionParts}，输入 Token ${state.usage?.inputTokens??'未知'}，输出 ${state.usage?.outputTokens??'未知'}，思考 ${state.usage?.reasoningTokens??'未知'}）`;
  let error:AssistantFault;
  if(state.blocked||state.finish&&FILTER_REASONS.has(state.finish))error=new AssistantFault('provider-content-blocked','Gemini 拦截了本次响应，未发布成果；请检查原始要求与连接的内容限制。'+detail,'scope-denied');
  else if(state.finish==='MAX_TOKENS')error=new AssistantFault('provider-output-exhausted','Gemini 达到输出上限但没有返回可用正文，未发布成果；请拆分任务或核对输出预算后再试。'+detail,'budget');
  else if(state.finish==='MALFORMED_FUNCTION_CALL'||state.finish==='UNEXPECTED_TOOL_CALL'||state.functionParts)error=new AssistantFault('provider-tool-format-invalid','模型工具调用格式无效：Gemini 返回了'+(state.functionParts?'原生函数片段，当前本地工具使用 JSON 信封':'无效函数终止')+'；本轮未执行工具。'+detail,'invalid-arguments','correct-arguments');
  else if(state.otherParts)error=new AssistantFault('provider-nontext-response','Gemini 只返回了非文字内容，当前任务需要文字或 JSON 工具结果；未发布成果。'+detail,'unavailable');
  else if(reasoningOnly||state.thoughtParts||state.usage?.reasoningTokens)error=new AssistantFault('provider-reasoning-only','Gemini 只返回了思考过程，没有返回可用正文，未发布成果。'+detail,'unavailable');
  else error=new AssistantFault('provider-empty-response','Gemini 返回了空内容，未返回可用正文，未自动重复付费请求，未发布成果。'+detail,'unavailable');
  if(state.usage)failureUsages.set(error,state.usage);
  throw error;
}

export function assertGeminiResponse(state:GeminiResponseState):void {
  if(state.blocked||state.finish&&FILTER_REASONS.has(state.finish)||state.functionParts||state.finish==='MALFORMED_FUNCTION_CALL'||state.finish==='UNEXPECTED_TOOL_CALL')throwGeminiResponseFault(state);
}

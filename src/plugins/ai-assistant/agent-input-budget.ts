import type { AIGenerateRequest } from '../../protocols/ai.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
const measured=new WeakMap<AIGenerateRequest,{projection:string;tokens:number}>();
const projection=(request:AIGenerateRequest)=>JSON.stringify([request.providerId,request.messages,request.tools??[],request.responseSchema,request.webSearch]);
export const estimatedAgentInputTokens=(request:AIGenerateRequest)=>estimateAITokens(JSON.stringify(request.messages))+estimateAITokens(JSON.stringify(request.tools??[]))+(request.responseSchema?estimateAITokens(JSON.stringify(request.responseSchema)):0);
/** Runtime-only host evidence. It cannot be supplied by a model, saved, or sent on the wire. */
export function cacheAgentInputBudget(request:AIGenerateRequest,tokens:number):void{measured.set(request,{projection:projection(request),tokens});}
/** Only host-added metadata may inherit a count; model inputs must remain exactly identical. */
export function inheritAgentInputBudget(source:AIGenerateRequest,target:AIGenerateRequest):void{
  const proof=measured.get(source);
  if(proof&&proof.projection===projection(source)&&proof.projection===projection(target))measured.set(target,proof);
}
export function agentInputBudget(request:AIGenerateRequest):number{
  const proof=measured.get(request);return proof&&proof.projection===projection(request)?proof.tokens:estimatedAgentInputTokens(request);
}

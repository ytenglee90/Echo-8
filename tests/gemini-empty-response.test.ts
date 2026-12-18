import assert from 'node:assert/strict';
import test from 'node:test';
import { geminiFailureUsage,inspectGeminiResponse,mergeGeminiResponse } from '../src/plugins/ai-provider/gemini-response-state.ts';
import { parseGeminiCompletion,readCompletionEvents } from '../src/plugins/ai-provider/provider-transport.ts';
import { AIUsageLedger } from '../src/plugins/ai-provider/usage-ledger.ts';
import { observeProviderUsage } from '../src/plugins/ai-provider/usage-observer.ts';
import type { AIGenerateStreamEvent } from '../src/protocols/ai.ts';
import { AssistantFault,isModelToolFormatFault } from '../src/protocols/assistant-fault.ts';

const candidate=(finishReason:string,parts:unknown[]=[])=>({candidates:[{finishReason,finishMessage:'PRIVATE_PROVIDER_PROSE',content:{parts}}]});
const usage={promptTokenCount:41,candidatesTokenCount:0,thoughtsTokenCount:19};
const response=(payloads:unknown[],sse:boolean)=>new Response(sse?payloads.map(p=>'data: '+JSON.stringify(p)+'\n\n').join(''):JSON.stringify(payloads[0]),{headers:{'content-type':sse?'text/event-stream':'application/json'}});
async function rejected(payloads:unknown[],sse:boolean,code:string,pattern:RegExp){
  const events:AIGenerateStreamEvent[]=[];let released=0;
  await assert.rejects(async()=>{for await(const event of readCompletionEvents(response(payloads,sse),()=>{released++;},'gemini'))events.push(event);},error=>{
    assert(error instanceof AssistantFault);assert.equal(error.failure.code,code);assert.match(error.message,pattern);
    assert.doesNotMatch(error.message,/PRIVATE_PROVIDER_PROSE|SECRET_ARGUMENT|PRIVATE_THOUGHT_SIGNATURE/u);return true;
  });
  assert.equal(released,1);assert(!events.some(event=>event.type==='complete'||event.type==='tool-call'));
  return events;
}

for(const sse of [false,true]){
  test(`Gemini ${sse?'SSE':'JSON'} function-only STOP is a typed transport mismatch, never an empty success or executable call`,async()=>{
    const payload={...candidate('STOP',[{functionCall:{name:'plan_collaboration',args:{secret:'SECRET_ARGUMENT'}},thoughtSignature:'PRIVATE_THOUGHT_SIGNATURE'}]),usageMetadata:usage};
    await rejected([payload],sse,'provider-tool-format-invalid',/停止原因 STOP.*函数片段 1/u);
    assert.throws(()=>parseGeminiCompletion(payload),isModelToolFormatFault);
  });
  test(`Gemini ${sse?'SSE':'JSON'} blocked prompts without candidates and blocked partial candidates retain explicit reasons`,async()=>{
    await rejected([{promptFeedback:{blockReason:'SAFETY',blockReasonMessage:'PRIVATE_PROVIDER_PROSE'},usageMetadata:usage}],sse,'provider-content-blocked',/拦截 SAFETY.*候选 0/u);
    await rejected([{...candidate('SAFETY',[{text:'MUST_NOT_PUBLISH'}]),usageMetadata:usage}],sse,'provider-content-blocked',/停止原因 SAFETY/u);
  });
  test(`Gemini ${sse?'SSE':'JSON'} thinking exhaustion and non-text output have distinct non-retryable diagnostics`,async()=>{
    for(const parts of [[],[{thought:true,text:'PRIVATE_PROVIDER_PROSE'}],[{functionCall:{name:'unsafe',args:{}}}]]){
      await rejected([{...candidate('MAX_TOKENS',parts),usageMetadata:usage}],sse,'provider-output-exhausted',/MAX_TOKENS.*输入 Token 41，输出 19，思考 19/u);
    }
    await rejected([candidate('STOP',[{inlineData:{mimeType:'image/png',data:'PRIVATE_PROVIDER_PROSE'}}])],sse,'provider-nontext-response',/非文字内容/u);
    await rejected([candidate('STOP',[{thought:true,text:'PRIVATE_PROVIDER_PROSE'}])],sse,'provider-reasoning-only',/只返回了思考过程/u);
    await rejected([candidate('STOP')],sse,'provider-empty-response',/停止原因 STOP.*文本片段 0/u);
  });
  test(`Gemini ${sse?'SSE':'JSON'} rejected responses retain actual usage once in the attempt ledger`,async()=>{
    const ledger=new AIUsageLedger();const observer=observeProviderUsage(ledger,{messages:[{role:'user',content:'任务'}],temperature:0,maxOutputTokens:128,usageContext:{taskId:'empty',sessionId:'session',purpose:'answer'}},'gemini','fixture',async()=>response([{...candidate('MAX_TOKENS'),usageMetadata:usage}],sse));
    const received=await observer.fetch('https://fixture.test');
    await assert.rejects(async()=>{for await(const event of observer.events(readCompletionEvents(received,()=>undefined,'gemini')))assert.notEqual(event.type,'complete');},/MAX_TOKENS/u);
    const state=ledger.read('empty');assert.equal(state.totals.calls,1);assert.equal(state.totals.actualInput,41);assert.equal(state.totals.actualOutput,19);assert.equal(state.totals.reasoning,19);assert.equal(state.totals.unknownInput,0);assert.equal(state.totals.unknownOutput,0);assert.equal(state.totals.pending,0);assert.equal(state.attempts[0]!.status,'failed');
  });
}

test('Gemini stream merges cumulative usage and retains metadata across chunks without double billing or exposing provider prose',async()=>{
  const state=mergeGeminiResponse(inspectGeminiResponse(candidate('STOP'),{inputTokens:0,outputTokens:3}),inspectGeminiResponse({}, {inputTokens:undefined,outputTokens:7,reasoningTokens:4}));
  assert.deepEqual(state.usage,{inputTokens:0,outputTokens:7,reasoningTokens:4});
  const chunks=[{...candidate('FINISH_REASON_UNSPECIFIED',[{thought:true,text:'PRIVATE_PROVIDER_PROSE'}]),usageMetadata:{promptTokenCount:41}},
    {...candidate('MAX_TOKENS'),usageMetadata:{candidatesTokenCount:0,thoughtsTokenCount:19}}];
  let error:unknown;
  try{for await(const event of readCompletionEvents(response(chunks,true),()=>undefined,'gemini'))assert.notEqual(event.type,'complete');}catch(value){error=value;}
  assert(error instanceof AssistantFault);assert.match(error.message,/输入 Token 41，输出 19，思考 19/u);assert.deepEqual(geminiFailureUsage(error),{inputTokens:41,outputTokens:19,reasoningTokens:19});
  await rejected([{...candidate('STOP',[{text:'PARTIAL_NOT_FINAL'}])},{promptFeedback:{blockReason:'SAFETY'}}],true,'provider-content-blocked',/拦截 SAFETY/u);
  await rejected([candidate('PRIVATE_PROVIDER_PROSE')],true,'provider-empty-response',/停止原因 UNKNOWN/u);
});

test('Gemini successful text streams preserve final usage and length semantics',async()=>{
  const events:AIGenerateStreamEvent[]=[];
  for await(const event of readCompletionEvents(response([{...candidate('FINISH_REASON_UNSPECIFIED',[{text:'正文'}]),usageMetadata:{promptTokenCount:41}},
    {...candidate('MAX_TOKENS'),usageMetadata:{candidatesTokenCount:9,thoughtsTokenCount:2}}],true),()=>undefined,'gemini'))events.push(event);
  assert.deepEqual(events,[{type:'delta',channel:'answer',delta:'正文'},{type:'complete',finishReason:'length',usage:{inputTokens:41,outputTokens:11,reasoningTokens:2}}]);
});

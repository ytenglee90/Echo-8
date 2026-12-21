import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGeminiCompletion,readCompletionEvents } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIGenerateStreamEvent } from '../src/protocols/ai.ts';

const candidate=(parts:unknown[],finishReason?:string)=>({candidates:[{content:{parts},...finishReason?{finishReason}:{}}],usageMetadata:{promptTokenCount:41,candidatesTokenCount:11}});
const response=(values:unknown[],sse:boolean)=>new Response(sse?values.map(value=>'data: '+JSON.stringify(value)+'\n\n').join(''):JSON.stringify(values[0]),{headers:{'content-type':sse?'text/event-stream':'application/json'}});
for(const sse of [false,true])test(`empty text and signature-only parts do not turn a complete function into a transport failure (${sse})`,async()=>{
  const payload=candidate([{text:' \n'},{thoughtSignature:'PRIVATE_SIGNATURE'},{functionCall:{name:'read_collaboration'}}],'STOP'),events:AIGenerateStreamEvent[]=[];
  for await(const event of readCompletionEvents(response([payload],sse),()=>undefined,'gemini',true))events.push(event);
  const text=events.filter(event=>event.type==='delta'&&event.channel==='answer').map(event=>event.type==='delta'?event.delta:'').join('');
  assert.deepEqual(JSON.parse(text),{agent_tool:{name:'read_collaboration',arguments:{}}});assert(!JSON.stringify(events).includes('PRIVATE_SIGNATURE'));
});
for(const args of [undefined,'{}','{"cursor":2}'])for(const sse of [false,true])test(`complete optional or serialized arguments normalize without executing a tool (${String(args)}, ${sse})`,async()=>{
  const payload=candidate([{functionCall:{name:'read_collaboration',...args!==undefined?{args}:{},willContinue:false,partialArgs:[]}}],'STOP');
  const events:AIGenerateStreamEvent[]=[];for await(const event of readCompletionEvents(response([payload],sse),()=>undefined,'gemini',true))events.push(event);
  const text=events.filter(event=>event.type==='delta'&&event.channel==='answer').map(event=>event.type==='delta'?event.delta:'').join('');
  assert.deepEqual(JSON.parse(text).agent_tool.arguments,args===undefined?{}:JSON.parse(args));assert(!events.some(event=>event.type==='tool-call'));
});
for(const sse of [false,true])for(const finish of [undefined,'STOP'])test(`Gemini complete single function normalizes only in explicit JSON tool mode (${sse?'SSE':'JSON'}, ${finish??'unspecified'})`,async()=>{
  const payload=candidate([{functionCall:{name:'read_collaboration',args:{}},thoughtSignature:'PRIVATE_SIGNATURE'}],finish),before=JSON.stringify(payload),events:AIGenerateStreamEvent[]=[];
  let released=0;for await(const event of readCompletionEvents(response([payload],sse),()=>{released++;},'gemini',true))events.push(event);
  const text=events.filter(event=>event.type==='delta'&&event.channel==='answer').map(event=>event.type==='delta'?event.delta:'').join('');
  assert.deepEqual(JSON.parse(text),{agent_tool:{name:'read_collaboration',arguments:{}}});
  assert(!JSON.stringify(events).includes('PRIVATE_SIGNATURE'));assert(!events.some(event=>event.type==='tool-call'));
  assert(events.some(event=>event.type==='complete'&&event.usage?.inputTokens===41));assert.equal(released,1);assert.equal(JSON.stringify(payload),before);
  assert.throws(()=>parseGeminiCompletion(payload),/原生函数片段/u);
  assert.equal(parseGeminiCompletion(payload,true).text,text);
});
for(const [name,payload] of [
  ['malformed',candidate([{functionCall:{name:'read_collaboration',args:{}}}],'MALFORMED_FUNCTION_CALL')],
  ['truncated',candidate([{functionCall:{name:'read_collaboration',args:{}}}],'MAX_TOKENS')],
  ['blocked',candidate([{functionCall:{name:'read_collaboration',args:{}}}],'SAFETY')],
  ['mixed',candidate([{text:'MUST_NOT_PUBLISH'},{functionCall:{name:'read_collaboration',args:{}}}],'STOP')],
  ['batch',candidate([{functionCall:{name:'read_collaboration',args:{}}},{functionCall:{name:'control_collaboration',args:{action:'start'}}}],'STOP')],
  ['incomplete-args',candidate([{functionCall:{name:'read_collaboration',args:'{"cursor":'}}],'STOP')],
  ['null-args',candidate([{functionCall:{name:'read_collaboration',args:null}}],'STOP')],
  ['array-args',candidate([{functionCall:{name:'read_collaboration',args:'[]'}}],'STOP')],
  ['continues',candidate([{functionCall:{name:'read_collaboration',args:{},willContinue:true}}],'STOP')],
  ['partial-args',candidate([{functionCall:{name:'read_collaboration',args:{},partialArgs:[{jsonPath:'$.cursor',willContinue:true}]}}],'STOP')],
] as const)test(`JSON tool normalization still rejects the entire ${name} response`,async()=>{
  for(const sse of [false,true]){
    const events:AIGenerateStreamEvent[]=[];
    await assert.rejects(async()=>{for await(const event of readCompletionEvents(response([payload],sse),()=>undefined,'gemini',true))events.push(event);});
    assert(!events.some(event=>event.type==='complete'||event.type==='tool-call'));
  }
});
test('a later malformed stream termination rejects a previously complete-looking function',async()=>{
  const events:AIGenerateStreamEvent[]=[];
  await assert.rejects(async()=>{for await(const event of readCompletionEvents(response([candidate([{functionCall:{name:'read_collaboration',args:{}}}]),candidate([],'MALFORMED_FUNCTION_CALL')],true),()=>undefined,'gemini',true))events.push(event);},/无效函数终止/u);
  assert(!events.some(event=>event.type==='complete'||event.type==='tool-call'));
});

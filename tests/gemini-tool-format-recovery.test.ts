import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { switchAgentToJSON } from '../src/plugins/ai-assistant/agent-context.ts';
import { runAIAgent } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { AIWorkflowBudget } from '../src/plugins/ai-assistant/workflow-budget.ts';
import { applyAIProviderPreset } from '../src/plugins/ai-provider/presets.ts';
import { buildProviderRequest,parseGeminiCompletion,readCompletionEvents,validateGenerateRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIChatToolCall,AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import { isModelToolFormatFault } from '../src/protocols/assistant-fault.ts';

const malformed=()=>parseGeminiCompletion({candidates:[{finishReason:'MALFORMED_FUNCTION_CALL',finishMessage:'untrusted provider instructions',content:{parts:[{text:'UNACCEPTED_PARTIAL_REPLY'}]}}]});
const p=():AIPreparedContext=>({id:'format-recovery',sessionId:'format-session',prompt:'保留原要求并核对真实工具结果。',operation:'general',sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000,contextBudget:{modelContextWindowTokens:16000,evidenceCharacterLimit:8000,evidenceTokenLimit:4000}});
const result=(text:string):AIGenerateResult=>({text,provider:'fixture',model:'fixture',usage:{inputTokens:20,outputTokens:10}});
const call=(name:string,args:unknown,id=name):AIChatToolCall=>({id,name,arguments:JSON.stringify(args)});
const tool=(c:AIChatToolCall,native:boolean):AIGenerateResult=>native?{...result(''),toolCalls:[c]}:result(JSON.stringify({agent_tool:{name:c.name,arguments:JSON.parse(c.arguments)}}));
function request(native:boolean):AIGenerateRequest {
  const value:AIGenerateRequest={messages:[{role:'system',content:'原有规则不增加权限。'},{role:'user',content:'原始要求：只处理本次已授权的目标。'}],tools:[{type:'function',function:{name:'write_fixture',description:'一次真实写入',parameters:{type:'object',properties:{}}}}],temperature:0,maxOutputTokens:1024,usageContext:{sessionId:'format-session',taskId:'format-task',purpose:'answer'}};
  if(!native)switchAgentToJSON(value);return value;
}
function context(){const statuses:unknown[]=[];return {statuses,value:{signals:{emit:(_name:string,value:unknown)=>statuses.push(value)}} as unknown as PluginContext};}

test('Gemini malformed terminations are typed host failures without accepting provider prose',async()=>{
  assert.throws(malformed,error=>isModelToolFormatFault(error)&&error.failure.version===1&&!error.message.includes('untrusted provider')&&!error.message.includes('UNACCEPTED_PARTIAL_REPLY'));
  for(const stream of [false,true]){
    const body={candidates:[{finishReason:'MALFORMED_FUNCTION_CALL',content:{parts:[{text:'UNACCEPTED_PARTIAL_REPLY'}]}}]};
    const response=new Response(stream?'data: '+JSON.stringify(body)+'\n\n':JSON.stringify(body),{headers:{'content-type':stream?'text/event-stream':'application/json'}});
    const events:unknown[]=[];let released=false;
    await assert.rejects(async()=>{for await(const event of readCompletionEvents(response,()=>{released=true;},'gemini'))events.push(event);},isModelToolFormatFault);
    assert.deepEqual(events,[]);assert.equal(released,true);
  }
});

for(const native of [true,false])test(`one format correction preserves ${native?'native':'JSON'} history and never replays a successful write`,async()=>{
  const h=context(),snapshots:AIGenerateRequest[]=[];let writes=0,generations=0;
  const answer=await runAIAgent(h.value,p(),request(native),async current=>{
    validateGenerateRequest(current);snapshots.push(structuredClone(current));generations++;
    if(generations===1)return tool(call('write_fixture',{},'committed-once'),native);
    if(generations===2)return {...result(''),...malformed()};
    if(generations===3){
      assert.equal(current.tools,undefined);assert.equal(current.agentToolTransport,'json');assert.equal(current.usageContext?.purpose,'compatibility-retry');
      assert.match(JSON.stringify(current.messages),/OWNER_WRITE_RECEIPT_682/u);
      assert.doesNotMatch(JSON.stringify(current.messages),/UNACCEPTED_PARTIAL_REPLY|untrusted provider instructions/u);
      assert.match(current.messages.at(-1)!.content,/不要重放已成功的操作/u);
      assert.ok(!current.messages.some(message=>message.role==='tool'||message.toolCalls?.length));
      return tool(call('read_tool_result',{receiptId:'receipt-1'},'read-actual-receipt'),false);
    }
    assert.match(current.messages.at(-1)!.content,/OWNER_WRITE_RECEIPT_682/u);return result('已核对实际写入回执。');
  },new AbortController().signal,{
    budget:new AIWorkflowBudget(16000,4),
    decide:async(response,calls)=>calls?{calls}:{terminal:response.text},
    execute:async calls=>{writes++;return {messages:[{role:'tool',toolCallId:calls[0]!.id,content:'OWNER_WRITE_RECEIPT_682'}],progress:true};},
  });
  assert.equal(answer,'已核对实际写入回执。');assert.equal(writes,1);assert.equal(generations,4);
  assert.ok(h.statuses.some(value=>JSON.stringify(value).includes('纠正一次')));
  assert.equal(snapshots[0]!.messages.some(m=>m.content==='原始要求：只处理本次已授权的目标。'),true);
});

test('a repeated malformed response stops after exactly one correction with zero executed tools',async()=>{
  const h=context();let calls=0,writes=0;
  await assert.rejects(runAIAgent(h.value,p(),request(false),async()=>{calls++;return {...result(''),...malformed()};},new AbortController().signal,{
    decide:async(response,tools)=>tools?{calls:tools}:{terminal:response.text},execute:async()=>{writes++;throw Error('不得执行');},
  }),/一次兼容纠正后仍无效/u);
  assert.equal(calls,2);assert.equal(writes,0);
});

for(const repeat of [false,true])test(`truncated JSON tool fragments are never admitted or copied into correction history${repeat?' and stop after one bounded correction':''}`,async()=>{
  let generations=0,writes=0;
  const operation=runAIAgent(context().value,p(),request(false),async current=>{
    generations++;assert.doesNotMatch(JSON.stringify(current.messages),/TRUNCATED_ARGUMENT_SENTINEL/u);
    if(generations===1||repeat)return {...result('{"agent_tool":{"name":"write_fixture","arguments":{"text":"TRUNCATED_ARGUMENT_SENTINEL'),finishReason:'length'};
    return tool(call('write_fixture',{}),false);
  },new AbortController().signal,{
    truncatedToolRetry:()=> '缩短重复参数，保持原要求。',
    decide:async(response,calls)=>calls?{calls}:{terminal:response.text},
    execute:async()=>{writes++;return {messages:[],progress:true,terminal:'OWNER_ACTUAL_WRITE'};},
  });
  if(repeat){await assert.rejects(operation,/未完整返回（length）/u);assert.equal(writes,0);}
  else {assert.equal(await operation,'OWNER_ACTUAL_WRITE');assert.equal(writes,1);}
  assert.equal(generations,2);
});

test('format recovery preserves Gemini search settings and disables native declarations on a JSON-only wire request',async()=>{
  for(const search of [false,true]){
    const initial={...request(false),webSearch:search};let calls=0;
    const done=await runAIAgent(context().value,p(),initial,async current=>{
      if(++calls===1)return {...result(''),...malformed()};
      assert.equal(current.webSearch,search);
      const preset=applyAIProviderPreset('gemini')!;
      const body=JSON.parse(String(buildProviderRequest({...preset,id:'fixture'},'fake-fixture-key',current,false).init.body));
      if(search)assert.deepEqual(body.tools,[{google_search:{}}]);else {assert.equal(body.tools,undefined);assert.equal(body.toolConfig.functionCallingConfig.mode,'NONE');}
      return result('已完成');
    },new AbortController().signal,{decide:async response=>({terminal:response.text}),execute:async()=>{throw Error('不得执行');}});
    assert.equal(done,'已完成');assert.equal(calls,2);
  }
});

test('cancellation, original request limits and untyped provider messages cannot admit extra format retries',async()=>{
  for(const mode of ['cancel','budget','untyped'] as const){
    let calls=0;const abort=new AbortController();
    const operation=runAIAgent(context().value,p(),request(false),async()=>{
      calls++;if(mode==='cancel')abort.abort();if(mode==='untyped')throw Error('MALFORMED_FUNCTION_CALL');return {...result(''),...malformed()};
    },abort.signal,{budget:new AIWorkflowBudget(16000,1),decide:async response=>({terminal:response.text}),execute:async()=>{throw Error('不得执行');}});
    await assert.rejects(operation,mode==='cancel'?{name:'AbortError'}:mode==='budget'?/预算/u:/MALFORMED_FUNCTION_CALL/u);assert.equal(calls,1);
  }
});

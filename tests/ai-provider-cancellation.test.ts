import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIProviderPlugin } from '../src/plugins/ai-provider/model.ts';
import { fetchWithInitialRetry, readCompletionEvents } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIGenerateRequest, AIGenerateStream, AIGenerateStreamEvent } from '../src/protocols/ai.ts';
import {NetworkRequestNotSentError} from '../src/services/network-request-error.ts';

test('transport cancellation preserves local proof that the queued request was never sent',async()=>{
 const controller=new AbortController(),proof=new NetworkRequestNotSentError(new DOMException('cancelled in queue','AbortError'));let calls=0;
 await assert.rejects(fetchWithInitialRetry(async()=>{calls++;controller.abort();throw proof;},'https://cancel-model.test',{},controller.signal),error=>error===proof);assert.equal(calls,1);
});

const request: AIGenerateRequest = {
  messages: [{ role: 'user', content: '取消测试' }], temperature: 0.2, maxOutputTokens: 512,
};

async function provider() {
  const kernel = new ApplicationKernel([createAIProviderPlugin()]);
  await kernel.start();
  await kernel.router.dispatch('aiProvider.setPreferences', {
    endpoint: 'https://cancel-model.test/v1/chat/completions', model: 'cancel-test', authentication: 'none',
  }, 'core.test');
  return kernel;
}

for(const capability of ['ai.generate@1','ai.generate.stream@1'])for(const failure of ['http','network'] as const)test(`${capability} workflow transport never retries an uncertain ${failure} request`,async()=>{
 const kernel=await provider(),originalFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=(async(_url,init)=>{calls++;assert.doesNotMatch(String(init?.body),/transportPolicy|maxAttempts/);if(failure==='network')throw new TypeError('connection reset');return new Response('upstream timed out',{status:504});}) as typeof fetch;
 try{await assert.rejects(kernel.capabilities.request(capability,{...request,transportPolicy:{version:1,maxAttempts:1}}));assert.equal(calls,1);}
 finally{globalThis.fetch=originalFetch;await kernel.plugins.stop('ai-provider');}
});

for (const capability of ['ai.generate@1', 'ai.generate.stream@1']) test(`${capability} aborts the actual fetch while awaiting model headers without retrying`, async () => {
  const kernel = await provider();
  const originalFetch = globalThis.fetch;
  let signal: AbortSignal | undefined;
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { started = resolve; });
  let calls = 0;
  globalThis.fetch = (async (_input, init) => {
    calls++;
    signal = init?.signal ?? undefined;
    started();
    return new Promise<Response>((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason), { once: true });
    });
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    const result = kernel.capabilities.request(capability, request, controller.signal);
    const rejected = assert.rejects(result, { name: 'AbortError' });
    await waiting;
    controller.abort();
    await rejected;
    assert.equal(signal?.aborted, true);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await kernel.plugins.stop('ai-provider');
  }
});

test('stopping after a streamed token aborts the provider connection and releases its reader', async () => {
  const kernel = await provider();
  const originalFetch = globalThis.fetch;
  let signal: AbortSignal | undefined;
  globalThis.fetch = (async (_input, init) => {
    signal = init?.signal ?? undefined;
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"尚未完成"}}]}\n\n'));
        signal!.addEventListener('abort', () => controller.error(signal!.reason), { once: true });
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    const stream = await kernel.capabilities.request<AIGenerateStream>('ai.generate.stream@1', request, controller.signal);
    const events = stream.events[Symbol.asyncIterator]();
    assert.match(JSON.stringify((await events.next()).value), /尚未完成/u);
    controller.abort();
    await assert.rejects(events.next(), { name: 'AbortError' });
    assert.equal(signal?.aborted, true);
  } finally {
    globalThis.fetch = originalFetch;
    await kernel.plugins.stop('ai-provider');
    assert.equal(kernel.resources.count('ai-provider'), 0);
  }
});

test('an already cancelled retry never sends a new model request', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(fetchWithInitialRetry(async () => { calls++; return new Response('{}'); },
    'https://cancel-model.test', {}, controller.signal), { name: 'AbortError' });
  assert.equal(calls, 0);
});

test('a clean EOF without a terminal marker cannot submit even syntactically complete streamed tool arguments',async()=>{
  const chunk=JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'partial',function:{name:'propose_canvas_plan',arguments:'{"plan":{"version":1,"actions":[]}}'}}]}}]});
  let released=false;const events:AIGenerateStreamEvent[]=[];
  await assert.rejects(async()=>{for await(const event of readCompletionEvents(new Response(`data: ${chunk}\n\n`,{headers:{'content-type':'text/event-stream'}}),()=>{released=true;},'openai'))events.push(event);},/工具调用流中断/u);
  assert.equal(released,true);assert.equal(events.some(event=>event.type==='complete'),false);
  const answer=[];for await(const event of readCompletionEvents(new Response('data: {"choices":[{"delta":{"content":"已收到的回答片段"}}]}\n\n',{headers:{'content-type':'text/event-stream'}}),()=>{},'openai'))answer.push(event);
  assert.equal(answer.at(-1)?.type,'complete');assert.equal((answer.at(-1) as {finishReason?:string}).finishReason,'length');
});

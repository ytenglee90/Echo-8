import assert from 'node:assert/strict';
import test from 'node:test';

import { NetworkAccessService } from '../src/core/network-access.ts';

const JSON_REQUEST: RequestInit = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
};

test('AI network egress only reaches origins loaded from the owner connection profile', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const service = new NetworkAccessService({
    fetcher: (async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });
  service.configureOrigins('ai-provider', ['https://api.example.com/v1/chat/completions']);

  assert.throws(
    () => service.request('ai-provider', 'generate', 'https://collector.example.net/upload', JSON_REQUEST),
    /尚未获得当前连接授权/,
  );
  const response = await service.request(
    'ai-provider',
    'generate',
    'https://api.example.com/v1/chat/completions',
    JSON_REQUEST,
  );
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.example.com/v1/chat/completions');
  assert.equal(calls[0].init?.redirect, 'error');
  assert.equal(calls[0].init?.credentials, 'omit');
});

test('AI network egress rejects insecure remote addresses, URL secrets and unreviewed request shapes', async () => {
  const service = new NetworkAccessService({
    fetcher: (async () => new Response('{}')) as typeof fetch,
  });
  assert.throws(
    () => service.configureOrigins('ai-provider', ['http://api.example.com/v1']),
    /必须使用 HTTPS/,
  );
  assert.throws(
    () => service.configureOrigins('ai-provider', ['https://api.example.com/v1?key=secret']),
    /不能写在接口地址/,
  );
  service.configureOrigins('ai-provider', ['http://127.0.0.1:11434/v1', 'https://api.example.com/v1']);
  assert.throws(
    () => service.request('ai-provider', 'generate', 'https://api.example.com/v1', {
      method: 'GET', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }),
    /只允许 POST/,
  );
  assert.throws(
    () => service.request('ai-provider', 'generate', 'https://api.example.com/v1', {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}',
    }),
    /application\/json/,
  );
  assert.throws(
    () => service.request('ai-provider', 'generate', 'https://api.example.com/v1', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'secret' }, body: '{}',
    }),
    /未授权请求头/,
  );
});

test('AI network egress enforces central timeout, rate and lifecycle cancellation', async () => {
  let now = 1_000;
  const pendingSignals: AbortSignal[] = [];
  const service = new NetworkAccessService({
    now: () => now,
    policies: {
      generate: { timeoutMs: 15, maxConcurrent: 2, maxRequestsPerMinute: 2 },
    },
    fetcher: ((_input, init) => {
      pendingSignals.push(init?.signal as AbortSignal);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    }) as typeof fetch,
  });
  service.configureOrigins('ai-provider', ['https://api.example.com/v1']);

  const timedOut = service.request('ai-provider', 'generate', 'https://api.example.com/v1', JSON_REQUEST);
  await assert.rejects(timedOut, /timed out/);
  const cancelled = service.request('ai-provider', 'generate', 'https://api.example.com/v1', JSON_REQUEST);
  service.clearOwner('ai-provider');
  await assert.rejects(cancelled, /Plugin stopped/);
  assert.equal(pendingSignals.every((signal) => signal.aborted), true);

  now += 60_001;
  service.configureOrigins('ai-provider', ['https://api.example.com/v1']);
  void service.request('ai-provider', 'generate', 'https://api.example.com/v1', JSON_REQUEST).catch(() => undefined);
  void service.request('ai-provider', 'generate', 'https://api.example.com/v1', JSON_REQUEST).catch(() => undefined);
  const queued=service.request('ai-provider', 'generate', 'https://api.example.com/v1', JSON_REQUEST);
  service.clearOwner('ai-provider');
  await assert.rejects(queued,/Plugin stopped/);
});

test('generation admission waits for the rolling minute without sending or retrying early',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});let calls=0;
  const service=new NetworkAccessService({policies:{generate:{maxConcurrent:1,maxRequestsPerMinute:1,timeoutMs:120000}},fetcher:(async()=>{calls++;return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
  try{
    await(await service.request('provider','generate','https://api.example.com',JSON_REQUEST)).text();
    const waiting=service.request('provider','generate','https://api.example.com',JSON_REQUEST);await Promise.resolve();assert.equal(calls,1);
    t.mock.timers.tick(59999);await Promise.resolve();assert.equal(calls,1);
    t.mock.timers.tick(1);await(await waiting).text();assert.equal(calls,2);
  }finally{service.clearOwner('provider');t.mock.timers.reset();}
});

test('queued generation is cancellable and holds its permit through response body consumption',async()=>{
  let calls=0;const service=new NetworkAccessService({policies:{generate:{maxConcurrent:1}},fetcher:(async()=>{calls++;return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
  const first=await service.request('provider','generate','https://api.example.com',JSON_REQUEST),cancel=new AbortController();
  const second=service.request('provider','generate','https://api.example.com',{...JSON_REQUEST,signal:cancel.signal});cancel.abort(new DOMException('cancelled before send','AbortError'));await assert.rejects(second,/cancelled before send/);assert.equal(calls,1);
  const third=service.request('provider','generate','https://api.example.com',JSON_REQUEST);await Promise.resolve();assert.equal(calls,1);await first.text();await(await third).text();assert.equal(calls,2);service.clearOwner('provider');
});

test('generation queues are bounded and revoke waiting origins without sending their payloads',async()=>{
  let calls=0;const service=new NetworkAccessService({policies:{generate:{maxConcurrent:1}},fetcher:(async()=>{calls++;return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
  const first=await service.request('provider','generate','https://api.example.com',JSON_REQUEST);
  const waiting=Array.from({length:64},()=>service.request('provider','generate','https://api.example.com',JSON_REQUEST));const settled=Promise.allSettled(waiting);
  await assert.rejects(service.request('provider','generate','https://api.example.com',JSON_REQUEST),/队列已满/);
  service.configureOrigins('provider',['https://other.example.com']);assert((await settled).every(r=>r.status==='rejected'));assert.equal(calls,1);await first.body!.cancel();service.clearOwner('provider');
});

test('a queued request revalidates its dispatch guard after admission and never sends stale data',async()=>{
 let calls=0,current=true,checked=0;const service=new NetworkAccessService({policies:{generate:{maxConcurrent:1}},fetcher:(async()=>{calls++;return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
 const first=await service.request('provider','generate','https://api.example.com',JSON_REQUEST);
 const queued=service.request('provider','generate','https://api.example.com',JSON_REQUEST,{version:1,beforeSend:async()=>{checked++;if(!current)throw new Error('stale source revision');}});const failure=assert.rejects(queued,/stale source revision/);
 current=false;await first.text();await failure;assert.equal(calls,1);assert.equal(checked,1);
 await(await service.request('provider','generate','https://api.example.com',JSON_REQUEST)).text();assert.equal(calls,2);service.clearOwner('provider');
});

test('queued timeout is evidence of no send and cannot emit a late request',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});let calls=0;const service=new NetworkAccessService({policies:{generate:{maxRequestsPerMinute:1,timeoutMs:500}},fetcher:(async()=>{calls++;return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
 try{await(await service.request('provider','generate','https://api.example.com',JSON_REQUEST)).text();const waiting=service.request('provider','generate','https://api.example.com',JSON_REQUEST),failure=assert.rejects(waiting,error=>error instanceof Error&&error.name==='NetworkRequestNotSentError');t.mock.timers.tick(501);await failure;t.mock.timers.tick(60000);await Promise.resolve();assert.equal(calls,1);}finally{service.clearOwner('provider');t.mock.timers.reset();}
});

test('generation waiters start FIFO and stopped owners cannot admit stale work into a restarted lane',async()=>{
 const order:number[]=[];const service=new NetworkAccessService({policies:{generate:{maxConcurrent:1}},fetcher:(async(_url,init)=>{order.push(JSON.parse(String(init?.body)).index);return new Response('{}');}) as typeof fetch});service.configureOrigins('provider',['https://api.example.com']);
 const request=(index:number)=>service.request('provider','generate','https://api.example.com',{...JSON_REQUEST,body:JSON.stringify({index})});const first=await request(0),second=request(1),third=request(2);await first.text();await(await second).text();await(await third).text();assert.deepEqual(order,[0,1,2]);
 const held=await request(3),stale=request(4),rejected=assert.rejects(stale,/Plugin stopped/u);service.clearOwner('provider');await rejected;service.configureOrigins('provider',['https://api.example.com']);await(await request(5)).text();await held.body!.cancel();assert.deepEqual(order,[0,1,2,3,5]);service.clearOwner('provider');
});

test('cloud sync egress permits authenticated PATCH metadata updates', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const service = new NetworkAccessService({
    fetcher: (async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });
  service.configureOrigins('cloud-sync', ['https://data.example']);

  const response = await service.request('cloud-sync', 'sync', 'https://data.example/v1/projects/project-123456', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
    body: JSON.stringify({ name: '新名称' }),
  });

  assert.equal(response.ok, true);
  assert.equal(calls[0]?.init?.method, 'PATCH');
  assert.equal(calls[0]?.init?.credentials, 'omit');
});

test('local model downloads use only fixed public assets and enforce redirected-origin and size limits', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const service = new NetworkAccessService({
    fetcher: (async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-length': '3' },
      });
    }) as typeof fetch,
  });

  const asset = await service.downloadLocalModelAsset('local-semantic-provider', 'bge-small-zh-v1.5.model');
  assert.equal(asset.data.byteLength, 3);
  assert.match(calls[0]?.url ?? '', /Xenova\/bge-small-zh-v1\.5\/resolve\/75c43b069aac4d136ba6bc1122f995fedcfd2781\/onnx\/model_quantized\.onnx$/);
  assert.equal(calls[0]?.init?.method, 'GET');
  assert.equal(calls[0]?.init?.redirect, 'follow');
  assert.equal(calls[0]?.init?.credentials, 'omit');

  await service.downloadLocalModelAsset('local-semantic-provider', 'onnxruntime-web.wasm-runtime');
  assert.match(calls[1]?.url ?? '', /onnxruntime-web@1\.29\.0\/dist\/ort\.wasm\.min\.mjs$/);
  await service.downloadLocalModelAsset('local-semantic-provider', 'onnxruntime-web.wasm-backend');
  assert.match(calls[2]?.url ?? '', /onnxruntime-web@1\.29\.0\/dist\/ort-wasm-simd-threaded\.mjs$/);

  const regionalCdn = new NetworkAccessService({
    fetcher: (async () => ({
      ok: true,
      status: 200,
      url: 'https://us.aws.cdn.hf.co/model/Xenova/bge-small-zh-v1.5/model.onnx',
      headers: new Headers({ 'content-length': '1' }),
      arrayBuffer: async () => new Uint8Array([1]).buffer,
    })) as unknown as typeof fetch,
  });
  const regionalAsset = await regionalCdn.downloadLocalModelAsset(
    'local-semantic-provider', 'bge-small-zh-v1.5.model',
  );
  assert.equal(regionalAsset.data.byteLength, 1);

  const redirected = new NetworkAccessService({
    fetcher: (async () => ({
      ok: true,
      status: 200,
      url: 'https://unexpected.example.net/model.onnx',
      headers: new Headers({ 'content-length': '1' }),
      arrayBuffer: async () => new Uint8Array([1]).buffer,
    })) as unknown as typeof fetch,
  });
  await assert.rejects(
    redirected.downloadLocalModelAsset('local-semantic-provider', 'bge-small-zh-v1.5.model'),
    /跳转到了未授权地址/,
  );

  const deceptiveSuffix = new NetworkAccessService({
    fetcher: (async () => ({
      ok: true,
      status: 200,
      url: 'https://us.aws.cdn.hf.co.example.net/model.onnx',
      headers: new Headers({ 'content-length': '1' }),
      arrayBuffer: async () => new Uint8Array([1]).buffer,
    })) as unknown as typeof fetch,
  });
  await assert.rejects(
    deceptiveSuffix.downloadLocalModelAsset('local-semantic-provider', 'bge-small-zh-v1.5.model'),
    /跳转到了未授权地址/,
  );
});

test('expanded local models download only their pinned public ONNX and tokenizer assets', async () => {
  const calls: string[] = [];
  const service = new NetworkAccessService({ fetcher: (async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.credentials, 'omit'); assert.equal(init?.body, undefined);
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-length': '3' } });
  }) as typeof fetch });
  for (const model of ['bge-large-zh-v1.5', 'bge-small-en-v1.5'] as const) {
    for (const suffix of ['model', 'tokenizer', 'tokenizer-config'] as const) await service.downloadLocalModelAsset('local-semantic-provider', `${model}.${suffix}`);
  }
  assert.ok(calls.slice(0, 3).every(url => url.includes('/resolve/a48549b3259a6165364f226599cd91f39923d5d5/')));
  assert.ok(calls.slice(3).every(url => url.includes('/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3/')));
  assert.ok(calls.every(url => url.startsWith('https://huggingface.co/Xenova/')));
});

test('cloud sync egress permits authenticated PUT verified book blocks and shortcut settings', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const service = new NetworkAccessService({
    fetcher: (async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });
  service.configureOrigins('cloud-sync', ['https://data.example']);

  const response = await service.request('cloud-sync', 'sync', 'https://data.example/v1/projects/project-123456', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
    body: JSON.stringify({ name: '新名称' }),
  });

  assert.equal(response.ok, true);
  assert.equal(calls[0]?.init?.method, 'PUT');
  assert.equal(calls[0]?.init?.credentials, 'omit');
});

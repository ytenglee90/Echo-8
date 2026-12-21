import assert from 'node:assert/strict';
import test from 'node:test';
import { readJsonBody } from '../cloud/data-worker/json-body.js';
import { HttpError,readBody } from '../src/server/cloud/http.ts';
import { safeReturnTo } from '../src/server/cloud/return-to.ts';

test('OAuth return locations resolve to the application origin, including legacy state claims', () => {
  const origin = 'https://canvas.example';
  for (const input of ['//outside.example', '/\\outside.example/path', 'https://outside.example', '/\n/outside.example', null]) {
    assert.equal(safeReturnTo(input, origin), '/');
  }
  assert.equal(safeReturnTo('/book?name=中文#editor', origin), '/book?name=%E4%B8%AD%E6%96%87#editor');
  assert.equal(new URL(safeReturnTo('/%2f%2foutside.example', origin), origin).origin, origin);
});

test('control JSON limit counts actual bytes when Content-Length is missing or understated', async () => {
  for (const contentLength of [undefined, '1']) {
    const request = new Request('https://canvas.example/api', { method: 'POST',
      headers: { 'content-type': 'application/json', ...(contentLength ? { 'content-length': contentLength } : {}) },
      body: JSON.stringify({ text: '中'.repeat(350_000) }),
    });
    await assert.rejects(readBody(request), (error: unknown) => error instanceof HttpError && error.status === 413);
  }
});

test('bounded cloud reader cancels oversized streams and decodes split UTF-8 without corruption', async () => {
  const bytes = new TextEncoder().encode('{"text":"中文😀"}');
  const stream = new ReadableStream<Uint8Array>({ start(controller) {
    for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
    controller.close();
  } });
  const request = new Request('https://data.example', { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
  assert.deepEqual(await readJsonBody(request, bytes.length), { text: '中文😀' });
  let cancelled = false;
  const oversized = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array(16)); }, cancel() { cancelled = true; } });
  await assert.rejects(readJsonBody(new Request('https://data.example', {
    method: 'POST', body: oversized, duplex: 'half',
  } as RequestInit), 15), { status: 413 });
  assert.equal(cancelled, true);
  for (const value of ['[]', 'null', '{bad']) {
    await assert.rejects(readBody(new Request('https://data.example', { method: 'POST', body: value })), { status: 400 });
  }
});

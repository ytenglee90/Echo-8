import assert from 'node:assert/strict';
import test from 'node:test';
import { countTranscriptTurns } from '../src/plugins/ai-assistant/memory-artifacts.ts';
import { TranscriptTurnCounter } from '../src/plugins/ai-assistant/memory-import-source.ts';
import { createDocx } from '../src/plugins/import-export/docx.ts';
import { DEFAULT_TEXT_DOCUMENT_FORMAT } from '../src/protocols/formatting.ts';
import { readUtf8TextChunks,Utf8ChunkEncoder } from '../src/services/text-streams.ts';
import { createZip,readZip } from '../src/services/zip-archive.ts';
import { createZipStream } from '../src/services/zip-writer.ts';

test('streamed UTF-8 decoding and encoding preserve source bytes across every surrogate boundary', async () => {
  const source = 'a'.repeat(65535) + '😀甲\n' + '乙'.repeat(70000);
  const chunks = [];
  for await (const part of readUtf8TextChunks(new Blob([source]), new AbortController().signal, source.length)) chunks.push(part);
  assert.equal(chunks.join(''), source);
  assert.ok(chunks.every(part => part.length <= 65536));
  const encoder = new Utf8ChunkEncoder();
  const bytes = [];
  for (const character of ['a', '\ud83d', '\ude00', '尾']) bytes.push(encoder.encode(character));
  bytes.push(encoder.encode('', true));
  assert.equal(await new Blob(bytes).text(), 'a😀尾');
  await assert.rejects(async () => { for await (const part of readUtf8TextChunks(new Blob([source]), new AbortController().signal, 10)) void part; }, /容量/u);
});

test('DOCX consumes bounded text ranges, preserves Unicode/XML and remains readable by the shared ZIP codec', async () => {
  async function* text() { yield '正文'.repeat(30000) + '\ud83d'; yield '\ude00&<\n尾'; }
  const blob = await createDocx('标题', text(), DEFAULT_TEXT_DOCUMENT_FORMAT);
  const entries = await readZip(blob, { entries: 10, bytes: 1024 * 1024 });
  const xml = new TextDecoder().decode(entries.find(entry => entry.path === 'word/document.xml')!.data);
  assert.ok(xml.includes('😀&amp;&lt;</w:t><w:br/>'));
  assert.ok(xml.includes('正文'.repeat(30000)));
  assert.ok(!xml.includes('\ufffd'));
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
});

test('cancelling streamed ZIP assembly stops reading input and closes the producer', async () => {
  const controller = new AbortController();
  let closed = false;
  async function* input() {
    try { yield new TextEncoder().encode('first'); controller.abort(); yield new TextEncoder().encode('never written'); }
    finally { closed = true; }
  }
  await assert.rejects(createZipStream([{ path: 'body', data: input() }], controller.signal), { name: 'AbortError' });
  assert.equal(closed, true);
  const source = new TextEncoder().encode('payload');
  const bytes = new Uint8Array(await createZip([{ path: 'body', data: source }]).arrayBuffer());
  bytes[30 + new TextEncoder().encode('body').length] ^= 1;
  await assert.rejects(readZip(new Blob([bytes])), /校验/u);
});

test('streamed transcript heading counts match existing semantics when headers cross source chunks', () => {
  const source = '[用户 · 通用]\n正文\n[助手]\n回答\n[用户 ]\n无效\n[用户 · 时间\n跨行]\n最后';
  for (let split = 0; split <= source.length; split++) {
    const counter = new TranscriptTurnCounter();
    counter.push(source.slice(0, split)); counter.push(source.slice(split));
    assert.equal(counter.finish(), countTranscriptTurns(source), String(split));
  }
});

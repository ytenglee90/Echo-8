import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import type { ManagedWorkerPort,WorkerCancelMessage,WorkerRequestMessage,WorkerResponseMessage } from '../src/core/worker-service.ts';
import { TEXT_METRICS_JOB,runTextMetricsChunk,type TextMetricsChunkRequest } from '../src/plugins/text-node/metrics-worker-jobs.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { ContentMetricsSnapshotV3 } from '../src/protocols/content.ts';
import { StreamingTextStatistics } from '../src/services/streaming-text-statistics.ts';

class MetricsWorker extends EventTarget {
  readonly requests: TextMetricsChunkRequest[] = [];
  private readonly cancelled = new Set<string>();
  postMessage(message: WorkerRequestMessage | WorkerCancelMessage) {
    if (message.type === 'core.worker.cancel') { this.cancelled.add(message.id); return; }
    if (!('payload' in message)) return;
    assert.equal(message.type, TEXT_METRICS_JOB);
    this.requests.push(message.payload as TextMetricsChunkRequest);
    setTimeout(() => {
      if (this.cancelled.delete(message.id)) return;
      let response: WorkerResponseMessage;
      try { response = { id: message.id, ok: true, result: runTextMetricsChunk(message.payload) }; }
      catch (error) { response = { id: message.id, ok: false, error: String(error) }; }
      this.dispatchEvent(new MessageEvent('message', { data: response }));
    }, 0);
  }
  terminate() { /* no native thread in this deterministic protocol fixture */ }
}

test('exact metrics share one bounded worker stream; one cancelled reader does not cancel another', async () => {
  const worker = new MetricsWorker();
  const kernel = new ApplicationKernel([createTextNodePlugin()], {
    persistenceLaunchPolicy: 'memory-only', workerFactory: () => worker as unknown as ManagedWorkerPort,
  });
  await kernel.start();
  const body = '# 文稿\n' + '段落 **中文** 👩‍🚀 words\n'.repeat(12000);
  const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body }, 'core.test');
  const controller = new AbortController();
  const cancelled = kernel.capabilities.request('content.metrics@4', { nodeIds: [id] }, controller.signal);
  const cancelledCheck = assert.rejects(cancelled, { name: 'AbortError' });
  const complete = kernel.capabilities.request<ContentMetricsSnapshotV3>('content.metrics@4', { nodeIds: [id] });
  controller.abort();
  const result = await complete;
  await cancelledCheck;
  const expected = new StreamingTextStatistics(true);
  for (let start = 0; start < body.length; start += 65536) expected.push(body.slice(start, start + 65536));
  assert.equal(result.nonWhitespaceGraphemes, expected.finish().nonWhitespaceGraphemes);
  assert.equal(worker.requests.filter(request => request.action === 'start').length, 1);
  assert.ok(worker.requests.every(request => (request.text?.length ?? 0) <= 65536));
  const requests = worker.requests.length;
  await kernel.capabilities.request('content.metrics@4', { nodeIds: [id] });
  assert.equal(worker.requests.length, requests, 'a completed source revision reuses its metrics');
  assert.equal(kernel.resources.summary().find(row => row.owner === 'text-node')?.kinds.worker ?? 0, 0);
});

test('changing the book cancels in-flight metrics instead of caching results under repeated revisions', async () => {
  const worker = new MetricsWorker();
  const kernel = new ApplicationKernel([createTextNodePlugin()], {
    persistenceLaunchPolicy: 'memory-only', workerFactory: () => worker as unknown as ManagedWorkerPort,
  });
  await kernel.start();
  const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body: 'a'.repeat(131072) }, 'core.test');
  const pending = kernel.capabilities.request('content.metrics@3', { nodeIds: [id] });
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await kernel.router.dispatch('system.document.new', undefined, 'core.test');
  await rejected;
  const empty = await kernel.capabilities.request<ContentMetricsSnapshotV3>('content.metrics@3', { nodeIds: [id] });
  assert.equal(empty.nodeCount, 0);
});

test('streamed character counts preserve long runs and chunk boundary punctuation', () => {
  for (const text of ['a'.repeat(262144), '1'.repeat(131072) + ',123', 'word'.repeat(50000) + "_word's tail", '中👩‍🚀e\u0301\r\n'.repeat(1000)]) {
    const chunks = new StreamingTextStatistics(false);
    for (let start = 0; start < text.length; start += 65536) chunks.push(text.slice(start, start + 65536));
    const expectedGraphemes = [...new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(text)].length;
    assert.equal(chunks.finish().graphemes, expectedGraphemes);
  }
  assert.throws(() => runTextMetricsChunk({ sessionId: 'unknown', action: 'append', index: 1, text: 'x' }), /sequence/u);
  assert.throws(() => runTextMetricsChunk({ sessionId: 'oversized', action: 'start', index: 0, text: 'x'.repeat(65537) }), /chunk/u);
});

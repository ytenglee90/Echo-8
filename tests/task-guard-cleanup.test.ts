import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { MAX_TASK_TIMEOUT_MS } from '../src/core/contracts.ts';
import { TaskScheduler } from '../src/core/task-scheduler.ts';
import { isAssistantAttemptLimits } from '../src/protocols/assistant-execution-limits.ts';
import { waitForPromise } from '../src/services/async-control.ts';

test('assistant duration boundaries are actually admitted by the shared scheduler',async()=>{
 const scheduler=new TaskScheduler(1);
 for(const timeoutMs of [30*60000+1,MAX_TASK_TIMEOUT_MS]){
  assert(isAssistantAttemptLimits({version:1,maxToolCalls:128,timeoutMs}));
  const task=scheduler.schedule('audit',{category:'audit.long-limit',priority:1,timeoutMs,run:async()=>42});assert.equal(await task.result,42);
 }
 assert(!isAssistantAttemptLimits({version:1,maxToolCalls:128,timeoutMs:MAX_TASK_TIMEOUT_MS+1}));
 assert.throws(()=>scheduler.schedule('audit',{category:'audit.invalid-limit',priority:1,timeoutMs:MAX_TASK_TIMEOUT_MS+1,run:async()=>42}),/timeout/u);
 assert.equal(scheduler.snapshot().tasks.length,0);
});

test('settled task attempts release their cancellation listeners, including retry attempts', async () => {
  const scheduler = new TaskScheduler(1);
  const signals: AbortSignal[] = [];
  const completed = scheduler.schedule('audit', { category: 'audit.complete', priority: 1,
    run: async signal => { signals.push(signal); return 42; } });
  assert.equal(await completed.result, 42);
  const retried = scheduler.schedule('audit', { category: 'audit.retry', priority: 1, maxRetries: 1, retryDelayMs: 0,
    run: async signal => { signals.push(signal); if (signals.length === 2) throw new Error('retry'); return 43; } });
  assert.equal(await retried.result, 43);
  const timedOut = scheduler.schedule('audit', { category: 'audit.timeout', priority: 1, timeoutMs: 5,
    run: signal => { signals.push(signal); return new Promise<void>(() => undefined); } });
  await assert.rejects(timedOut.result, { name: 'TimeoutError' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(signals.length, 4);
  for (const signal of signals) assert.equal(getEventListeners(signal, 'abort').length, 0);
  assert.equal(scheduler.snapshot().tasks.length, 0);
});

test('already-cancelled waits observe rejected work and preserve the caller reason', async () => {
  const controller = new AbortController();
  const reason = new DOMException('Caller cancelled', 'AbortError');
  controller.abort(reason);
  await assert.rejects(waitForPromise(Promise.reject(new Error('late work failure')), controller.signal),
    error => error === reason);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});

test('cancelling one wait leaves shared work available to another consumer', async () => {
  const controller = new AbortController();
  let release!: (value: number) => void;
  const shared = new Promise<number>(resolve => { release = resolve; });
  const waiting = waitForPromise(shared, controller.signal);
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  release(42);
  assert.equal(await shared, 42);
});

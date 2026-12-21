import assert from 'node:assert/strict';
import test from 'node:test';
import type { ViewClient } from '../src/core/contracts.ts';
import { createProviderFormOperation } from '../src/plugins/ai-provider/form-operation.ts';
import { createViewCommandDispatcher } from '../src/ui/runtime-hooks.ts';

test('provider form operations isolate pending, failed and refreshed form state', async () => {
  const model = { busy: false, error: '旧错误', message: '模型旧状态' };
  const semantic = { busy: false, error: '旧错误', message: '检索旧状态' };
  const feedback = (state: typeof model) => ({
    setError: (value: string) => { state.error = value; },
    setMessage: (value: string) => { state.message = value; },
    setBusy: (value: boolean) => { state.busy = value; },
  });
  const refreshed: Array<string | undefined> = [];
  const runModel = createProviderFormOperation(feedback(model), async id => { refreshed.push(id); });
  const runSemantic = createProviderFormOperation(feedback(semantic), async () => { throw new Error('刷新失败'); });
  let finish!: () => void;
  const pending = runModel(() => new Promise<void>(resolve => { finish = resolve; }), '模型已保存', 'model-target');
  await runSemantic(async () => { throw new Error('检索写入失败'); }, '不应显示');
  assert.deepEqual(model, { busy: true, error: '', message: '模型旧状态' });
  assert.deepEqual(semantic, { busy: false, error: '检索写入失败', message: '检索旧状态' });
  assert.deepEqual(refreshed, []);
  finish();
  await pending;
  assert.deepEqual(model, { busy: false, error: '', message: '模型已保存' });
  assert.deepEqual(refreshed, ['model-target']);
  await runSemantic(async () => undefined, '检索已保存');
  assert.deepEqual(semantic, { busy: false, error: '刷新失败', message: '检索已保存' });
  assert.deepEqual(model, { busy: false, error: '', message: '模型已保存' });
});

test('view command dispatchers preserve typed payloads and isolate panel errors and retries', async () => {
  const calls: unknown[][] = [], firstErrors: string[] = [], secondErrors: string[] = [];
  const firstClient = { dispatch: async (...args: unknown[]) => {
    calls.push(args);
    if (args[0] === 'ai.setView') throw new Error('当前面板受限');
  } } as Pick<ViewClient, 'dispatch'>;
  const secondClient = { dispatch: async (...args: unknown[]) => { calls.push(args); } } as Pick<ViewClient, 'dispatch'>;
  const first = createViewCommandDispatcher(firstClient, message => firstErrors.push(message));
  const second = createViewCommandDispatcher(secondClient, message => secondErrors.push(message));
  const payload = { assistantId: 'assistant-a', view: 'chat' as const };
  await Promise.all([first('ai.setView', payload), second('history.undo')]);
  assert.deepEqual(calls, [['ai.setView', payload], ['history.undo']]);
  assert.deepEqual(firstErrors, ['', '当前面板受限']);
  assert.deepEqual(secondErrors, ['']);
  await first('history.redo');
  assert.deepEqual(firstErrors, ['', '当前面板受限', '']);
  assert.deepEqual(secondErrors, ['']);
  const checkPayloadTypes = () => {
    // @ts-expect-error The shared dispatcher must preserve the current object payload contract.
    void first('ai.setView', 'chat');
  };
  void checkPayloadTypes;
});

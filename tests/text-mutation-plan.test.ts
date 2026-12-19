import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageEnvelope } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAnnotationsPlugin } from '../src/plugins/annotations/model.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AnnotationRecord } from '../src/protocols/annotations.ts';
import type { ContentMutationPlan,ContentReadResult } from '../src/protocols/content.ts';
import type { TextFormattingSnapshot } from '../src/protocols/formatting.ts';

test('delta and append plans preserve ordinary edit formatting, annotation anchors and linear undo', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createAnnotationsPlugin()], {
    persistenceLaunchPolicy: 'memory-only',
  });
  await kernel.start();
  try {
    const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body: '甲乙丙丁尾' }, 'core.test');
    const read = () => kernel.capabilities.request<ContentReadResult>('content.read@1', { nodeId: id, start: 0, length: 100 });
    const { id: annotationId } = await kernel.router.dispatch<{ id: string }>('annotation.create', {
      target: { kind: 'text-range', targetId: id, offset: 3 }, body: '跟随丁',
    }, 'core.test');
    const format = await kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: id });
    await kernel.router.dispatch('content.setRangeFormat', {
      nodeId: id, start: 1, end: 4, scope: 'selection', patch: { fontWeight: 900 },
      expectedRevision: format.revision, expectedContentRevision: format.contentRevision,
    }, 'core.test');
    const snapshot = async () => {
      const annotation = kernel.store.readValue<AnnotationRecord>('document', 'annotations', annotationId)!;
      return {
        content: await read(),
        formatting: await kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: id }),
        annotation: { target: annotation.target, body: annotation.body, revision: annotation.revision },
      };
    };
    for (const append of [false, true]) {
      const before = await snapshot();
      const edit = { nodeId: id, start: append ? before.content.totalLength : 0, deleteCount: 0,
        insert: append ? '新结尾' : '新开头', expectedRevision: before.content.revision };
      const plan = append
        ? await kernel.capabilities.request<ContentMutationPlan>('content.appendPlan@1', {
            nodeId: id, text: edit.insert, expectedRevision: edit.expectedRevision,
          })
        : await kernel.capabilities.request<ContentMutationPlan>('content.deltaPlan@1', edit);
      assert.deepEqual(await snapshot(), before, 'a plan must not mutate durable state');
      await kernel.router.dispatch('content.applyDelta', { ...edit, typingSessionId: append ? 'append' : 'delta' }, 'core.test');
      const ordinary = await snapshot();
      assert.equal(ordinary.content.text, append ? '新开头甲乙丙丁尾新结尾' : '新开头甲乙丙丁尾');
      assert.equal(ordinary.annotation.target.kind === 'text-range' && ordinary.annotation.target.offset, 6);
      await kernel.router.dispatch('history.undo', undefined, 'core.test');
      assert.deepEqual(await snapshot(), before);
      const envelope: MessageEnvelope = { id: 'plan-test', type: 'test.plan', schemaVersion: 1,
        sourcePlugin: 'core.test', correlationId: 'plan-test', timestamp: Date.now(), priority: 0, depth: 0, payload: undefined };
      await kernel.transactions.commit({ label: '应用正文计划', patches: plan.patches, events: plan.events }, envelope, 'core.test');
      assert.deepEqual(await snapshot(), ordinary);
      await kernel.router.dispatch('history.undo', undefined, 'core.test');
      assert.deepEqual(await snapshot(), before);
      await kernel.router.dispatch('history.redo', undefined, 'core.test');
      assert.deepEqual(await snapshot(), ordinary);
    }
  } finally {
    for (const owner of ['annotations', 'selection', 'text-node']) await kernel.plugins.stop(owner);
    kernel.workers.dispose();
  }
});

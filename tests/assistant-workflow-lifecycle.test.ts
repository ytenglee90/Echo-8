import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyWorkflowCancellation,verifyWorkflowLifecycle } from '../scripts/lib/assistant-workflow-lifecycle.ts';
import { createStressFixture } from '../scripts/lib/assistant-workflow-stress.ts';
const fixture=createStressFixture({lanes:1,backgroundNodes:100,ordinaryLinks:100,largeCharacters:10000});
test('complex workflow survives nested review and partial-sequence pauses, fresh hosts, two retries and in-flight recovery',{timeout:180000},async()=>{const result=await verifyWorkflowLifecycle(await fixture);assert.equal(result.report.outputs,120);assert.equal(result.calls.length,67);assert.equal(result.checkpoints.length,4);});
test('cancellation in a partial sequence preserves published outputs, rejects revival and survives a fresh host',{timeout:180000},async()=>{const result=await verifyWorkflowCancellation(await fixture);assert(result.cancelled);assert(result.reopened);assert.equal(result.partialItems,1);});

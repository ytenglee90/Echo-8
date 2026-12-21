import assert from 'node:assert/strict';
import test from 'node:test';
import type { CollaborationPolicyView } from '../src/protocols/ai-collaboration-execution.ts';
import { AssistantFault } from '../src/protocols/assistant-fault.ts';
import { generated,workflowHarness,workflowTask } from './helpers/workflow-harness.ts';

test('known provider 503 retries only the failed generation, charges every HTTP admission and publishes once',async t=>{
  let calls=0;const h=await workflowHarness(()=>{if(++calls<3)throw new AssistantFault('provider-http-503','真实服务暂忙','transient','retry-read');return generated('唯一完整正文');});t.after(h.stop);
  await h.plan([workflowTask('writer')]);await h.dispatch('ai.collaboration.start@2');const done=await h.wait(state=>state.run?.state==='completed');
  assert.equal(calls,3);const task=Object.values(done.run!.tasks)[0]!;assert.equal(task.outputs.length,1);assert.equal(task.lease?.retries,0);
  const view=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');assert.equal(view.ledger!.requests,3);assert.equal(view.ledger!.pending.length,0);assert.equal(view.ledger!.reservedTokens,0);assert(view.ledger!.usedTokens>15);
});
for(const mode of ['disabled','untyped','authentication','quota','exhausted'] as const)test(`provider recovery respects ${mode} limits without admitting unrelated retries`,async t=>{
  let calls=0;const h=await workflowHarness(()=>{calls++;if(mode==='untyped')throw Error('provider-http-503');throw new AssistantFault(mode==='authentication'?'provider-http-401':mode==='quota'?'provider-http-429':'provider-http-503','模型调用失败',mode==='authentication'?'scope-denied':'transient','stop');});t.after(h.stop);
  if(mode==='disabled'){const view=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:view.revision,policy:{...view.policy,maxRetries:0}});}
  await h.plan([workflowTask('writer')]);await h.dispatch('ai.collaboration.start@2');const failed=await h.wait(state=>Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'));
  assert.equal(calls,mode==='exhausted'?3:1);assert.equal(Object.values(failed.run!.tasks)[0]!.outputs.length,0);
});
test('cancelling while a service retry backs off releases work without a second request',async t=>{
  const h=await workflowHarness(()=>{throw new AssistantFault('provider-http-503','服务暂忙','transient','retry-read');});t.after(h.stop);
  await h.plan([workflowTask('writer')]);await h.dispatch('ai.collaboration.start@2');const running=await h.wait(()=>h.requests.length===1);await h.dispatch('ai.collaboration.control@1',{runId:running.run!.id,action:'cancel'});await h.stop();assert.equal(h.requests.length,1);
});

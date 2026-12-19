import assert from 'node:assert/strict';
import test from 'node:test';
import { projectExecution } from '../src/plugins/ai-assistant/execution-state.ts';
import { fetchWithInitialRetry } from '../src/plugins/ai-provider/provider-transport.ts';
import { AssistantFault,isDailyProviderQuota } from '../src/protocols/assistant-fault.ts';
import { generated,workflowHarness,workflowTask } from './helpers/workflow-harness.ts';

const daily='You exceeded your current quota. '+('See platform usage and rate limits. '.repeat(22))+'Generate content requests per day limit exceeded on Free Tier; limit: 500.';
test('explicit daily quota is detected before display truncation and is never automatically retried',async()=>{
  let calls=0;
  await assert.rejects(fetchWithInitialRetry(async()=>{calls++;return new Response(JSON.stringify({error:{message:daily,status:'RESOURCE_EXHAUSTED'}}),{status:429});},'https://generativelanguage.googleapis.com/v1beta/models/fixture:generateContent',{},new AbortController().signal),error=>{
    assert(error instanceof AssistantFault);assert.equal(error.failure.code,'provider-quota-daily');assert.equal(error.failure.category,'unavailable');assert.equal(error.failure.recovery,'stop');assert.match(error.message,/每日请求配额已用尽/u);return true;
  });assert.equal(calls,1);
});
test('minute or unspecified 429 responses retain the existing bounded retry and never claim a daily quota',async()=>{
  for(const message of ['Requests per minute limit exceeded.','Quota exceeded; check your usage.']){
    let calls=0;await assert.rejects(fetchWithInitialRetry(async()=>{calls++;return new Response(JSON.stringify({error:{message}}),{status:429});},'https://fixture.test',{},new AbortController().signal),error=>error instanceof AssistantFault&&error.failure.code==='provider-http-429');assert.equal(calls,2);
  }
});
test('daily quota failure preserves prior work and waiting dependents across reopen with no new requests',async t=>{
  let calls=0;const h=await workflowHarness(()=>{if(++calls===1)return generated('已保存的大纲');throw new AssistantFault('provider-quota-daily','每日请求配额已耗尽','unavailable','stop');});t.after(h.stop);
  await h.plan([workflowTask('outline'),workflowTask('writer',['outline']),workflowTask('review',['writer'])]);await h.dispatch('ai.collaboration.start@2');const failed=await h.wait(state=>Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'));
  const [outline,writer,review]=failed.graph.cards;assert.equal(failed.run!.tasks[outline!.id]!.outputs.length,1);assert.equal(failed.run!.tasks[writer!.id]!.outputs.length,0);assert.equal(failed.run!.tasks[review!.id]!.status,'waiting');assert.match(projectExecution(failed,writer!.sessionId).label,/每日额度已用尽/u);assert.equal(calls,2);
  await h.reopen();assert.equal(calls,2);assert.match(projectExecution(await h.state(),writer!.sessionId).label,/每日额度已用尽/u);
  const old=new AssistantFault('provider-http-429','原错误','transient','retry-read').failure;assert(isDailyProviderQuota(old,daily));assert(!isDailyProviderQuota(old,'Requests per minute limit exceeded'));assert(!isDailyProviderQuota(undefined,daily));
});

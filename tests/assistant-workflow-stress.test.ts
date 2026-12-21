import assert from 'node:assert/strict';
import test from 'node:test';
import { bookBytes,createStressFixture,dispatch,openBook,refOf,state,stop,stressKernel,StressOracle,verifyStressCompletion,waitState } from '../scripts/lib/assistant-workflow-stress.ts';
import type { CollaborationPolicyView } from '../src/protocols/ai-collaboration-execution.ts';

const fixturePromise=createStressFixture({lanes:1,backgroundNodes:100,ordinaryLinks:100,largeCharacters:10000});

test('complex native workflow holds in-flight results, reloads, retries two failures, and publishes every latest artifact once',{timeout:180000},async()=>{
  const fixture=await fixturePromise;let release!:()=>void,entered=false;const gate=new Promise<void>(r=>{release=r;});
  const oracle=new StressOracle(fixture.specs,{failOnce:'X02',malformedOnce:'X04',gate:async call=>{if(call.ref==='L00S2'&&call.ordinal===1){entered=true;await gate;}}});
  const kernel=await stressKernel(oracle);
  try{
    await openBook(kernel,fixture.book);await dispatch(kernel,'ai.collaboration.start@1');await waitState(kernel,()=>entered);
    const running=await state(kernel);await dispatch(kernel,'ai.collaboration.control@1',{runId:running.run!.id,action:'pause'});release();
    await waitState(kernel,s=>oracle.active===0&&Object.values(s.run!.tasks).filter(t=>t.status==='running').every(t=>!!t.delivery));
    const heldCalls=oracle.calls.length,checkpoint=await bookBytes(kernel);await openBook(kernel,checkpoint);
    await waitState(kernel,s=>s.run?.paused===true);assert.equal(oracle.calls.length,heldCalls,'Reopening replayed a model request');
    await dispatch(kernel,'ai.collaboration.control@1',{runId:running.run!.id,action:'resume'});
    const retried:string[]=[];
    for(let fault=0;fault<2;fault++){
      const failed=await waitState(kernel,s=>Object.values(s.run!.tasks).some(t=>t.status==='failed'));
      const task=Object.values(failed.run!.tasks).find(t=>t.status==='failed')!,card=failed.graph.cards.find(c=>c.id===task.cardId)!;retried.push(refOf(card));
      assert.equal(task.outputs.length,0,'A failed response published partial outputs');
      await dispatch(kernel,'ai.collaboration.retry@1',{runId:failed.run!.id,cardId:task.cardId});
    }
    await waitState(kernel,s=>s.run?.state==='completed');assert.deepEqual(retried.sort(),['X02','X04']);
    const report=await verifyStressCompletion(kernel,fixture,oracle);assert.equal(report.outputs,120);assert.equal(oracle.calls.length,66);
    const saved=await bookBytes(kernel),completed=(await state(kernel)).run;await openBook(kernel,saved);assert.deepEqual((await state(kernel)).run,completed);
    const first=completed!.graph.cards[0]!,attempt=completed!.tasks[first.id]!.attempt;await dispatch(kernel,'ai.collaboration.finish@1',{runId:completed!.id,cardId:first.id,attempt});assert.equal(oracle.calls.length,66);
  }finally{release();await stop(kernel);}
});

test('complex sibling output conflicts and cyclic dependency plans fail before any model call',{timeout:30000},async()=>{
  const fixture=await fixturePromise,oracle=new StressOracle(fixture.specs),kernel=await stressKernel(oracle);
  try{
    await openBook(kernel,fixture.book);const s=await state(kernel),a=s.graph.cards[2]!,b=s.graph.cards[3]!;
    await dispatch(kernel,'ai.collaboration.save@1',{expectedRevision:s.graph.revision,card:{...b,outputNodeIds:a.outputNodeIds}});
    await assert.rejects(dispatch(kernel,'ai.collaboration.start@1'),/并行|同一|冲突/u);assert.equal(oracle.calls.length,0);assert.equal((await state(kernel)).run,undefined);
    await openBook(kernel,fixture.book);const current=await state(kernel);
    await assert.rejects(dispatch(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:current.graph.revision,concurrency:8,tasks:current.graph.cards.slice(0,2).map((c,i)=>({...c,ref:'cycle'+i,upstreamRefs:['cycle'+(1-i)],loop:undefined,sequence:undefined,objectBindings:undefined,outputNodeIds:undefined}))}),/循环/u);
    assert.equal(oracle.calls.length,0);assert.deepEqual((await state(kernel)).graph,current.graph,'Rejected topology changed native task configuration');
  }finally{await stop(kernel);}
});

test('budget exhaustion in a complex graph blocks admission and retains the published ancestor',{timeout:30000},async()=>{
  const fixture=await fixturePromise,oracle=new StressOracle(fixture.specs),kernel=await stressKernel(oracle);
  try{
    await openBook(kernel,fixture.book);const p=await kernel.router.ask<CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test');
    await dispatch(kernel,'ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,policy:{...p.policy,maxRequests:1}});await dispatch(kernel,'ai.collaboration.start@1');
    const s=await waitState(kernel,s=>Object.values(s.run!.tasks).some(t=>t.status==='failed'));assert.equal(oracle.calls.length,1);assert.equal(s.run!.tasks[s.graph.cards[0]!.id]!.status,'published');assert(Object.values(s.run!.tasks).some(t=>/预算/u.test(t.error??'')));
    await dispatch(kernel,'ai.collaboration.control@1',{runId:s.run!.id,action:'cancel'});assert.equal((await state(kernel)).run!.state,'cancelled');assert.equal(oracle.calls.length,1);
  }finally{await stop(kernel);}
});

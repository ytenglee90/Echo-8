import assert from 'node:assert/strict';
import {StressOracle,stressKernel,dispatch,state,stop,bookBytes,openBook,verifyStressCompletion,refOf,type StressFixture,type StressCall} from './assistant-workflow-stress.ts';
import type {CollaborationState} from '../../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../../src/protocols/ai-collaboration-execution.ts';

const delay=(ms=10)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export async function verifyWorkflowLifecycle(fixture:StressFixture,log:(value:unknown)=>void=()=>undefined){
 const phases=['inner-review','outer-review','partial-sequence','in-flight-save'] as const;
 let release:()=>void=()=>undefined,entered:StressCall|undefined,phase=0;
 const oracle=new StressOracle(fixture.specs,{delayMs:1,failOnce:'X02',malformedOnce:'X04',gate:async call=>{
   const match=phase===0?call.ref==='L00S4'&&call.ordinal===1:phase===1?call.ref==='L00S8'&&call.ordinal===1:phase===2?call.ref==='L00S9'&&call.item===1:phase===3?call.ref==='X19'&&call.item===1:false;
   if(!match)return;entered=call;await new Promise<void>(resolve=>{release=resolve;});
 }});
 let kernel=await stressKernel(oracle);const checkpoints:unknown[]=[],retried:string[]=[];
 const wait=async(predicate:(s:CollaborationState)=>boolean)=>{const end=Date.now()+180000;while(Date.now()<end){const s=await state(kernel);if(predicate(s))return s;await delay();}throw new Error('Lifecycle timeout at '+phases[phase]);};
 const reopen=async(bytes:Uint8Array)=>{const previous=kernel;const closing=stop(previous);release();await closing;kernel=await stressKernel(oracle);await openBook(kernel,bytes);await wait(s=>s.run?.state!=='running'||!!s.run.paused);};
 try{
   await openBook(kernel,fixture.book);await dispatch(kernel,'ai.collaboration.start@1');
   for(phase=0;phase<phases.length;phase++){
     entered=undefined;
     while(!entered){const at=await wait(s=>!!entered||Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));for(const task of Object.values(at.run!.tasks).filter(t=>t.status==='failed')){const ref=refOf(at.graph.cards.find(c=>c.id===task.cardId)!);assert(['X02','X04'].includes(ref),'Unexpected failure: '+task.error);assert(!retried.includes(ref),'Failure repeated: '+ref);assert.equal(task.outputs.length,0);retried.push(ref);await dispatch(kernel,'ai.collaboration.retry@1',{runId:at.run!.id,cardId:task.cardId});}}
     const current=await state(kernel),call=entered as StressCall|undefined;assert(call);
     await dispatch(kernel,'ai.collaboration.control@1',{runId:current.run!.id,action:'pause'});
     if(phase<3){release();await wait(s=>oracle.active===0&&Object.values(s.run!.tasks).filter(t=>t.status==='running').every(t=>!!t.delivery));}
     else call.injected='interrupted-save';
     const held=await state(kernel),count=oracle.calls.length,bytes=await bookBytes(kernel);
     const sequential=held.run!.tasks[held.graph.cards.find(c=>refOf(c)===call.ref)!.id]!.sequence;
     if(phase>=2)assert.equal(sequential?.completed.length,1,'First sequential output was not preserved');
     await reopen(bytes);await delay(30);assert.equal(oracle.calls.length,count,'Opening replayed a model request');
     const recovered=await state(kernel);assert(recovered.run!.paused);assert.deepEqual(recovered.run!.graph,held.run!.graph);
     const snapshot={phase:phases[phase],calls:count,bytes:bytes.length,held:phase<3,partialItems:sequential?.completed.length??0};checkpoints.push(snapshot);log(snapshot);
     if(phase===3){const task=recovered.run!.tasks[recovered.graph.cards.find(c=>refOf(c)==='X19')!.id]!;assert.equal(task.status,'failed');assert.equal(task.sequence?.completed.length,1);await dispatch(kernel,'ai.collaboration.retry@1',{runId:recovered.run!.id,cardId:task.cardId});}
     else await dispatch(kernel,'ai.collaboration.control@1',{runId:recovered.run!.id,action:'resume'});
   }
   const end=Date.now()+180000;
   while(Date.now()<end){const s=await state(kernel);if(s.run?.state==='completed')break;for(const task of Object.values(s.run!.tasks).filter(t=>t.status==='failed')){const ref=refOf(s.graph.cards.find(c=>c.id===task.cardId)!);assert(['X02','X04'].includes(ref),'Unexpected failure: '+task.error);assert(!retried.includes(ref),'Failure repeated: '+ref);assert.equal(task.outputs.length,0);retried.push(ref);await dispatch(kernel,'ai.collaboration.retry@1',{runId:s.run!.id,cardId:task.cardId});}await delay();}
   const report=await verifyStressCompletion(kernel,fixture,oracle);assert.deepEqual(retried.sort(),['X02','X04']);
   const bytes=await bookBytes(kernel),before=(await state(kernel)).run;await reopen(bytes);assert.deepEqual((await state(kernel)).run,before);
   return {report,calls:oracle.calls,checkpoints,retried,book:bytes};
 }finally{release();await stop(kernel);}
}

export async function verifyWorkflowCancellation(fixture:StressFixture){
 let release:()=>void=()=>undefined,entered=false;
 const oracle=new StressOracle(fixture.specs,{delayMs:1,gate:async call=>{if(call.ref==='L00S9'&&call.item===1){entered=true;await new Promise<void>(resolve=>{release=resolve;});}}});
 let kernel=await stressKernel(oracle);
 try{
   await openBook(kernel,fixture.book);await dispatch(kernel,'ai.collaboration.start@1');
   const end=Date.now()+180000;while(!entered&&Date.now()<end)await delay();assert(entered);
   const before=await state(kernel);await dispatch(kernel,'ai.collaboration.control@1',{runId:before.run!.id,action:'cancel'});const cancelled=await state(kernel),count=oracle.calls.length;
   release();while(oracle.active)await delay();await delay(30);assert.deepEqual((await state(kernel)).run,cancelled.run,'Late result changed cancelled tasks');assert.equal(oracle.calls.length,count);
   const card=cancelled.graph.cards.find(c=>refOf(c)==='L00S9')!,task=cancelled.run!.tasks[card.id]!;assert.equal(task.sequence?.completed.length,1);
   const bytes=await bookBytes(kernel);await stop(kernel);kernel=await stressKernel(oracle);await openBook(kernel,bytes);await delay(30);assert.equal(oracle.calls.length,count);assert.equal((await state(kernel)).run!.state,'cancelled');
   await assert.rejects(dispatch(kernel,'ai.collaboration.control@1',{runId:before.run!.id,action:'resume'}),/结束|失效/u);await assert.rejects(dispatch(kernel,'ai.collaboration.retry@1',{runId:before.run!.id,cardId:card.id}),/结束|失效/u);
   const ledger=(await kernel.router.ask<CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test')).ledger!;assert.equal(ledger.pending.length,0);assert.equal(ledger.reservedTokens,0);
   return {cards:fixture.specs.length,calls:count,partialItems:task.sequence!.completed.length,cancelled:true,reopened:true,ledger,book:bytes};
 }finally{release();await stop(kernel);}
}

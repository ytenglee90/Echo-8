/** Seeded synthetic fault injection and wall-clock soak through production commands, journals and .e8 files. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {workflowHarness,workflowTask as task,generated} from '../tests/helpers/workflow-harness.ts';
import type {CollaborationPolicyView,CollaborationRequestReceipt} from '../src/protocols/ai-collaboration-execution.ts';
import type {WorkflowImpact} from '../src/protocols/assistant-diagnostics.ts';
import {assertCollaborationLoopRun} from '../src/protocols/ai-collaboration-loop.ts';
import {AssistantFault} from '../src/protocols/assistant-fault.ts';
const option=(name:string,fallback:string)=>process.argv.find(v=>v.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const directory=resolve(option('output','artifacts/four-layer-reliability')),cards=Number(option('cards','80')),seeds=Number(option('seeds','36')),minutes=Number(option('minutes','15'));
assert(Number.isInteger(cards)&&cards>=32&&cards<=100&&Number.isInteger(seeds)&&seeds>=6&&seeds<=200&&minutes>=0&&minutes<=120);
await mkdir(directory,{recursive:true});
const started=Date.now(),results:Array<Record<string,unknown>>=[],soak:Array<Record<string,unknown>>=[],report={version:1,mode:'synthetic-provider-labelled-local-faults',cards,seeds,requestedMinutes:minutes,startedAt:new Date().toISOString(),results,soak,passed:false};
const save=()=>writeFile(join(directory,'report.json'),JSON.stringify({...report,elapsedMs:Date.now()-started},null,2));
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
function random(seed:number){let n=seed>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
async function policy(h:Awaited<ReturnType<typeof workflowHarness>>,maxRequests=2000){const p=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,policy:{version:1,maxRequests,maxTokens:20000000,maxRetries:10}});}
try{
 for(let seed=1;seed<=seeds;seed++){
  const rng=random(seed),kind=['network','source-edit','close-in-flight','duplicate-receipt','manual-revision','staged-pause'][(seed-1)%6]!,faultCode=seed%12===1?'provider-http-503':'provider-network-unavailable',begin=Date.now();let first=true,release=()=>{},fixed=false;
  const h=await workflowHarness(async request=>{await wait(Math.floor(rng()*12));if(first&&request.messages.some(m=>m.content.startsWith('任务要求：\nCASE=draft'))){first=false;if(kind==='network')throw new AssistantFault(faultCode,'Injected synthetic transport fault','transient','stop');if(['source-edit','close-in-flight','staged-pause'].includes(kind))await new Promise<void>(r=>{release=r;});}return generated(fixed?'CURRENT_REPAIRED':'MODEL_RESULT');});
  try{
   const source=await h.dispatch<{id:string}>('node.create',{title:'合成资料',body:'SOURCE_V1'});await h.plan([{...task('draft'),inputNodeIds:[source.id]},task('dependent',['draft']),task('independent')]);await policy(h);await h.dispatch('ai.collaboration.start@1');
   if(['source-edit','close-in-flight','staged-pause'].includes(kind)){
    let current=await h.wait(s=>!!s.run?.tasks[s.graph.cards[0]!.id]?.lease?.started&&!first);const draft=current.run!.tasks[current.graph.cards[0]!.id]!;
    if(kind==='source-edit'){await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:9,insert:'SOURCE_V2',expectedRevision:1});await h.dispatch('ai.collaboration.validate@1',{runId:current.run!.id});release();current=await h.wait(s=>!!s.run?.tasks[draft.cardId]?.stale);assert.deepEqual(current.run!.tasks[draft.cardId]!.outputs,[]);await h.reopen();fixed=true;await h.dispatch('ai.collaboration.rerunAffected@1',{runId:current.run!.id});}
    else if(kind==='close-in-flight'){const old=current.run!.id;await h.reopen(release);await wait(20);current=await h.state();assert.equal(current.run!.id,old);assert.equal(current.run!.tasks[draft.cardId]!.outputs.length,0);fixed=true;await h.dispatch('ai.collaboration.retry@1',{runId:old,cardId:draft.cardId});}
    else{await Promise.all([h.dispatch('ai.collaboration.stage@1',{runId:current.run!.id,cardId:draft.cardId,attempt:draft.attempt,leaseId:draft.lease!.id,bodies:['INJECTED_STAGED_CANDIDATE'],provider:'synthetic',model:'synthetic'}),h.dispatch('ai.collaboration.control@1',{runId:current.run!.id,action:'pause'})]);release();await h.wait(s=>!!s.run?.paused&&!!s.run.tasks[draft.cardId]?.delivery);const before=h.requests.length;await h.reopen();current=await h.state();assert(current.run!.tasks[draft.cardId]!.delivery);await h.dispatch('ai.collaboration.control@1',{runId:current.run!.id,action:'resume'});await h.wait(s=>s.run?.state==='completed');assert(h.requests.length<=before+2);const out=(await h.state()).run!.tasks[draft.cardId]!.outputs[0]!;assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:100})).text,'INJECTED_STAGED_CANDIDATE');}
   }
   if(kind==='network'){const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed')),draft=failed.run!.tasks[failed.graph.cards[0]!.id]!;assert.equal(draft.failure?.code,faultCode);const count=h.requests.length;await h.reopen();assert.equal(h.requests.length,count);await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:draft.cardId});}
   let done=await h.wait(s=>s.run?.state==='completed');assertCollaborationLoopRun(done.run!);
   if(kind==='duplicate-receipt'){
    const before=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!,identity=(await h.ask<{identity:{version:1;epoch:number}}>('system.document.revision')).identity,receipts=Object.entries(h.kernel.store.snapshot().document.namespaces.aiCollaboration!).filter(([k])=>k.startsWith('request:')).map(([,v])=>v as CollaborationRequestReceipt);
    for(const receipt of receipts.sort(()=>rng()-.5)){const input={version:2,runId:receipt.runId,cardId:receipt.cardId,attempt:receipt.attempt,leaseId:receipt.leaseId,requestId:receipt.id,identity,tokens:receipt.tokens,estimated:receipt.estimated,provider:receipt.provider,model:receipt.model};await h.dispatch('ai.collaboration.request.settle@2',input);await h.dispatch('ai.collaboration.request.settle@2',input);}
    assert.deepEqual((await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger,before);
   }
   if(kind==='manual-revision'){
    const independent=structuredClone(done.run!.tasks[done.graph.cards[2]!.id]),draft=done.graph.cards[0]!,out=done.run!.tasks[draft.id]!.outputs[0]!;await h.dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:draft.id,mode:'edit',targetId:out.id});await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:'MANUAL_CURRENT',expectedRevision:out.revision});await h.reopen();const impact=await h.ask<WorkflowImpact>('ai.workflow.impact@1',{cardId:draft.id});assert.deepEqual(impact.cards.map(c=>c.action),['adopt','rerun','keep']);await h.dispatch('ai.workflow.continue@2',{runId:done.run!.id,cardId:draft.id,adopt:true,preview:impact.revision});done=await h.wait(s=>s.run?.state==='completed');assert.deepEqual(done.run!.tasks[done.graph.cards[2]!.id],independent);
   }
   const ledger=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;assert.equal(ledger.reservedTokens,0);assert.equal(ledger.pending.length,0);assert(ledger.requests>=3);const blob=await h.book();assert(blob.size>0);results.push({seed,kind,...kind==='network'?{faultCode}:{},passed:true,requests:ledger.requests,usedTokens:ledger.usedTokens,bookBytes:blob.size,ms:Date.now()-begin});
  }finally{release();await h.stop();}
  await save();if(seed%6===0)console.log(JSON.stringify({faultSeedsCompleted:seed,total:seeds}));
 }
 const deadline=Date.now()+minutes*60000;let iteration=0;
 do{
  iteration++;const counts=new Map<string,number>(),begin=Date.now(),h=await workflowHarness(request=>{const name=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.match(/CASE=([^\n]+)/u)![1]!,count=(counts.get(name)??0)+1;counts.set(name,count);return generated(name==='review'?JSON.stringify({outputs:[{body:'第'+count+'轮检查'}],loopVerdict:{version:1,passed:count===10,feedback:count===10?'':'合成验收要求完成下一轮'}}):name+' · '+count);});
  try{const tasks=[task('entry'),{...task('review',['entry']),loop:{version:2 as const,entryId:'entry',criteriaSource:'skills' as const,maxRounds:10}},...Array.from({length:cards-2},(_,i)=>task('card-'+i,i<8?[]:i%4===0?['review']:['card-'+(i-8)]))];await h.plan(tasks,8);await policy(h);await h.dispatch('ai.collaboration.start@1');let done=await h.wait(s=>s.run?.state==='completed',120000);assert.equal(done.graph.cards.length,cards);assert.equal(done.run!.loops![done.graph.cards[1]!.id]!.round,10);assertCollaborationLoopRun(done.run!);const before=h.requests.length,ledger=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;assert.equal(ledger.reservedTokens,0);const blob=await h.book(),hash=createHash('sha256').update(new Uint8Array(await blob.arrayBuffer())).digest('hex');await h.reopen();done=await h.state();assert.equal(h.requests.length,before);assert.equal(done.run!.state,'completed');assert.equal((await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!.requests,ledger.requests);soak.push({iteration,cards,rounds:10,requests:before,ms:Date.now()-begin,bytes:blob.size,sha256:hash});if(iteration===1)await writeFile(join(directory,cards+'-card-10-round-completed.e8'),new Uint8Array(await blob.arrayBuffer()));}
  finally{await h.stop();}
  await save();console.log(JSON.stringify({soakIteration:iteration,elapsedMs:Date.now()-started,last:soak.at(-1)}));
 }while(Date.now()<deadline);
 report.passed=true;
}catch(error){Object.assign(report,{error:error instanceof Error?error.stack:String(error)});process.exitCode=1;}
finally{Object.assign(report,{finishedAt:new Date().toISOString()});await save();console.log(JSON.stringify({passed:report.passed,faultSeeds:results.length,soakIterations:soak.length,elapsedMs:Date.now()-started,output:directory}));}

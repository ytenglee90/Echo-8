/** Wall-clock soak: one live kernel across document replacement, with periodic full host recreation. */
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {workflowHarness,workflowTask as task,generated} from '../tests/helpers/workflow-harness.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import type {WorkflowVersionComparison} from '../src/protocols/assistant-diagnostics.ts';
import {assertCollaborationLoopRun} from '../src/protocols/ai-collaboration-loop.ts';
import {isWorkflowSourceArchive} from '../src/protocols/workflow-source-versions.ts';

const option=(name:string,fallback:string)=>process.argv.find(v=>v.startsWith('--'+name+'='))?.slice(name.length+3)??fallback;
const minutes=Number(option('minutes','180')),freshEvery=Number(option('fresh-every','10')),directory=resolve(option('output','artifacts/three-gaps-soak')),cards=100;
assert(Number.isInteger(minutes)&&minutes>=0&&minutes<=360&&Number.isInteger(freshEvery)&&freshEvery>=1&&freshEvery<=20);await mkdir(directory,{recursive:true});
const sourceFiles=[...(await readdir('src',{recursive:true})).filter(file=>/\.tsx?$/u.test(file)).map(file=>'src/'+file.replaceAll('\\','/')),'tests/helpers/workflow-harness.ts','scripts/verify-workflow-soak.ts'].sort();
const sourceDigests:Record<string,string>={};for(const file of sourceFiles)sourceDigests[file]=createHash('sha256').update(await readFile(file)).digest('hex');
const started=Date.now(),iterations:Array<Record<string,unknown>>=[],report={version:1,mode:'synthetic-provider-continuous-kernel-and-periodic-fresh-host',requestedMinutes:minutes,freshEvery,cards,rounds:10,startedAt:new Date().toISOString(),sourceDigests,iterations,passed:false};
const save=()=>writeFile(join(directory,'report.json'),JSON.stringify({...report,elapsedMs:Date.now()-started},null,2));
const counts=new Map<string,number>();let baselineResources:number|undefined;
const h=await workflowHarness(request=>{const name=request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content.match(/CASE=([^\n]+)/u)![1]!,n=(counts.get(name)??0)+1;counts.set(name,n);return generated(name==='review'?JSON.stringify({outputs:[{body:'第'+n+'轮检查'}],loopVerdict:{version:1,passed:n===10,feedback:n===10?'':'按合成验收完成下一轮'}}):name+' · '+n);});
try{
 const sourceBody='持续验证的原版资料🧭。'.repeat(800),source=await h.dispatch<{id:string}>('node.create',{title:'持续运行的历史资料原件',body:sourceBody});
 await h.plan([task('entry'),{...task('review',['entry']),loop:{version:2,entryId:'entry',criteriaSource:'skills',maxRounds:10}},...Array.from({length:cards-2},(_,i)=>({...task('card-'+i,i<8?[]:i%4===0?['review']:['card-'+(i-8)]),...i===0?{inputNodeIds:[source.id]}:{}}))],8);
 const policy=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:policy.revision,policy:{version:1,maxRequests:2000,maxTokens:20000000,maxRetries:10}});
 const baseline=await h.book(),deadline=Date.now()+minutes*60000;
 do{
  const iteration=iterations.length+1,begin=Date.now();if(iteration>1)await h.dispatch('system.document.replace',await parseProject(baseline));counts.clear();h.requests.length=0;
  await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed',180000);assertCollaborationLoopRun(done.run!);assert.equal(done.graph.cards.length,cards);assert.equal(done.run!.loops![done.graph.cards[1]!.id]!.round,10);assert.equal(h.requests.length,118);
  const frozenLedger=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;assert.equal(frozenLedger.pending.length,0);assert.equal(frozenLedger.reservedTokens,0);assert.equal(frozenLedger.requests,118);
  const materialCard=done.graph.cards.find(c=>c.inputNodeIds.includes(source.id))!,query={runId:done.run!.id,cardId:materialCard.id,inputId:source.id,start:8185,length:100};
  let compared=await h.ask<WorkflowVersionComparison>('ai.workflow.compare@1',query);assert.equal(compared.input?.text,sourceBody.slice(8185,8285));assert(compared.input.retained);
  await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:sourceBody.length,insert:'改后的资料不得冒充已采用版本',expectedRevision:1});
  await h.dispatch('ai.collaboration.validate@1',{runId:done.run!.id});
  const book=await h.book(),project=await parseProject(book),snapshotEntries=Object.entries(project.document.namespaces.aiCollaboration!).filter(([key])=>key.startsWith('source-version:'));assert(snapshotEntries.length>=100);assert(snapshotEntries.every(([,value])=>isWorkflowSourceArchive(value)));
  if(iteration%freshEvery===0)await h.reopen();else{await h.dispatch('system.document.replace',project);const identity=await h.ask<{identity:{epoch:number}}>('system.document.revision');await h.dispatch('ai.collaboration.recover@2',{epoch:identity.identity.epoch});}
  const recovered=await h.state(),restoredLedger=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;assert.equal(recovered.run?.state,'running');assert.equal(recovered.run?.paused,true);assert.deepEqual(recovered.run!.tasks[materialCard.id]!.outputs,done.run!.tasks[materialCard.id]!.outputs);assert.equal(h.requests.length,118);for(const field of ['requests','usedTokens','reservedTokens','pending','policy','runId'] as const)assert.deepEqual(restoredLedger[field],frozenLedger[field]);assert(restoredLedger.traceCount>=frozenLedger.traceCount);
  compared=await h.ask('ai.workflow.compare@1',query);assert.equal(compared.input?.text,sourceBody.slice(8185,8285));assert(compared.input.retained);
  await new Promise(r=>setTimeout(r,1100));const tasks=h.kernel.tasks.snapshot(),resources=h.kernel.resources.count();assert.equal(tasks.active,0);assert.equal(tasks.queued,0);assert.equal(tasks.paused,0);if(baselineResources===undefined)baselineResources=resources;assert(resources<=baselineResources+4,'resource ownership grew beyond the idle allowance');
  const memory=process.memoryUsage(),digest=createHash('sha256').update(new Uint8Array(await book.arrayBuffer())).digest('hex');iterations.push({iteration,ms:Date.now()-begin,requests:118,bookBytes:book.size,archiveAttempts:snapshotEntries.length,fullHostRecreated:iteration%freshEvery===0,activeTasks:tasks.active,queuedTasks:tasks.queued,resources,rss:memory.rss,heapUsed:memory.heapUsed,sha256:digest});
  if(iteration===1||iteration%freshEvery===0)await writeFile(join(directory,'last-completed.e8'),new Uint8Array(await book.arrayBuffer()));await save();console.log(JSON.stringify({iteration,elapsedMs:Date.now()-started,last:iterations.at(-1)}));
 }while(Date.now()<deadline);
 report.passed=true;
}catch(error){Object.assign(report,{error:error instanceof Error?error.stack:String(error)});process.exitCode=1;}
finally{await h.stop();const closedResources=h.kernel.resources.count(),sourceUnchanged=(await Promise.all(sourceFiles.map(async file=>createHash('sha256').update(await readFile(file)).digest('hex')===sourceDigests[file]))).every(Boolean);if(closedResources!==0||!sourceUnchanged){report.passed=false;process.exitCode=1;}Object.assign(report,{finishedAt:new Date().toISOString(),closedResources,sourceUnchanged});await save();console.log(JSON.stringify({passed:report.passed,iterations:iterations.length,elapsedMs:Date.now()-started,closedResources,sourceUnchanged,directory}));}

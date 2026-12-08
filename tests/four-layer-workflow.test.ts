import assert from 'node:assert/strict';
import test from 'node:test';
import {workflowHarness,workflowTask as task,generated} from './helpers/workflow-harness.ts';
import {acceptanceFixture} from './helpers/acceptance-report.ts';
import {assertAcceptanceReport,isSkillAcceptanceContract,type SkillAcceptanceContract} from '../src/protocols/skill-acceptance.ts';
import type {WorkflowImpact,WorkflowRoute,WorkflowVersionComparison} from '../src/protocols/assistant-diagnostics.ts';
import type {CollaborationPolicyView} from '../src/protocols/ai-collaboration-execution.ts';
import {assertCollaborationLoopRun} from '../src/protocols/ai-collaboration-loop.ts';
import {isAssistantEnginePlan} from '../src/protocols/assistant-card-engine.ts';
import {BUILTIN_SKILLS} from '../src/plugins/ai-assistant/builtin-skills.ts';
import {migrateAssistantContext} from '../src/plugins/ai-assistant/engine/context-migration.ts';
import {executeScriptProgram} from '../src/services/skill-script-program.ts';
import {NetworkAdmissionQueue} from '../src/core/network-admission.ts';
import {AssistantFault} from '../src/protocols/assistant-fault.ts';
import {agentToolFailure} from '../src/plugins/ai-assistant/agent-failures.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';

const proof:SkillAcceptanceContract={version:1,materials:[{purpose:'current',binding:'current',minSources:1},{purpose:'comparison',binding:'connected',minSources:1}],checks:[{id:'number',requirement:'当前稿使用对照资料中的数量12。'},{id:'locked',requirement:'保留当前人工稿中的锁定句。'}]};
const own=(request:Parameters<typeof acceptanceFixture>[0])=>request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content;

test('versioned material and acceptance contracts reject unknown versions and unsupported bindings',()=>{
 assert(isSkillAcceptanceContract(proof));for(const value of [{...proof,version:2},{...proof,materials:[{purpose:'current',binding:'title-guess',minSources:1}]},{...proof,checks:[proof.checks[0],proof.checks[0]]}])assert(!isSkillAcceptanceContract(value));
 const sources=[{id:'draft',revision:2,text:'共有12件。灯给你留着。'}],checks=proof.checks.map(c=>({id:c.id,status:'pass',finding:'满足本项要求',change:'',evidence:[{sourceId:'draft',revision:2,quote:'共有12件'}]})),body=JSON.stringify({version:1,checks});
 assertAcceptanceReport(body,proof,sources,{passed:true});
 for(const mutate of [(v:typeof checks)=>v.slice(1),(v:typeof checks)=>v.map(c=>({...c,evidence:[]})),(v:typeof checks)=>v.map(c=>({...c,evidence:[{sourceId:'draft',revision:1,quote:'共有12件'}]})),(v:typeof checks)=>v.map(c=>({...c,evidence:[{sourceId:'draft',revision:2,quote:'不存在的引文'}]}))])assert.throws(()=>assertAcceptanceReport(JSON.stringify({version:1,checks:mutate(checks)}),proof,sources),AssistantFault);
 const unknown=JSON.stringify({version:1,checks:checks.map(c=>({...c,status:'undetermined',finding:'没有对照原件',change:'补充对照原件',evidence:[]}))});
 assertAcceptanceReport(unknown,proof,[],{passed:false,resolution:{status:'undetermined'}});assert.throws(()=>assertAcceptanceReport(unknown,proof,[],{passed:false}),/无法判断/u);
});

test('every shipped skill has four fixed, versioned exam cases including manual revision and insufficient evidence',()=>{
 for(const skill of BUILTIN_SKILLS){const file=skill.files.find(f=>f.path===skill.metadata['echo8-evaluation']);assert(file,skill.id);const exam=JSON.parse(file.text.split('<!-- echo8-evaluation -->\n')[1]!);assert.equal(exam.skillId,skill.id);assert.equal(exam.version,1);assert.deepEqual(exam.cases.map((c:{kind:string})=>c.kind),['correct','incorrect','insufficient','manual']);assert.deepEqual(exam.cases.map((c:{expected:string})=>c.expected),['pass','fail','undetermined','pass']);}
});

test('missing comparison is blocked before any model call; canvas connection supplies it and upstream waits remain explicit',async t=>{
 const h=await workflowHarness();t.after(h.stop);const selected=await h.skill('proof-required',proof);
 await h.plan([task('draft'),task('review',['draft'],[selected.id])]);const review=(await h.state()).graph.cards[1]!;
 await h.dispatch('ai.context.preview@1',{version:1,cardId:review.id});const report=await h.ask<{preview:{status:string;issues:Array<{code:string;severity:string}>}}>('ai.context.state@1',{cardId:review.id});assert.equal(report.preview.status,'blocked');assert(report.preview.issues.some(i=>i.code==='material-comparison'&&i.severity==='error'));assert(report.preview.issues.some(i=>i.code==='material-current'&&i.severity==='waiting'));
 await assert.rejects(h.dispatch('ai.collaboration.start@1'),/对照依据/u);assert.equal(h.requests.length,0);
 const source=await h.dispatch<{id:string}>('node.create',{title:'对照依据',body:'共有12件。'});await h.plan([task('draft'),{...task('review',['draft'],[selected.id]),inputNodeIds:[source.id]}]);
 await h.dispatch('ai.context.preview@1',{version:1,cardId:(await h.state()).graph.cards[1]!.id});const waiting=await h.ask<{preview:{status:string;issues:Array<{code:string}>}}>('ai.context.state@1',{cardId:(await h.state()).graph.cards[1]!.id});assert.equal(waiting.preview.status,'waiting');assert(!waiting.preview.issues.some(i=>i.code==='material-comparison'));assert.equal(h.requests.length,0);
});

for(const mode of ['pass','wrong-quote','undetermined'] as const)test(`evidence acceptance ${mode} checks sources, publishes once and never releases unknown work`,async t=>{
 const h=await workflowHarness(request=>{if(!own(request).includes('CASE=review'))return generated('共有12件。灯给你留着。');const status=mode==='undetermined'?'undetermined':'pass';let body=acceptanceFixture(request,status,'逐项检查当前稿',status==='pass'?'':'补充依据');if(mode==='wrong-quote'){const report=JSON.parse(body);report.checks[0].evidence[0].quote='没有这句话';body=JSON.stringify(report);}return generated(JSON.stringify({outputs:[{body}],loopVerdict:{version:1,passed:status==='pass',feedback:status==='pass'?'':'缺少原始对照',...status==='undetermined'?{resolution:{version:1,status:'undetermined'}}:{}}}));});t.after(h.stop);
 const selected=(await h.skill('proof-review',proof)).id;const source=await h.dispatch<{id:string}>('node.create',{title:'对照依据',body:'共有12件。灯给你留着。'});
 await h.plan([task('draft'),{...task('review',['draft'],[selected]),inputNodeIds:[source.id],loopEnabled:true,loop:{version:2,entryId:'draft',criteriaSource:'skills',maxRounds:3}},task('delivery',['review'])]);await h.dispatch('ai.collaboration.start@1');
 const s=await h.wait(s=>mode==='pass'?s.run?.state==='completed':Object.values(s.run?.tasks??{}).some(t=>t.status==='failed')),card=s.graph.cards.find(c=>c.name==='review')!,review=s.run!.tasks[card.id]!;
 if(mode==='pass'){assert.equal(h.requests.length,3);assert.equal(review.status,'published');}
 else{assert.equal(h.requests.length,mode==='wrong-quote'?3:2);assert.equal(s.run!.tasks[s.graph.cards[2]!.id]!.status,'waiting');assert.equal(review.failure?.code,mode==='wrong-quote'?'acceptance-evidence-invalid':'acceptance-undetermined');if(mode==='wrong-quote')assert.deepEqual(review.outputs,[]);else assert(review.outputs.length>0);}
});

test('editing an unpublished proof report cannot bypass evidence validation on publication',async t=>{
 const h=await workflowHarness(request=>generated(own(request).includes('CASE=review')?acceptanceFixture(request,'pass','符合当前要求'):'共有12件。'));t.after(h.stop);const selected=await h.skill('proof-publish',{...proof,materials:[proof.materials[0]!]});
 await h.plan([task('draft'),{...task('review',['draft'],[selected.id]),autoPublish:false},task('delivery',['review'])]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.tasks[s.graph.cards[1]!.id]?.status==='review'),review=s.run!.tasks[s.graph.cards[1]!.id]!,out=review.outputs[0]!;
 await h.dispatch('content.applyDelta',{nodeId:out.id,start:0,deleteCount:out.length,insert:'无证据通过',expectedRevision:out.revision});await assert.rejects(h.dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:review.cardId,attempt:review.attempt}),/证据验收/u);assert.equal(h.requests.length,2);assert.equal((await h.state()).run!.tasks[s.graph.cards[2]!.id]!.status,'waiting');
});

test('unchanged verified proof may publish after replacing its own source, while a changed report needs fresh evidence',async t=>{
 const h=await workflowHarness(request=>generated(acceptanceFixture(request,'pass','按实际稿件核对')));t.after(h.stop);const selected=await h.skill('in-place-proof',{version:1,materials:[{purpose:'current',binding:'connected',minSources:1}],checks:[{id:'draft',requirement:'以实际已读当前稿为依据。'}]}),source=await h.dispatch<{id:string}>('node.create',{title:'改为检查报告',body:'本次实际检查原文。'});
 await h.plan([{...task('review',[],[selected.id]),inputNodeIds:[source.id],outputNodeIds:[source.id],autoPublish:false}]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review'),review=s.run!.tasks[s.graph.cards[0]!.id]!;
 const original=await h.book(),unsupported=await parseProject(original),namespace=unsupported.document.namespaces.aiCollaboration!,key=Object.keys(namespace).find(k=>k.startsWith('acceptance-proof:'))!;namespace[key]={...(namespace[key] as object),version:99};await h.dispatch('system.document.replace',unsupported);await assert.rejects(h.dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:review.cardId,attempt:review.attempt}),/证据校验回执不兼容/u);assert.equal((h.kernel.store.snapshot().document.namespaces.aiCollaboration![key] as {version:number}).version,99);
 await h.dispatch('system.document.replace',await parseProject(original));await h.dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:review.cardId,attempt:review.attempt});assert.equal((await h.state()).run!.state,'completed');assert.equal(h.requests.length,1);
});

for(const sameError of [false,true])test(`configured repeated-error detection ${sameError?'stops exact recurring findings':'keeps distinct problems under the same requirement separate'}`,async t=>{
 let round=0;const h=await workflowHarness(request=>{if(!own(request).includes('CASE=review'))return generated(own(request).includes('CASE=entry')?'错误X · 当前稿 '+ ++round:'外部成果');const passed=!sameError&&round===3,body=JSON.parse(acceptanceFixture(request,passed?'pass':'fail',sameError?'相同的错误X':'本轮不同问题 '+round,'修正当前问题'));for(const check of body.checks)if(check.evidence[0])check.evidence[0].quote='错误X';return generated(JSON.stringify({outputs:[{body:JSON.stringify(body)}],loopVerdict:{version:1,passed,feedback:passed?'':'修正当前问题'}}));});t.after(h.stop);
 const selected=await h.skill('repeated-proof',{version:1,materials:[{purpose:'current',binding:'upstream',minSources:1}],checks:[{id:'rule',requirement:'检查本轮真实问题。'}]});await h.plan([task('entry'),{...task('review',['entry'],[selected.id]),loop:{version:2,entryId:'entry',criteriaSource:'skills',maxRounds:5}},task('outside',['review'])]);const policy=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:policy.revision,policy:{version:1,maxRequests:100,maxTokens:1000000,maxRetries:4,progressPolicy:{version:1,maxUnchangedRounds:0,maxRepeatedFindings:2}}});await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>sameError?s.run?.paused===true:s.run?.state==='completed');if(sameError){assert.equal(s.run!.tasks[s.graph.cards[1]!.id]!.failure?.code,'workflow-no-progress');assert.equal(round,2);}else{assert.equal(round,3);assert.equal(s.run!.state,'completed');}
});

test('impact preview matches adoption and rerun; stale preview cannot mutate the workflow and independent branch stays identical',async t=>{
 let calls=0;const h=await workflowHarness(()=>generated('稿件'+ ++calls));t.after(h.stop);await h.plan([task('draft'),task('downstream',['draft']),task('independent')]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),draft=done.graph.cards[0]!,independent=structuredClone(done.run!.tasks[done.graph.cards[2]!.id]),out=done.run!.tasks[draft.id]!.outputs[0]!;
 await h.dispatch('ai.workflow.takeover@1',{runId:done.run!.id,cardId:draft.id,mode:'edit',targetId:out.id});await h.dispatch('content.applyDelta',{nodeId:out.id,start:out.length,deleteCount:0,insert:'人工修订',expectedRevision:out.revision});
 const impact=await h.ask<WorkflowImpact>('ai.workflow.impact@1',{cardId:draft.id});assert.deepEqual(impact.cards.map(c=>c.action),['adopt','rerun','keep']);const count=calls;
 await h.dispatch('node.create',{title:'预览之后的修改',body:'这次修改使预览失效。'});await assert.rejects(h.dispatch('ai.workflow.continue@2',{runId:done.run!.id,cardId:draft.id,adopt:true,preview:impact.revision}),/预览已过期/u);assert.equal(calls,count);
 const fresh=await h.ask<WorkflowImpact>('ai.workflow.impact@1',{cardId:draft.id});await h.dispatch('ai.workflow.continue@2',{runId:done.run!.id,cardId:draft.id,adopt:true,preview:fresh.revision});const continued=await h.wait(s=>s.run?.state==='completed');assert.equal(calls,count+1);assert.deepEqual(continued.run!.tasks[done.graph.cards[2]!.id],independent);
});

test('version comparison pages exact original output and adopted source; a changed source cannot impersonate its historical version after reopen',async t=>{
 const original='采用来源'+('甲'.repeat(10000)),result='模型成果'+('乙'.repeat(10000)),h=await workflowHarness(()=>generated(result));t.after(h.stop);const source=await h.dispatch<{id:string}>('node.create',{title:'已采用原件',body:original});await h.plan([{...task('draft'),inputNodeIds:[source.id]}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed'),card=done.graph.cards[0]!,output=done.run!.tasks[card.id]!.outputs[0]!;
 let comparison=await h.ask<WorkflowVersionComparison>('ai.workflow.compare@1',{runId:done.run!.id,cardId:card.id,start:9000,length:2000});assert.equal(comparison.current?.text,result.slice(9000,11000));assert.equal(comparison.previous?.text,result.slice(9000,11000));assert.equal(comparison.input?.text,original.slice(9000,11000));
 await h.dispatch('content.applyDelta',{nodeId:source.id,start:0,deleteCount:original.length,insert:'当前来源已改',expectedRevision:1});await h.dispatch('content.applyDelta',{nodeId:output.id,start:0,deleteCount:result.length,insert:'当前人工稿',expectedRevision:output.revision});comparison=await h.ask('ai.workflow.compare@1',{runId:done.run!.id,cardId:card.id,length:100});assert.equal(comparison.current?.text,'当前人工稿');assert.equal(comparison.previous?.text,result.slice(0,100));assert.equal(comparison.input?.text,original.slice(0,100));assert.equal(comparison.inputs[0]!.status,'changed');
 await h.reopen();comparison=await h.ask('ai.workflow.compare@1',{runId:done.run!.id,cardId:card.id,length:100});assert.equal(comparison.previous?.text,result.slice(0,100));assert.equal(comparison.input?.text,original.slice(0,100));assert.equal(comparison.input?.retained,true);comparison=await h.ask('ai.workflow.compare@1',{runId:done.run!.id,cardId:card.id,start:8190,length:2000});assert.equal(comparison.input?.text,original.slice(8190,10190));
});

test('whole graph route identifies parallel waves, joins, loop return scope and blocked external descendants without model calls',async t=>{
 const h=await workflowHarness();t.after(h.stop);await h.plan([task('a'),task('b'),task('entry',['a','b']),{...task('review',['entry']),loop:{version:2,entryId:'entry',criteriaSource:'skills',maxRounds:5}},task('outside',['review']),task('later',['outside'])]);const s=await h.state(),route=await h.ask<WorkflowRoute>('ai.workflow.route@1');assert.deepEqual(route.stages.map(stage=>stage.length),[2,1,1,1,1]);assert(route.joins.includes(s.graph.cards[2]!.id));assert.deepEqual(new Set(route.loops[0]!.members),new Set([s.graph.cards[2]!.id,s.graph.cards[3]!.id]));assert.deepEqual(route.loops[0]!.blockedOutside,[s.graph.cards[4]!.id,s.graph.cards[5]!.id]);assert.equal(route.loops[0]!.entryId,s.graph.cards[2]!.id);assert.equal(h.requests.length,0);
});

test('configured unchanged-output detection pauses the second round, preserves ledger and survives save/reopen before explicit repair',async t=>{
 let fixed=false;const h=await workflowHarness(request=>generated(own(request).includes('CASE=review')?JSON.stringify({outputs:[{body:fixed?'检查通过':'重复错误'}],loopVerdict:{version:1,passed:fixed,feedback:fixed?'':'仍是同一错误'}}):fixed?'已修复':'始终相同的稿件'));t.after(h.stop);
 await h.plan([task('entry'),{...task('review',['entry']),loop:{version:2,entryId:'entry',criteriaSource:'skills',maxRounds:6}},task('outside',['review'])]);const policy=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:policy.revision,policy:{version:1,maxRequests:100,maxTokens:1000000,maxRetries:5,progressPolicy:{version:1,maxUnchangedRounds:2,maxRepeatedFindings:0}}});await h.dispatch('ai.collaboration.start@1');const held=await h.wait(s=>s.run?.paused===true),review=held.graph.cards[1]!,record=held.run!.loops![review.id]!;assert.equal(record.round,2);assert.equal(record.history.length,1);assert.equal(record.progress?.unchangedRounds,2);assert.equal(held.run!.tasks[review.id]!.failure?.code,'workflow-no-progress');assert.equal(h.requests.length,4);assertCollaborationLoopRun(held.run!);
 const before=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;await h.reopen();assert.equal(h.requests.length,4);assert.deepEqual((await h.state()).run!.loops,held.run!.loops);assert.equal((await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!.requests,before.requests);
 fixed=true;const entry=(await h.state()).run!.tasks[held.graph.cards[0]!.id]!.outputs[0]!;await h.dispatch('content.applyDelta',{nodeId:entry.id,start:0,deleteCount:entry.length,insert:'人工修复',expectedRevision:entry.revision});await h.dispatch('ai.collaboration.validate@1',{runId:held.run!.id});await h.dispatch('ai.collaboration.rerunAffected@1',{runId:held.run!.id});await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,7);assert((await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!.requests>before.requests);
});

test('JSON and text comparison use exact change ranges, field differences and versions while locked sentences remain checked',async()=>{
 const before='{"version":1,"revision":4,"count":12,"old":true}',after='{"revision":5,"version":1,"count":13,"new":true}',result=await executeScriptProgram({version:2,operation:'compare-text'},[before,after],{},new AbortController().signal) as {change:{before:{start:number;length:number};after:{start:number;length:number}};jsonDifference:{added:string[];removed:string[];changed:string[];versions:{before:{revision:number};after:{revision:number}}}};
 assert.deepEqual(result.jsonDifference.added,['new']);assert.deepEqual(result.jsonDifference.removed,['old']);assert.deepEqual(new Set(result.jsonDifference.changed),new Set(['revision','count']));assert.equal(result.jsonDifference.versions.before.revision,4);assert.equal(result.jsonDifference.versions.after.revision,5);const change=result.change;assert.equal(before.slice(0,change.before.start)+after.slice(change.after.start,change.after.start+change.after.length)+before.slice(change.before.start+change.before.length),after);
});

test('network admission reports actual capacity versus rate waits without emitting a request, and cancellation cleans the queue',async()=>{
 let now=0;const queue=new NetworkAdmissionQueue(()=>now),policy={maxConcurrent:1,maxRequestsPerMinute:1,timeoutMs:5000},controller=new AbortController();const release=await queue.acquire('model:generate',policy,controller.signal,()=>{}),waiting=queue.acquire('model:generate',policy,controller.signal,()=>{});assert.equal(queue.snapshot('model:generate',policy).queued,1);release();assert.equal(queue.snapshot('model:generate',policy).reason,'rate-limit');assert.equal(queue.snapshot('model:generate',policy).retryAt,60000);now=60001;queue.refresh('model:generate',policy);const second=await waiting;assert.equal(queue.snapshot('model:generate',policy).queued,0);const cancelled=new AbortController(),third=queue.acquire('model:generate',policy,cancelled.signal,()=>{});cancelled.abort();await assert.rejects(third);second();queue.clearOwner('model');assert.equal(queue.snapshot('model:generate',policy).active,0);
});

test('local fault codes survive wrapped errors and migration preserves unknown data while pausing old runs',()=>{
 const cause=new AssistantFault('source-revision-changed','arbitrary wording','stale-evidence','reobserve');assert.equal(agentToolFailure(new Error('wrapper',{cause}),'generation').failure.code,'source-revision-changed');
 const input={aiCollaboration:{'run:old':{version:1,state:'running',paused:false,unknown:{version:99,payload:'preserve'}},foreign:{version:88}}};const migrated=migrateAssistantContext(input);assert.equal((migrated.aiCollaboration!['run:old'] as {paused:boolean}).paused,true);assert.deepEqual((migrated.aiCollaboration!['run:old'] as {unknown:unknown}).unknown,input.aiCollaboration['run:old'].unknown);assert.deepEqual(migrated.aiCollaboration!.foreign,input.aiCollaboration.foreign);assert.equal(input.aiCollaboration['run:old'].paused,false);
 const invalid={version:1,scopeId:'scope',graphRevision:0,storageMode:'session',cards:[{cardId:'a',skills:[{id:'s',revision:1}],sources:[],groups:[],outputIds:[],acceptance:[{skillId:'s',contract:{...proof,version:99}}]}]};assert(!isAssistantEnginePlan(invalid));assert.equal(invalid.cards[0]!.acceptance[0]!.contract.version,99);
 assert(!isAssistantEnginePlan({...invalid,cards:[{...invalid.cards[0],acceptance:undefined,outputContracts:[{version:2,kind:'text',acceptance:proof}]}]}),'a frozen v2 output contract cannot silently omit its required acceptance projection');
});

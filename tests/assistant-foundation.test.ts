import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { agentToolFailure } from '../src/plugins/ai-assistant/agent-failures.ts';
import { readWorkflowModelCatalog,selectWorkflowModel } from '../src/plugins/ai-assistant/engine/model-admission.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { SkillScriptBatches } from '../src/plugins/ai-assistant/skill-script-batches.ts';
import { AIWorkflowBudget } from '../src/plugins/ai-assistant/workflow-budget.ts';
import { providerConfigurationFingerprint } from '../src/plugins/ai-provider/configuration-identity.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationPolicyView } from '../src/protocols/ai-collaboration-execution.ts';
import type { CollaborationPlan,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AIProviderProfile } from '../src/protocols/ai-provider-requests.ts';
import type { AIGenerateRequest,AIGenerateResult,AIProviderCatalog } from '../src/protocols/ai.ts';
import { DEFAULT_ASSISTANT_ATTEMPT_LIMITS,isAssistantAttemptLimits } from '../src/protocols/assistant-execution-limits.ts';
import { AssistantFault } from '../src/protocols/assistant-fault.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { isSkillBatchCheckpoints } from '../src/protocols/skill-batch-recovery.ts';
import type { SkillScriptArguments,SkillScriptProgram } from '../src/protocols/skill-scripts.ts';

const skill='builtin/chapter-fact-extractor',empty=JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]});
const modelCatalog=():AIProviderCatalog=>({activeId:'fixture',options:[{id:'fixture',label:'fixture',model:'fixture',platform:'openai-compatible',contextWindowTokens:32768,configured:true,canvasToolCallingSupported:true,configurationFingerprint:'sha256:'+'a'.repeat(64)}]});
const result=(text='成果'):AIGenerateResult=>({text,provider:'fixture',model:'fixture',finishReason:'stop'});
const task=(inputNodeIds:string[]=[],skillIds=['builtin/task-execution']):CollaborationPlan['tasks'][number]=>({ref:'a',name:'通用计算',instruction:'按当前资料完成本次任务',upstreamRefs:[],inputNodeIds,memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'deep',skillIds}});
const tool=(args:object,id='call'):AIGenerateResult=>({text:'',provider:'fixture',model:'fixture',toolCalls:[{id,name:'run_skill_script',arguments:JSON.stringify({id:skill,script:'propose-state',...args})}]});
const record=(id:string)=>({id,kind:'fact',expectedRevision:0,fields:{summary:'已核对 '+id,basis:'原文事实',sources:['fixture@1']}});
async function fixture(t:{after(fn:()=>Promise<void>):void},generate:(r:AIGenerateRequest)=>AIGenerateResult|Promise<AIGenerateResult>=()=>result(),catalog:(()=>AIProviderCatalog)|'absent'=modelCatalog){
 const requests:AIGenerateRequest[]=[];
 const provider={manifest:defineManifest('foundation-model','fixture',{providesCapabilities:['ai.generate@1',...catalog==='absent'?[]:['ai.provider.catalog@1']]}),start(c:PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async r=>{requests.push(r);return generate(r);}});if(catalog!=='absent')c.capabilities.provide({key:'ai.provider.catalog@1',invoke:catalog});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();
 t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const dispatch=<T=unknown>(name:string,payload?:unknown)=>kernel.router.dispatch<T>(name,payload,'core.test'),ask=<T=unknown>(name:string,payload?:unknown)=>kernel.router.ask<T>(name,payload,'core.test');
 const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<1000;i++){const s=await state();if(predicate(s))return s;await new Promise(r=>setTimeout(r,5));}assert.fail(JSON.stringify(await state()));};
 const plan=async(tasks=[task()])=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});
 const save=async()=>serializeProject(await ask<ProjectSource>('system.project.source'));
 return {kernel,requests,dispatch,ask,state,wait,plan,save};
}

test('an available catalog failure blocks preview and start before any model call',async t=>{
 const h=await fixture(t,()=>result(),()=>{throw Error('provider-internal-detail');});await h.plan();const card=(await h.state()).graph.cards[0]!;
 await h.dispatch('ai.context.preview@1',{version:1,cardId:card.id});const preview=await h.ask<{preview:{status:string;issues:{code:string;message:string}[]}}>('ai.context.state@1',{cardId:card.id});assert.equal(preview.preview.status,'blocked');assert(preview.preview.issues.some(i=>i.code==='model-catalog-unavailable'));assert(!JSON.stringify(preview).includes('provider-internal-detail'));
 await assert.rejects(h.dispatch('ai.collaboration.start@1'),/模型配置/u);assert.equal(h.requests.length,0);
});
test('catalog absence is explicit adapter compatibility, never a substitute for a failing catalog',async t=>{
 const h=await fixture(t,()=>result(),'absent');await h.plan();await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.state==='completed');assert.equal(s.run!.engine!.cards[0]!.modelAdmission!.mode,'adapter');assert.equal(h.requests.length,1);
});
test('malformed, ambiguous, unconfigured and missing models fail closed',async()=>{
 const read=(values:unknown[])=>readWorkflowModelCatalog({capabilities:testCapabilities({requestAll:async()=>values})} as unknown as PluginContext);
 for(const values of [[modelCatalog(),modelCatalog()],[{options:[null]}],[{options:[{...modelCatalog().options[0],configurationFingerprint:'bad'}]}]])await assert.rejects(read(values),AssistantFault);
 assert.throws(()=>selectWorkflowModel({activeId:'fixture',options:[{...modelCatalog().options[0]!,configured:false}]}),AssistantFault);assert.throws(()=>selectWorkflowModel(modelCatalog(),'gone'),AssistantFault);
});
test('transport configuration changes fence a returned candidate even when model name is unchanged',async t=>{
 const catalog=modelCatalog();const h=await fixture(t,()=>{catalog.options[0]!.configurationFingerprint='sha256:'+'b'.repeat(64);return result('不得发布的旧配置候选');},()=>catalog);
 await h.plan();await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed')),current=Object.values(s.run!.tasks)[0]!;assert.equal(h.requests.length,1);assert.deepEqual(current.outputs,[]);assert.equal(current.failure?.code,'model-binding-changed');assert.equal(current.failure?.category,'stale-evidence');
});
test('configuration identity excludes credentials, personal labels and persistence choices',async()=>{
 const p:AIProviderProfile={id:'fixture',label:'模型',platform:'openai-compatible',endpoint:'https://example.invalid/v1',model:'m',authentication:'bearer',apiStyle:'openai'};
 const fingerprint=await providerConfigurationFingerprint(p);assert.match(fingerprint,/^sha256:[a-f0-9]{64}$/u);assert.equal(await providerConfigurationFingerprint({...p,label:'改名',secretPersistence:'session-only'}),fingerprint);assert.notEqual(await providerConfigurationFingerprint({...p,endpoint:'https://other.invalid'}),fingerprint);assert.notEqual(await providerConfigurationFingerprint({...p,reasoningMode:'disabled'}),fingerprint);
});
test('32 fragments plus begin and finish use the common tool budget and remain traceable after reopen',async t=>{
 let step=0,id='';const h=await fixture(t,r=>{const receipts=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));id=receipts.find(m=>m.batch?.id)?.batch.id??id;
 if(step===0){step=1;return tool({text:empty,parameters:{expectedRevision:0,operationId:'all-32',changes:[]},batch:{version:1,action:'begin'}});}
 const calls=[];while(step<=32&&calls.length<4){const n=step++;calls.push(tool({batch:{version:1,action:'append',id,partId:'p'+n},parameters:{changes:[record('r'+n)]}},'part-'+n).toolCalls![0]!);}
 if(calls.length)return {...result(''),toolCalls:calls,finishReason:'tool-calls'};
 return tool({batch:{version:1,action:'finish',id},outputPath:['candidate']});
 });const admitted=await h.dispatch<{id:string}>('node.create',{title:'本轮计算原件',body:empty});await h.plan([task([admitted.id],[skill])]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.state==='completed'||Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));assert.equal(s.run!.state,'completed',JSON.stringify(s.run!.tasks));const current=Object.values(s.run!.tasks)[0]!,out=current.outputs[0]!;
 const body=JSON.parse((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.equal(body.records.length,32);assert.equal(body.revision,1);assert.equal(body.operations.length,1);
 const trace=await h.ask<{task:{operationTotal:number}}>('ai.collaboration.trace@1',{runId:s.run!.id,cardId:current.cardId});assert.equal(trace.task.operationTotal,34);const before=h.requests.length;await h.dispatch('system.document.replace',await parseProject(await h.save()));assert.equal(h.requests.length,before);
});
test('attempt limits have a coherent minimum and a shared absolute deadline',()=>{
 assert(isAssistantAttemptLimits(DEFAULT_ASSISTANT_ATTEMPT_LIMITS));for(const maxToolCalls of [0,32,35,257])assert(!isAssistantAttemptLimits({...DEFAULT_ASSISTANT_ATTEMPT_LIMITS,maxToolCalls}));for(const timeoutMs of [0,29999,3600001])assert(!isAssistantAttemptLimits({...DEFAULT_ASSISTANT_ATTEMPT_LIMITS,timeoutMs}));
 const budget=new AIWorkflowBudget(32768,128,900000,undefined,Date.now()-1);assert.throws(()=>budget.assertActive(new AbortController().signal),(e:unknown)=>e instanceof AssistantFault&&e.failure.code==='attempt-deadline-exhausted');
});
test('a workflow configured at the documented sixty-minute limit actually runs and publishes',async t=>{
 const h=await fixture(t);await h.plan();await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:0,policy:{version:1,maxRequests:120,maxTokens:300000,maxRetries:2,attemptLimits:{version:1,maxToolCalls:128,timeoutMs:3600000}}});
 await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>s.run?.state==='completed');assert.equal(h.requests.length,1);const current=Object.values(s.run!.tasks)[0]!;assert.equal(current.status,'published');assert.equal(h.kernel.store.readValue<{limits:{timeoutMs:number}}>('document','aiCollaboration',`attempt:${s.run!.id}:${current.attempt}`)!.limits.timeoutMs,3600000);
});
test('editing paused policy preserves usage and freezes new limits only on the next attempt',async t=>{
 let reject!:(e:Error)=>void;const gate=new Promise<AIGenerateResult>((_,r)=>{reject=r;});let count=0;const h=await fixture(t,()=>++count===1?gate:result());
 try{await h.plan();await h.dispatch('ai.collaboration.start@1');const running=await h.wait(()=>h.requests.length===1),run=running.run!,current=Object.values(run.tasks)[0]!,oldAttempt=current.attempt;
 await h.dispatch('ai.collaboration.control@1',{runId:run.id,action:'pause'});const before=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');const limits={version:1 as const,maxToolCalls:36,timeoutMs:30000};await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:before.revision,runId:run.id,policy:{...before.policy,attemptLimits:limits}});
 assert.deepEqual(h.kernel.store.readValue<{limits:unknown}>('document','aiCollaboration',`attempt:${run.id}:${oldAttempt}`)!.limits,DEFAULT_ASSISTANT_ATTEMPT_LIMITS);const changed=await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1');assert.equal(changed.ledger!.requests,before.ledger!.requests);assert.equal(changed.ledger!.reservedTokens,before.ledger!.reservedTokens);
 reject(Error('HTTP 503'));await h.wait(s=>s.run?.tasks[current.cardId]?.status==='failed');await h.dispatch('ai.collaboration.retry@1',{runId:run.id,cardId:current.cardId});const done=await h.wait(s=>s.run?.state==='completed');const next=done.run!.tasks[current.cardId]!;assert.notEqual(next.attempt,oldAttempt);assert.deepEqual(h.kernel.store.readValue<{limits:unknown}>('document','aiCollaboration',`attempt:${run.id}:${next.attempt}`)!.limits,limits);const ledger=(await h.ask<CollaborationPolicyView>('ai.collaboration.policy@1')).ledger!;assert.equal(ledger.requests,2);assert(ledger.usedTokens>0);assert.equal(ledger.reservedTokens,0);
 }finally{reject(Error('test cleanup'));}
});
test('fault category and correction policy do not depend on the message language',()=>{
 for(const message of ['冲突','Part collision','x']){const f=agentToolFailure(new AssistantFault('part-conflict',message,'invalid-arguments','correct-arguments'),'run_skill_script');assert.equal(f.failure.code,'part-conflict');assert.equal(f.failure.recovery,'correct-arguments');assert.equal(f.failure.writeConfirmed,false);}
 assert.equal(agentToolFailure(Error('HTTP 503'),'read_canvas').failure.recovery,'retry-read');assert.equal(agentToolFailure(Error('HTTP 503'),'apply_canvas').failure.recovery,'stop');assert.equal(agentToolFailure(Error('task timed out'),'generation').failure.category,'budget');
});

const program:SkillScriptProgram={version:4,operation:'reduce-records',parameterBatch:{array:'changes',maxItems:32,recovery:{version:1,mode:'source-bound'}}};
const base:SkillScriptArguments={id:skill,script:'propose-state',sourceIds:[{id:'source',revision:1}],parameters:{expectedRevision:0,operationId:'recover',changes:[]},batch:{version:1,action:'begin'}};
test('pure checkpoints restore complete parts with new runtime IDs and reject changed bindings or unknown versions',()=>{
 const binding='a'.repeat(64),store=new SkillScriptBatches(),id=(store.resolve(base,program,binding).receipt!.batch as {id:string}).id;
 store.resolve({id:skill,script:'propose-state',batch:{version:1,action:'append',id,partId:'p1'},parameters:{changes:[record('a')]}},program,binding);const saved=store.snapshot();assert(isSkillBatchCheckpoints(saved));assert(!JSON.stringify(saved).includes(id));
 const restored=new SkillScriptBatches(saved),begun=restored.resolve({...base,parameters:{changes:[],operationId:'recover',expectedRevision:0}},program,binding).receipt!;assert.equal(begun.restored,true);const next=(begun.batch as {id:string}).id;assert.notEqual(next,id);
 const read=restored.resolve({id:skill,script:'propose-state',batch:{version:1,action:'read',id:next,partId:'p1'}},program,binding).receipt!;assert.deepEqual((read.part as {items:unknown[]}).items,[record('a')]);assert.equal(new SkillScriptBatches(saved).resolve(base,program,'b'.repeat(64)).receipt!.restored,false);
 assert.throws(()=>new SkillScriptBatches([{...saved[0]!,version:9} as never]),/版本/u);assert.throws(()=>restored.resolve({id:skill,script:'propose-state',batch:{version:1,action:'append',id:next,partId:'p1'},parameters:{changes:[record('b')]}},program,binding),e=>agentToolFailure(e,'run_skill_script').failure.recovery==='correct-arguments');
 const legacy=new SkillScriptBatches();const legacyId=(legacy.resolve(base,{...program,version:3,parameterBatch:{array:'changes',maxItems:32}},binding).receipt!.batch as {id:string}).id;legacy.resolve({id:skill,script:'propose-state',batch:{version:1,action:'append',id:legacyId,partId:'p1'},parameters:{changes:[record('a')]}},{...program,version:3,parameterBatch:{array:'changes',maxItems:32}},binding);assert.deepEqual(legacy.snapshot(),[]);
});

test('a fresh host explicitly retries a saved source-bound preparation without repeating a completed part',async t=>{
 let source='',firstCalls=0,oldId='';const begin=()=>({sourceIds:[{id:source,revision:1}],parameters:{expectedRevision:0,operationId:'durable-parts',changes:[]},batch:{version:1,action:'begin'}});
 const first=await fixture(t,r=>{firstCalls++;if(firstCalls===1)return tool(begin());oldId=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content)).find(m=>m.batch?.id)?.batch.id??oldId;if(firstCalls===2)return tool({batch:{version:1,action:'append',id:oldId,partId:'p1'},parameters:{changes:[record('a')]}});throw Error('simulated interrupted generation');});
 source=(await first.dispatch<{id:string}>('node.create',{title:'基线',body:empty})).id;await first.plan([task([source],[skill])]);await first.dispatch('ai.collaboration.start@1');const failed=await first.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed')),bytes=await first.save();assert.equal(firstCalls,3);const raw=JSON.stringify((await parseProject(bytes)).document);assert(raw.includes('durable-parts'));assert(!raw.includes(oldId));
 for(const p of first.kernel.plugins.list().reverse())if(p.status==='active')await first.kernel.plugins.stop(p.id);
 let calls=0,newId='';const second=await fixture(t,r=>{calls++;if(calls===1){assert(r.messages.some(m=>m.content.includes('纯计算恢复目录')&&m.content.includes('p1')));return tool(begin());}const receipts=r.messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));newId=receipts.find(m=>m.batch?.id)?.batch.id??newId;assert.notEqual(newId,oldId);if(calls===2){assert(receipts.some(m=>m.restored===true&&m.batch.parts===1));return tool({batch:{version:1,action:'read',id:newId,partId:'p1'}});}if(calls===3)return tool({batch:{version:1,action:'append',id:newId,partId:'p2'},parameters:{changes:[record('b')]}});return tool({batch:{version:1,action:'finish',id:newId},outputPath:['candidate']});});
 await second.dispatch('system.document.replace',await parseProject(bytes));await new Promise(r=>setTimeout(r,20));assert.equal(calls,0);await second.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:failed.graph.cards[0]!.id});const completed=await second.wait(s=>s.run?.state==='completed'||Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));assert.equal(completed.run!.state,'completed',JSON.stringify(completed.run!.tasks));assert.equal(calls,4);const out=Object.values(completed.run!.tasks)[0]!.outputs[0]!,body=JSON.parse((await second.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text);assert.deepEqual(body.records.map((r:{id:string})=>r.id),['a','b']);assert.equal(body.revision,1);assert.equal(body.operations.length,1);assert.equal(second.kernel.store.readValue('document','aiCollaboration',`preparation:${completed.run!.id}:${completed.graph.cards[0]!.id}`),undefined);
});

for(const opaque of [null,0,{version:99,opaque:'KEEP'}])test('unknown preparation record remains intact and cannot be overwritten: '+JSON.stringify(opaque),async t=>{
 const h=await fixture(t);await h.plan();const graph=(await h.state()).graph,card=graph.cards[0]!;
 // First establish a real run, then import its saved failed-attempt snapshot with an opaque extension.
 await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');const source=await parseProject(await h.save()),run=structuredClone(done.run!),current=run.tasks[card.id]!;run.state='running';run.paused=true;current.status='failed';current.outputs=[];delete current.delivery;
 const key=`preparation:${run.id}:${card.id}`;source.document.namespaces.aiCollaboration![key]=opaque;source.document.namespaces.aiCollaboration!['run:'+run.id]=run;await h.dispatch('system.document.replace',source);const identity=await h.ask<{identity:{epoch:number}}>('system.document.revision');await h.dispatch('ai.collaboration.recover@2',{epoch:identity.identity.epoch});await h.dispatch('ai.collaboration.retry@1',{runId:run.id,cardId:card.id});await h.wait(s=>s.run?.tasks[card.id]?.status==='failed');assert.equal(h.requests.length,1);assert.deepEqual(h.kernel.store.readValue('document','aiCollaboration',key),opaque);
});

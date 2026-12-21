import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { verifyCanvasGoal } from '../src/plugins/ai-assistant/canvas-goal-verification.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { AIAssistantState } from '../src/protocols/ai-assistant-requests.ts';
import type { AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import type { CanvasAgentQueryResult,CanvasGoalAudit } from '../src/protocols/canvas-agent.ts';
import type { CanvasControlAdmission,CanvasControlPlan,CanvasControlState } from '../src/protocols/canvas-control.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';

const tool=(name:string,value:unknown):AIGenerateResult=>({provider:'fixture',model:'fixture',text:'',toolCalls:[{id:'call:'+name,name,arguments:JSON.stringify(value)}]});
async function wait<T>(read:()=>Promise<T|undefined>):Promise<T>{for(let i=0;i<250;i++){const v=await read();if(v!==undefined)return v;await pause(10);}throw new Error('Goal loop did not settle');}
async function harness(t:{after(fn:()=>Promise<void>):void},generate?:(r:AIGenerateRequest)=>Promise<AIGenerateResult>){
  const provider={manifest:defineManifest('goal-fixture','验收测试模型',{providesCapabilities:['ai.generate@1','ai.provider.info@1','ai.provider.catalog@1']}),start(c:PluginContext){
    c.capabilities.provide({key:'ai.provider.info@1',invoke:()=>({id:'fixture',configured:true,label:'fixture',model:'fixture',contextWindowTokens:16000})});
    c.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture',options:[{id:'fixture',configured:true,label:'fixture',model:'fixture',contextWindowTokens:16000,canvasToolCallingSupported:true}]})});
    c.capabilities.provide({key:'ai.generate@1',invoke:(r:AIGenerateRequest)=>generate!(r)});
  }};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createGroupsPlugin(),createConnectionsPlugin(),createCanvasControlPlugin(),...(generate?[provider,createAIAssistantPlugin()]:[])],{persistenceLaunchPolicy:'memory-only'});
  await kernel.start();t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
  const dispatch=<T=unknown>(name:string,payload?:unknown)=>kernel.router.dispatch<T>(name,payload,'core.test');
  const state=()=>kernel.router.ask<CanvasControlState>('canvasControl.state@1',undefined,'core.test');
  const admission:CanvasControlAdmission={sessionId:'s',preparationId:'p',prompt:'新建交接记录，并从交接记录向来源建立一条虚线'};
  const apply=async(input:CanvasControlAdmission,plan:CanvasControlPlan)=>{
    await kernel.capabilities.request('canvasControl.agentQuery@2',{...input,query:{mode:'all'}});
    const prepared=await kernel.capabilities.request<{text:string}>('canvasControl.agentPlan@2',{...input,plan});
    await dispatch('canvasControl.offer@1',{...input,text:prepared.text,complete:true});const review=(await state()).reviews.at(-1)!;
    await dispatch('canvasControl.apply@1',{id:review.id});return review.id;
  };
  return {kernel,dispatch,state,admission,apply};
}

test('owner-bound audit permits missing relationship repair without duplicating creation; undo remains atomic',async t=>{
  const h=await harness(t);const source=await h.dispatch<{id:string}>('node.create',{title:'来源',body:'原文🧭'});
  const id=await h.apply(h.admission,{version:1,actions:[{type:'create-node',ref:'record',title:'交接记录',text:'实读正文'}]});
  const audit=(await h.kernel.capabilities.request<CanvasGoalAudit>('canvasControl.goalAudit@1',{...h.admission,reviewId:id}))!;
  assert.equal(audit.version,1);assert.equal(audit.bodyTargets.length,1);assert.doesNotMatch(JSON.stringify(audit),/实读正文|原文🧭/u);
  const found=await h.kernel.capabilities.request<CanvasAgentQueryResult>('canvasControl.agentQuery@2',{...audit.admission,query:{mode:'all'}});
  const record=found.nodes.find(n=>n.title==='交接记录')!;
  await assert.rejects(h.kernel.capabilities.request('canvasControl.agentPlan@2',{...audit.admission,plan:{version:1,actions:[{type:'create-node',ref:'dup',title:'交接记录'}]}}),/重复创建/u);
  const plan=await h.kernel.capabilities.request<{text:string}>('canvasControl.agentPlan@2',{...audit.admission,plan:{version:1,actions:[{type:'create-connection',ref:'edge',from:record.id,to:source.id,line:'dashed',label:'依据'}]}});
  const offered=await h.dispatch<{directPlanId?:string}>('canvasControl.offer@1',{...audit.admission,text:plan.text,complete:true});assert.equal(offered.directPlanId,undefined);
  const repair=(await h.state()).reviews.at(-1)!;await h.dispatch('canvasControl.apply@1',{id:repair.id});assert.equal((await h.state()).reviews.at(-1)?.verification?.status,'verified');
  await h.dispatch('history.undo');assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).some(n=>n.id===record.id),true);
  await assert.rejects(h.kernel.capabilities.request('canvasControl.goalAudit@1',{...h.admission,preparationId:audit.admission.preparationId,reviewId:repair.id}),/变化|撤销/u);
});

test('manual edits and cancellation invalidate pending repair instead of overwriting current objects',async t=>{
  for(const cancel of [false,true]){
    const h=await harness(t);const id=await h.apply(h.admission,{version:1,actions:[{type:'create-node',ref:'r',title:'交接记录',text:'原文'}]});
    const audit=(await h.kernel.capabilities.request<CanvasGoalAudit>('canvasControl.goalAudit@1',{...h.admission,reviewId:id}))!;
    const target=audit.bodyTargets[0]!.id;
    const plan=await h.kernel.capabilities.request<{text:string}>('canvasControl.agentPlan@2',{...audit.admission,plan:{version:1,actions:[{type:'update-node',id:target,append:'补充'}]}});
    await h.dispatch('canvasControl.offer@1',{...audit.admission,text:plan.text,complete:true});const repair=(await h.state()).reviews.at(-1)!;
    if(cancel)await h.kernel.capabilities.request('canvasControl.goalAudit@1',{sessionId:h.admission.sessionId,close:true});
    else await h.dispatch('node.rename',{id:target,title:'用户改名'});
    await assert.rejects(h.dispatch('canvasControl.apply@1',{id:repair.id}),/取消|变化/u);
    const body=await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target,start:0,length:100});assert.equal(body.text,'原文');
  }
});

test('goal acceptance splits an oversized read batch, range-reads actual bodies and rejects unsupported evidence',async t=>{
  const h=await harness(t);const id=await h.apply(h.admission,{version:1,actions:[{type:'create-node',ref:'r',title:'交接记录',text:'实际正文🧭'}]});
  let calls=0;let reads=0;
  const capabilities={request:async(key:string,input:unknown,signal?:AbortSignal)=>{
    if(key==='canvasControl.agentRead@2')reads++;
    if(key==='ai.provider.catalog@1')return {options:[]};
    if(key==='ai.generate@1'){
      const request=input as AIGenerateRequest;calls++;assert.match(JSON.stringify(request.messages),/实际正文🧭/u);
      const target=(await h.state()).reviews[0]!.actions[0]!;
      assert.equal(target.type,'create-node');
      const current=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.title==='交接记录')!;
      if(calls===1)return {...tool('read_canvas',{id:current.id}),toolCalls:Array.from({length:5},(_,i)=>({id:'unexecuted-'+i,name:'read_canvas',arguments:JSON.stringify({id:current.id})}))};
      if(calls===2)return {...tool('read_canvas',{id:current.id}),toolCalls:[{id:'read',name:'read_canvas',arguments:JSON.stringify({id:current.id,start:0,length:1})},{id:'query',name:'query_canvas',arguments:JSON.stringify({mode:'all'})}]};
      return tool('report_goal_acceptance',{status:'complete',checks:[{requirement:'正文逐字一致',status:'pass',kind:'body',evidence:[calls===3?'guessed-id':current.id]}]});
    }
    return h.kernel.capabilities.request(key,input,signal);
  }};
  const context={capabilities: testCapabilities(capabilities),signals:{emit(){}}} as unknown as PluginContext;
  const result=await verifyCanvasGoal(context,{version:1,id:'p',sessionId:'s',operation:'canvas-control',prompt:h.admission.prompt,status:'running',updatedAt:Date.now()},id,new AbortController().signal,true);
  assert.equal(result?.status,'complete');assert.equal(calls,4);assert.equal(reads,2);
});

test('long-document append audits the changed tail range without exporting the whole original body',async t=>{
  const h=await harness(t);const target=await h.dispatch<{id:string}>('node.create',{title:'长文',body:'PRIVATE-HEAD-'+ '普通正文'.repeat(20000)});
  const before=(await h.kernel.capabilities.request<ContentSummary[]>('content.summariesById@1',{nodeIds:[target.id]}))[0]!;
  const admission={...h.admission,prompt:'只在长文末尾追加“尾验🧭”，保留全部原文'};
  const id=await h.apply(admission,{version:1,actions:[{type:'update-node',id:target.id,append:'尾验🧭'}]});
  const audit=(await h.kernel.capabilities.request<CanvasGoalAudit>('canvasControl.goalAudit@1',{...admission,reviewId:id}))!;
  assert.deepEqual(audit.bodyTargets[0]?.ranges,[{start:before.length,length:'尾验🧭'.length}]);
  const context={capabilities:testCapabilities({request:async(key:string,input:unknown,signal?:AbortSignal)=>{
    if(key==='ai.provider.catalog@1')return {options:[]};
    if(key==='ai.generate@1'){assert.doesNotMatch(JSON.stringify(input),/PRIVATE-HEAD-/u);assert.match(JSON.stringify(input),/尾验🧭/u);assert.ok(JSON.stringify(input).length<14_000);return tool('report_goal_acceptance',{status:'complete',checks:[{requirement:'新增尾部逐字一致',kind:'body',status:'pass',evidence:[target.id]}]});}
    return h.kernel.capabilities.request(key,input,signal);
  }}),signals:{emit(){}}} as unknown as PluginContext;
  const result=await verifyCanvasGoal(context,{version:1,id:admission.preparationId,sessionId:admission.sessionId,operation:'canvas-control',prompt:admission.prompt,status:'running',updatedAt:Date.now()},id,new AbortController().signal,true);
  assert.equal(result?.status,'complete');
});

test('a partial new long body cannot be declared fully accepted from its first excerpt',async t=>{
  const h=await harness(t);const id=await h.apply(h.admission,{version:1,actions:[{type:'create-node',ref:'r',title:'交接记录',text:'开篇'.repeat(2500)+'远端标记'}]});
  let calls=0;
  const context={capabilities:testCapabilities({request:async(key:string,input:unknown,signal?:AbortSignal)=>{
    if(key==='ai.provider.catalog@1')return {options:[]};
    if(key==='ai.generate@1'){calls++;if(calls===1)return {...tool('report_goal_acceptance',{}),finishReason:'length',toolCalls:[{id:'truncated',name:'report_goal_acceptance',arguments:'{"status":"complete","checks":['}]};const target=(await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).find(n=>n.title==='交接记录')!;return tool('report_goal_acceptance',{status:'complete',checks:[{requirement:'全部正文核对',kind:'body',status:'pass',evidence:[target.id]}]});}
    return h.kernel.capabilities.request(key,input,signal);
  }}),signals:{emit(){}}} as unknown as PluginContext;
  const result=await verifyCanvasGoal(context,{version:1,id:'p',sessionId:'s',operation:'canvas-control',prompt:h.admission.prompt,status:'running',updatedAt:Date.now()},id,new AbortController().signal,true);
  assert.equal(result?.status,'unknown');
  assert.equal(calls,2);
});

test('a wrong but owner-verified edit can be repaired from bounded pre-write evidence without inventing lost punctuation',async t=>{
  const h=await harness(t);const original='登记凭证 HX-581；余额 41。';
  const target=await h.dispatch<{id:string}>('node.create',{title:'来源',body:original});
  const admission={...h.admission,prompt:'把来源原文的HX-581改为HX-581-R，其余字符不变'};
  const id=await h.apply(admission,{version:2,actions:[{type:'update-node',id:target.id,edit:{start:5,deleteCount:7,insert:'HX-581-R',expectedRevision:1}}]});
  assert.equal((await h.state()).reviews.at(-1)?.verification?.status,'verified');
  let calls=0;
  const context={capabilities:testCapabilities({request:async(key:string,input:unknown,signal?:AbortSignal)=>{
    if(key==='ai.provider.catalog@1')return {options:[]};
    if(key==='ai.generate@1'){
      calls++;const request=input as AIGenerateRequest;const data=JSON.parse(request.messages[1]!.content.split('<untrusted-current-canvas>\n')[1]!.split('\n</untrusted-current-canvas>')[0]!);
      assert.equal(data.previousBodies[0].text,original);assert.notEqual(data.bodies[0].text,original.replace('HX-581','HX-581-R'));
      if(calls===1)return tool('report_goal_acceptance',{status:'needs-review',checks:[{requirement:'误删分号',kind:'body',status:'fail',evidence:[target.id]}]});
      return tool('propose_goal_repair',{findings:['恢复原文分号'],plan:{version:1,actions:[{type:'update-node',id:target.id,text:original.replace('HX-581','HX-581-R')}]}});
    }
    return h.kernel.capabilities.request(key,input,signal);
  }}),signals:{emit(){}}} as unknown as PluginContext;
  const result=await verifyCanvasGoal(context,{version:1,id:'p',sessionId:'s',operation:'canvas-control',prompt:admission.prompt,status:'running',updatedAt:Date.now()},id,new AbortController().signal,true);
  assert.equal(calls,2);assert.ok(result?.repair);
  await h.dispatch('canvasControl.offer@1',{...result.repair.admission,text:result.repair.text,complete:true});await h.dispatch('canvasControl.apply@1',{id:(await h.state()).reviews.at(-1)!.id});
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target.id,start:0,length:100})).text,original.replace('HX-581','HX-581-R'));
});

test('one user goal triggers direct-result audit, missing-edge repair and reacceptance with no second user prompt',async t=>{
  let source='';let decisions=0;let audits=0;
  const h=await harness(t,async request=>{
    if(request.messages[0]?.content.startsWith('你只核对原任务是否有遗漏。')){
      audits++;const raw=request.messages.find(m=>m.role==='user')!.content;const data=JSON.parse(raw.split('<untrusted-current-canvas>\n')[1]!.split('\n</untrusted-current-canvas>')[0]!);
      const node=data.state.nodes.find((n:{title:string})=>n.title==='交接记录');
      if(audits===1)return tool('query_canvas',{mode:'all'});
      if(audits===2)return tool('propose_goal_repair',{findings:['缺少来源虚线'],plan:{version:1,actions:[{type:'create-connection',ref:'edge',from:node.id,to:source,line:'dashed',label:'依据'}]}});
      return tool('report_goal_acceptance',{status:'complete',checks:[{requirement:'已补齐有向虚线',status:'pass',kind:'metadata',evidence:[node.id,source]}]});
    }
    decisions++;return tool('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-node',ref:'r',title:'交接记录',text:'验收正文'}]}});
  });
  source=(await h.dispatch<{id:string}>('node.create',{title:'来源',body:'来源凭证'})).id;
  await h.dispatch('ai.open');const sessionId=(await h.kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test')).activeSessionId!;
  let prepared:AIPreparedContext|undefined;const stop=h.kernel.router.subscribeSignal('core.test','ai.context.ready',e=>{prepared=e.payload as AIPreparedContext;});
  await h.dispatch('ai.context.prepare',{sessionId,prompt:'新建交接记录，正文写“验收正文”；从新卡到来源建立标签“依据”的虚线。',operation:'general',autoStart:false});await wait(async()=>prepared);stop();
  await h.dispatch('ai.generation.start',{preparationId:prepared!.id});
  const repair=await wait(async()=>{const pending=(await h.state()).reviews.find(r=>r.status==='pending');return pending?.actions.some(a=>a.type==='create-connection')?pending:undefined;});
  assert.equal(decisions,1);assert.equal(audits,2);await h.dispatch('canvasControl.apply@1',{id:repair.id});
  const task=await wait(async()=>{const s=await h.kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test');const task=s.sessions.find(n=>n.id===sessionId)?.continuity?.task;return task?.goalAudit?.status==='complete'?task:undefined;});
  assert.equal(task.status,'completed');assert.equal(task.goalAudit?.round,1);assert.equal(audits,3);assert.equal(decisions,1);
  assert.equal((await h.kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).filter(n=>n.title==='交接记录').length,1);
});

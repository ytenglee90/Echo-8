import assert from 'node:assert/strict';
import test from 'node:test';
import { bookBytes,dispatch,openBook,state,stop,stressKernel,StressOracle,waitState,type StressSpec } from '../scripts/lib/assistant-workflow-stress.ts';
import type { CollaborationPolicyView } from '../src/protocols/ai-collaboration-execution.ts';
import type { CollaborationPlan } from '../src/protocols/ai-collaboration.ts';
import type { ConnectionGraphSnapshot } from '../src/protocols/connections.ts';
import { parseCanvasControlPlan,parseOwnedCanvasOperationPlan } from '../src/services/canvas-control-validation.ts';

const task=(i:number):CollaborationPlan['tasks'][number]=>({ref:'task'+i,name:'通用任务'+i,instruction:'按已连接资料处理当前任务。',upstreamRefs:Array.from({length:Math.min(i,8)},(_,j)=>'task'+(i-j-1)),inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
const sorted=(graph:ConnectionGraphSnapshot)=>({...graph,connections:[...graph.connections].sort((a,b)=>a.id.localeCompare(b.id))});
test('100-card dense native plan commits atomically, undoes once, redoes and survives export',{timeout:30000},async()=>{
  const kernel=await stressKernel();try{
    const before=kernel.history.getState().undoCount;await dispatch(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:8,tasks:Array.from({length:100},(_,i)=>task(i))});
    const original=await state(kernel),lines=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert.equal(lines.connections.length,764);assert.equal(original.graph.cards.length,100);assert.equal(kernel.history.getState().undoCount,before+1);
    await dispatch(kernel,'history.undo');assert.equal((await state(kernel)).graph.cards.length,0);assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.length,0);
    await dispatch(kernel,'history.redo');assert.deepEqual((await state(kernel)).graph,original.graph);
    await openBook(kernel,await bookBytes(kernel));assert.deepEqual((await state(kernel)).graph,original.graph);assert.deepEqual(sorted(await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')),sorted(lines));
    await assert.rejects(dispatch(kernel,'canvasControl.execute@2',{owner:'ai-assistant',token:'invented'}),/授权它的功能/u);
    const invalid=Array.from({length:100},(_,i)=>task(i));invalid[99]!.upstreamRefs=['missing'];await assert.rejects(dispatch(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:original.graph.revision,concurrency:8,tasks:invalid}),/不存在/u);assert.deepEqual((await state(kernel)).graph,original.graph);assert.deepEqual(sorted(await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')),sorted(lines));
  }finally{await stop(kernel);}
});

test('large owner envelopes retain validation without enlarging model plan permissions',()=>{
  const actions=Array.from({length:101},(_,i)=>({type:'create-node',ref:'n'+i,title:'节点'+i})),text=JSON.stringify({version:2,actions});
  assert.throws(()=>parseCanvasControlPlan(text),/操作上限/u);assert.equal(parseOwnedCanvasOperationPlan(text).actions.length,101);
  assert.throws(()=>parseOwnedCanvasOperationPlan(JSON.stringify({version:2,actions:[{type:'update-node',id:'n',text:'x'.repeat(100001)}]})),/十万/u);
  assert.throws(()=>parseOwnedCanvasOperationPlan(JSON.stringify({version:2,actions:[...actions,{type:'update-node',id:'n',unknown:'field'}]})),/不支持的字段/u);
  assert.throws(()=>parseOwnedCanvasOperationPlan(JSON.stringify({version:2,actions:Array.from({length:16385},(_,i)=>({type:'create-node',ref:'n'+i,title:'n'}))})),/操作上限/u);
});

test('effective concurrency matches task and transport capacity instead of claiming eight simultaneous calls',{timeout:30000},async()=>{
  const specs:StressSpec[]=Array.from({length:8},(_,i)=>({ref:'X0'+i,parents:[],outputTitles:Array.from({length:4},(_,j)=>`X0${i} 成果 ${j+1}`),sequence:false,inputIds:[],groupIds:[]}));
  let release!:()=>void;const gate=new Promise<void>(r=>{release=r;}),oracle=new StressOracle(specs,{gate:()=>gate}),kernel=await stressKernel(oracle);
  try{
    await dispatch(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:8,tasks:specs.map(s=>({...task(0),ref:s.ref,name:s.ref,instruction:'STRESS_TASK='+s.ref,upstreamRefs:[],outputTitles:s.outputTitles}))});
    const policy=await kernel.router.ask<CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test');assert.equal(policy.capacity?.configured,8);assert.equal(policy.capacity?.effective,4);assert.equal(policy.capacity?.generationRequestsPerMinute,60);
    await dispatch(kernel,'ai.collaboration.start@1');const running=await waitState(kernel,()=>oracle.calls.length===4);assert.equal(Object.values(running.run!.tasks).filter(t=>t.status==='running').length,4);release();await waitState(kernel,s=>s.run?.state==='completed');assert.equal(oracle.calls.length,8);assert.equal(oracle.maxActive,4);
  }finally{release();await stop(kernel);}
});

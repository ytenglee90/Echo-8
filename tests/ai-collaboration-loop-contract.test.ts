import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateLoopVerdicts,assertCollaborationLoopRun,assertCollaborationLoops,isCollaborationLoop } from '../src/protocols/ai-collaboration-loop.ts';
import type { CollaborationRun } from '../src/protocols/ai-collaboration.ts';
import { isConnectionLoopControl } from '../src/protocols/connections.ts';

test('sequence acceptance rejects partial, missing, future or forged receipts and retains all v17 data on migration',async()=>{
 const card=(id:string,upstreamIds:string[]=[])=>({id,sessionId:id,name:id,x:0,y:0,instruction:id,upstreamIds,inputNodeIds:[],memorySourceIds:[],outputTitles:['甲','乙'],autoPublish:true,agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
 const rejected={version:1 as const,passed:false,feedback:'甲需修改'},passed={version:1 as const,passed:true,feedback:''};
 const run:CollaborationRun={version:1,id:'sequence',createdAt:0,state:'running',paused:true,graph:{version:1,revision:1,concurrency:2,cards:[card('a'),{...card('b',['a']),sequence:{version:1},loop:{version:2,entryId:'a',criteriaSource:'skills',maxRounds:3}}]},tasks:{b:{cardId:'b',attempt:'final',status:'published',inputs:[],outputs:[],sequence:{version:1,completed:[rejected,passed].map((loopVerdict,index)=>({index,attempt:'item-'+index,inputs:[],outputs:[],loopVerdict}))},loopVerdict:aggregateLoopVerdicts([rejected,passed])}},loops:{b:{version:2,round:1,status:'active',history:[]}}};
 assert.doesNotThrow(()=>assertCollaborationLoopRun(run));assert.equal(run.tasks.b!.loopVerdict!.passed,false);
 for(const corruption of ['partial','missing','future','sequence-version','aggregate'] as const){
  const forged=structuredClone(run),task=forged.tasks.b!;
  if(corruption==='partial')task.sequence!.completed.pop();
  if(corruption==='missing')delete task.sequence!.completed[0]!.loopVerdict;
  if(corruption==='future')(task.sequence!.completed[0]!.loopVerdict as {version:number}).version=99;
  if(corruption==='sequence-version')(task.sequence as {version:number}).version=99;
  if(corruption==='aggregate')task.loopVerdict=passed;
  assert.throws(()=>assertCollaborationLoopRun(forged),/逐份循环/u);
 }
});

test('sequence feedback keeps numbered rejection text intact and refuses an over-budget aggregate',()=>{
 const failed={version:1 as const,passed:false,feedback:'甲'.repeat(1900)},passed={version:1 as const,passed:true,feedback:''};
 const combined=aggregateLoopVerdicts([failed,passed,failed]);assert.equal(combined.passed,false);assert.equal(combined.feedback,`第 1 份：${failed.feedback}\n第 3 份：${failed.feedback}`);
 assert.throws(()=>aggregateLoopVerdicts([{...failed,feedback:'甲'.repeat(2100)},{...failed,feedback:'乙'.repeat(2100)}]),/合计超过 4000/u);
 assert.throws(()=>aggregateLoopVerdicts([]),/缺失或版本无效/u);assert.throws(()=>aggregateLoopVerdicts(Array.from({length:21},()=>passed)),/缺失或版本无效/u);
});

test('new versions retain old opaque data and reject inconsistent joint verdicts or future lane layouts',async()=>{
  for(const route of [{version:1,bottomY:500},{version:2,laneY:-500}])assert.equal(isConnectionLoopControl({version:1,kind:'loop',maxRounds:3,route}),true);
  for(const route of [{version:99,laneY:500},{version:2,laneY:Infinity},{version:2,laneY:1e8}])assert.equal(isConnectionLoopControl({version:1,kind:'loop',maxRounds:3,route}),false);
  const card=(id:string,parents:string[]=[],entry?:string)=>({id,sessionId:id,name:id,x:0,y:0,instruction:id,upstreamIds:parents,inputNodeIds:[],memorySourceIds:[],outputTitles:['报告'],autoPublish:true,agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[]},...entry?{loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:3}}:{}});
  const run:CollaborationRun={version:1,id:'joint',createdAt:0,state:'running',paused:true,tasks:{},graph:{version:1,revision:1,concurrency:2,cards:[card('a'),card('b',['a'],'a'),card('c',['a'],'a')]},loops:{b:{version:2,round:1,status:'active',history:[]},c:{version:2,round:1,status:'active',history:[]}}};assert.doesNotThrow(()=>assertCollaborationLoopRun(run));
  const forged=structuredClone(run);forged.loops!.b={version:2,round:1,status:'passed',history:[{round:1,verdict:{version:1,passed:true,feedback:''},attempts:['a','b'].map(cardId=>({cardId,attempt:cardId}))}]};assert.throws(()=>assertCollaborationLoopRun(forged),/共同循环/u);
  const future=structuredClone(run);(future.loops!.c as {version:number}).version=99;assert.throws(()=>assertCollaborationLoopRun(future),/记录版本/u);
});

test('nested rules migrate without changing old runs and reject unversioned or forged ancestor histories',async()=>{
  const card=(id:string,parents:string[]=[],entry?:string)=>({id,sessionId:id,name:id,x:0,y:0,instruction:'处理',upstreamIds:parents,inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[]},...entry?{loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:3}}:{}});
  const graph={version:1 as const,revision:1,concurrency:2,cards:[card('a'),card('b',['a']),card('c',['b'],'b'),card('d',['c'],'a')]};assert.doesNotThrow(()=>assertCollaborationLoops(graph));assert.doesNotThrow(()=>assertCollaborationLoops({...graph,cards:[...graph.cards].reverse()}));
  const passed=(members:string[])=>({version:1 as const,round:1,status:'passed' as const,history:[{round:1,verdict:{version:1 as const,passed:true,feedback:''},attempts:members.map(cardId=>({cardId,attempt:'attempt-'+cardId}))}]});
  const run:CollaborationRun={version:1,id:'nested',graph,createdAt:0,state:'running',paused:true,tasks:{},loops:{c:{version:1,round:1,status:'active',history:[],previousCycles:[{...passed(['b','c']),ancestors:[{controllerId:'d',round:1}]}]},d:{version:1,round:2,status:'active',history:[{...passed(['a','b','c','d']).history[0]!,verdict:{version:1,passed:false,feedback:'修改'}}]}}};assert.doesNotThrow(()=>assertCollaborationLoopRun(run));
  const invalid=structuredClone(run);invalid.loops!.c!.previousCycles![0]!.ancestors[0]!.controllerId='a';assert.throws(()=>assertCollaborationLoopRun(invalid),/外层轮次/u);
  const future=structuredClone(run);(future.loops!.c!.previousCycles![0] as unknown as {version:number}).version=99;assert.throws(()=>assertCollaborationLoopRun(future),/嵌套循环历史版本/u);
});

test('manual-loop migration retains targets and history while separating the permission switch',async()=>{
  const future={connections:{a:{control:{version:1,kind:'loop',maxRounds:3,route:{version:99,bottomY:500,raw:'keep'}}}}};assert.equal(isConnectionLoopControl(future.connections.a.control),false);
});

test('line properties use lossless version gates and reject future numeric bindings',async()=>{
  assert.equal(isConnectionLoopControl({version:99,kind:'loop',maxRounds:3}),false);
  assert.equal(isConnectionLoopControl({version:1,kind:'loop',maxRounds:3,roundSource:{version:99,nodeId:'n'}}),false);
  assert.equal(isCollaborationLoop({version:2,criteriaSource:'skills',entryId:'a',maxRounds:3,roundSource:{version:99,nodeId:'n'}}),false);
});

test('a forged loop state cannot claim acceptance without a matching bounded verdict history',()=>{
  const card=(id:string)=>({id,sessionId:id,name:id,x:0,y:0,instruction:'处理',upstreamIds:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[]}});
  const run:CollaborationRun={version:1,id:'r',state:'running',paused:true,createdAt:0,graph:{version:1,revision:1,concurrency:2,cards:[card('a'),{...card('b'),upstreamIds:['a'],loop:{version:2,entryId:'a',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]},tasks:{},loops:{b:{version:1,round:1,status:'passed',history:[]}}};
  assert.throws(()=>assertCollaborationLoopRun(run),/循环历史/u);
  run.loops!.b={version:1,round:1,status:'active',history:[],feedbackSource:{id:'secret',kind:'text',revision:NaN,title:'非法引用',length:1}};assert.throws(()=>assertCollaborationLoopRun(run),/反馈来源/u);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {assertCollaborationGraph,type CollaborationGraph,type CollaborationCard,type CollaborationRun} from '../src/protocols/ai-collaboration.ts';
import {assertCollaborationExecutionOrder,assertCollaborationExecutionScope,collaborationExecutionScope,collaborationTaskReady,collaborationLoopReady,collaborationStallReason} from '../src/protocols/ai-collaboration-scheduling.ts';
import {collaborationLoopGroups} from '../src/protocols/ai-collaboration-loop.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';

const card=(id:string,upstreamIds:string[]=[]):CollaborationCard=>({id,sessionId:id,name:id,x:0,y:0,instruction:id,upstreamIds,inputNodeIds:[],memorySourceIds:[],outputTitles:['报告'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[]}});
const loop=(entryId:string)=>({version:2 as const,entryId,criteriaSource:'skills' as const,maxRounds:3});
const runOf=(graph:CollaborationGraph):CollaborationRun=>({version:1,id:'run',graph,createdAt:0,state:'running',paused:false,tasks:Object.fromEntries(graph.cards.map(c=>[c.id,{cardId:c.id,attempt:c.id,status:'waiting',inputs:[],outputs:[]}])),loops:Object.fromEntries(graph.cards.filter(c=>c.loop).map(c=>[c.id,{version:1,round:1,status:'active',history:[]}]))});

test('partial scopes close every ancestor loop without pulling in unrelated consumers',()=>{
  const graph:CollaborationGraph={version:1,revision:1,concurrency:2,cards:[card('A'),{...card('B',['A']),loop:loop('A')},card('X',['A']),card('unrelated',['A'])]};
  const scope=collaborationExecutionScope(graph,'X');assert.deepEqual(scope.cards.map(c=>c.id),['A','B','X']);assert.doesNotThrow(()=>assertCollaborationExecutionScope(graph,scope));assert.throws(()=>assertCollaborationExecutionScope(graph,{...graph,cards:graph.cards.filter(c=>['A','X'].includes(c.id))}),/缺少循环验收/u);
});

test('stall diagnosis leaves manual publication, failures, paused work, in-flight work and queued verdicts alone',()=>{
  const graph:CollaborationGraph={version:1,revision:1,concurrency:2,cards:[card('A'),{...card('B',['A']),loop:loop('A')},card('X',['A'])]};
  const run=runOf(graph);assert.equal(collaborationStallReason(run),undefined);
  run.tasks.A!.status='published';run.tasks.B!.status='published';assert.equal(collaborationStallReason(run),undefined);
  for(const status of ['review','failed','running'] as const){run.tasks.B!.status=status;assert.equal(collaborationStallReason(run),undefined);}
  run.tasks.B!.status='waiting';run.tasks.B!.inputs=[];run.paused=true;assert.equal(collaborationStallReason(run),undefined);
  const mutual:CollaborationGraph={...graph,cards:[card('A'),card('C'),{...card('B',['A','C']),loop:loop('A')},{...card('D',['C','A']),loop:loop('C')}]};const blocked=runOf(mutual);blocked.tasks.A!.status='published';blocked.tasks.C!.status='published';assert.match(collaborationStallReason(blocked)!,/相互等待/u);assert.throws(()=>assertCollaborationExecutionOrder(mutual),/相互等待/u);
});

test('exhaustive four-task configurations agree with production scheduling and all accepted partial scopes retain gates',t=>{
  const ids=['A','B','C','D'],edges=ids.flatMap((to,j)=>ids.slice(0,j).map(from=>({from,to})));
  let accepted=0,rejected=0,partials=0;
  const completes=(graph:CollaborationGraph)=>{
    const run=runOf(graph);let more=true;
    while(more){more=false;for(const c of graph.cards)if(collaborationTaskReady(run,c)){run.tasks[c.id]!.status='published';more=true;}for(const group of collaborationLoopGroups(graph))if(collaborationLoopReady(run,group.controllers[0]!.id)){for(const c of group.controllers)run.loops![c.id]!.status='passed';more=true;}}
    return Object.values(run.tasks).every(t=>t.status==='published')&&Object.values(run.loops??{}).every(l=>l.status==='passed');
  };
  for(let mask=0;mask<1<<edges.length;mask++){
    const base=ids.map(id=>card(id,edges.filter((e,index)=>(mask>>index&1)&&e.to===id).map(e=>e.from)));
    for(let b=-1;b<1;b++)for(let c=-1;c<2;c++)for(let d=-1;d<3;d++){
      const graph:CollaborationGraph={version:1,revision:1,concurrency:4,cards:base.map(c=>({...c}))};
      const choices:Array<[number,number]>=[[1,b],[2,c],[3,d]];
      for(const [index,entry]of choices)if(entry>=0)graph.cards[index]!.loop=loop(ids[entry]!);
      try{assertCollaborationGraph(graph);}catch{continue;}
      let allowed=true;try{assertCollaborationExecutionOrder(graph);}catch{allowed=false;}
      assert.equal(allowed,completes(graph),JSON.stringify({mask,b,c,d}));
      if(!allowed){rejected++;continue;}accepted++;
      for(const target of ids){const scope=collaborationExecutionScope(graph,target);assertCollaborationExecutionScope(graph,scope);assertCollaborationExecutionOrder(scope);assert.ok(completes(scope));partials++;}
    }
  }
  assert.ok(accepted>100);assert.ok(rejected>0);assert.equal(partials,accepted*4);
  t.diagnostic(JSON.stringify({accepted,rejected,partials}));
});

test('AI data 16 migration preserves old unsafe graphs and opaque history for readable repair',async()=>{
  const migrate=createAIAssistantPlugin().migrations!.find(m=>m.from===15&&m.to===16)!.migrate;
  const graph={version:1,cards:[{id:'a'},{id:'b',loop:{version:99,opaque:'保留'}}]};const data={aiCollaboration:{graph,'run:old':{version:1,graph,opaque:'保留'},candidate:'原始成果',future:{version:99,raw:'保留'}},foreign:{raw:'保留'}};assert.deepEqual(await migrate(data),data);
});

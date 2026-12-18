import { collaborationLoopGroups } from '../../../protocols/ai-collaboration-loop.ts';
import { assertCollaborationGraph,type CollaborationGraph,type CollaborationRun } from '../../../protocols/ai-collaboration.ts';
import type { WorkflowImpact,WorkflowPreviewRevision,WorkflowRoute } from '../../../protocols/assistant-diagnostics.ts';

export function projectWorkflowRoute(graph:CollaborationGraph,run?:CollaborationRun):WorkflowRoute {
  assertCollaborationGraph(graph);
  const remaining=new Set(graph.cards.map(c=>c.id)),done=new Set<string>(),stages:string[][]=[];
  while(remaining.size){const stage=graph.cards.filter(c=>remaining.has(c.id)&&c.upstreamIds.every(id=>done.has(id))).map(c=>c.id);if(!stage.length)throw new Error('执行路线包含未解析依赖');stages.push(stage);for(const id of stage){done.add(id);remaining.delete(id);}}
  const loops=collaborationLoopGroups(graph).flatMap(group=>group.controllers.map(controller=>{
    const reached=new Set(group.members);let changed=true;
    while(changed){changed=false;for(const card of graph.cards)if(!reached.has(card.id)&&card.upstreamIds.some(id=>reached.has(id))){reached.add(card.id);changed=true;}}
    return {controllerId:controller.id,entryId:controller.loop!.entryId,members:[...group.members],round:run?.loops?.[controller.id]?.round??1,maxRounds:controller.loop!.maxRounds,status:run?.loops?.[controller.id]?.status??'not-started',blockedOutside:group.controllers.every(c=>run?.loops?.[c.id]?.status==='passed')?[]:[...reached].filter(id=>!group.members.has(id))};
  }));
  return {version:1,graphRevision:graph.revision,stages,joins:graph.cards.filter(c=>c.upstreamIds.length>1).map(c=>c.id),loops};
}
export function projectWorkflowImpact(run:CollaborationRun,invalid:Map<string,{reason:string;sourceIds:string[]}>,cardId:string,adopt:boolean,revision:WorkflowPreviewRevision):WorkflowImpact {
  const names=new Map([...Object.values(run.tasks).flatMap(t=>[...t.inputs,...t.outputs]).map(s=>[s.id,s.title.slice(0,100)] as const),...run.graph.cards.map(c=>[c.id,c.name] as const)]);
  return {version:1,runId:run.id,revision,cards:run.graph.cards.map(card=>{const change=invalid.get(card.id)??run.tasks[card.id]?.stale,action=change?adopt&&card.id===cardId?'adopt':'rerun':'keep';
    return {id:card.id,name:card.name,action,reason:change?.reason??'资料、技能和成果修订未受影响',sourceIds:change?.sourceIds??[],sourceNames:change?.sourceIds.map(id=>names.get(id)??id),acceptanceInvalidated:action==='rerun'&&(!!card.loop||!!run.engine?.cards.find(c=>c.cardId===card.id)?.acceptance?.some(a=>a.contract.checks.length>0))};
  })};
}

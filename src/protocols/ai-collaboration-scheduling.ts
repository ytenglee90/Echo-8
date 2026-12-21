import { isRecord } from '../core/contracts.ts';
import { collaborationForwardScope } from './ai-collaboration-entry.ts';
import { collaborationLoopDescendants,collaborationLoopGroups,collaborationRunComplete,loopBlocksDependency } from './ai-collaboration-loop.ts';
import { collaborationDependencies,type CollaborationCard,type CollaborationGraph,type CollaborationRun } from './ai-collaboration.ts';

const scopes=collaborationLoopGroups;

/** Ordinary tasks plus acceptance barriers must form an executable DAG. */
export function assertCollaborationExecutionOrder(graph:CollaborationGraph):void{
  const loops=scopes(graph),parents=new Map<string,Set<string>>(),labels=new Map<string,string>();
  const task=(id:string)=>'task:'+id,gate=(id:string)=>'gate:'+id;
  const add=(to:string,from:string)=>{const set=parents.get(to)??new Set<string>();set.add(from);parents.set(to,set);};
  for(const card of graph.cards){parents.set(task(card.id),new Set());labels.set(task(card.id),card.name);}
  for(const group of loops){const leader=group.controllers[0]!;parents.set(gate(leader.id),new Set(group.controllers.map(card=>task(card.id))));labels.set(gate(leader.id),group.controllers.map(card=>card.name).join('、')+'共同验收放行');}
  for(const card of graph.cards)for(const id of collaborationDependencies(graph,card)){
    add(task(card.id),task(id));
    for(const loop of loops)if(loop.members.has(id)&&!loop.members.has(card.id))add(task(card.id),gate(loop.controllers[0]!.id));
  }
  for(const outer of loops)for(const inner of loops)if(inner.members.size<outer.members.size&&[...inner.members].every(id=>outer.members.has(id)))add(gate(outer.controllers[0]!.id),gate(inner.controllers[0]!.id));
  const visiting=new Set<string>(),done=new Set<string>(),path:string[]=[];
  const visit=(node:string)=>{
    if(done.has(node))return;
    if(visiting.has(node)){const names=[...new Set(path.slice(path.indexOf(node)).map(id=>labels.get(id)??id))];throw new Error('循环之间存在相互等待：'+names.join('、')+'。请调整上游依赖或合并循环范围');}
    visiting.add(node);path.push(node);for(const parent of parents.get(node)??[])visit(parent);path.pop();visiting.delete(node);done.add(node);
  };
  for(const node of parents.keys())visit(node);
}

/** Include prerequisites and every enclosing acceptance scope until stable. */
export function collaborationExecutionScope(graph:CollaborationGraph,cardId:string):CollaborationGraph{
  if(!graph.cards.some(card=>card.id===cardId))throw new Error('助手卡已不存在');
  const loops=scopes(graph),ids=new Set([cardId]);
  for(const loop of loops)if(loop.members.has(cardId))for(const id of loop.members)ids.add(id);
  let changed=true;
  while(changed){changed=false;for(const card of graph.cards)if(!ids.has(card.id)&&collaborationDependencies(graph,card).some(id=>ids.has(id))){ids.add(card.id);changed=true;}}
  changed=true;
  while(changed){
    changed=false;
    const include=(id:string)=>{if(!ids.has(id)){ids.add(id);changed=true;}};
    for(const card of graph.cards)if(ids.has(card.id))for(const parent of collaborationDependencies(graph,card))include(parent);
    for(const loop of loops)if([...loop.members].some(id=>ids.has(id)))for(const member of loop.members)include(member);
  }
  return {...graph,cards:graph.cards.filter(card=>ids.has(card.id))};
}

export function assertCollaborationExecutionScope(configured:CollaborationGraph,execution:CollaborationGraph):void{
  const selected=new Map(execution.cards.map(card=>[card.id,card]));
  for(const loop of scopes(configured))if([...loop.members].some(id=>selected.has(id))&&([...loop.members].some(id=>!selected.has(id))||loop.controllers.some(card=>selected.get(card.id)?.loop?.entryId!==card.loop!.entryId)))throw new Error('执行范围缺少循环验收，请停止当前流程后重新启动；原有成果已保留');
}

export function collaborationTaskReady(run:CollaborationRun,card:CollaborationCard):boolean{
  return run.tasks[card.id]?.status==='waiting'&&collaborationDependencies(run.graph,card).every(id=>run.tasks[id]?.status==='published'&&!loopBlocksDependency(run,id,card.id));
}
export function collaborationLoopReady(run:CollaborationRun,controllerId:string):boolean{
  const group=collaborationLoopGroups(run.graph).find(group=>group.controllers.some(card=>card.id===controllerId));
  return !!group&&group.controllers[0]!.id===controllerId&&group.controllers.every(card=>{const state=run.loops?.[card.id],task=run.tasks[card.id];return state?.status==='active'&&task?.status==='published'&&state.processedAttempt!==task.attempt;})&&[...group.members].every(id=>run.tasks[id]?.status==='published')&&collaborationLoopDescendants(run.graph,controllerId).every(child=>run.loops?.[child.id]?.status==='passed');
}
export function assertCollaborationRunConstraints(configured:CollaborationGraph,run:CollaborationRun):void{
  if(run.entry!==undefined){
    const entry=run.entry,configuredCard=configured.cards.find(card=>card.id===entry?.cardId);
    if(!run.automation||!isRecord(entry)||entry.version!==1||!configuredCard||!Array.isArray(entry.upstreamIds)||JSON.stringify(entry.upstreamIds)!==JSON.stringify(configuredCard.upstreamIds)||Object.keys(entry).some(key=>!['version','cardId','upstreamIds'].includes(key)))throw new Error('卡片任务入口版本或绑定无效，已保留原数据');
    const expected=collaborationForwardScope(configured,entry.cardId);
    if(JSON.stringify(expected.cards.map(card=>[card.id,card.upstreamIds]))!==JSON.stringify(run.graph.cards.map(card=>[card.id,card.upstreamIds])))throw new Error('卡片任务执行范围已变化，请重新发送任务');
  }
  if(run.automation!==undefined){const mode=run.automation;if(!isRecord(mode)||mode.version!==1||mode.handoff!=='automatic'||!isRecord(mode.outputGroups)||Object.keys(mode.outputGroups).length>100||Object.entries(mode.outputGroups).some(([id,group])=>!run.graph.cards.some(c=>c.id===id)||typeof group!=='string'||!group.length||group.length>200)||(mode.submittedCardId!==undefined&&!run.graph.cards.some(c=>c.id===mode.submittedCardId)))throw new Error('自动流程展示协议不受支持，已保留原数据');}
  for(const task of Object.values(run.tasks))if(task.previousOutputs!==undefined){
    const previous=task.previousOutputs;
    if(!isRecord(previous)||previous.version!==1||!Array.isArray(previous.sources)||previous.sources.length>20||new Set(previous.sources.map(s=>s?.id)).size!==previous.sources.length||previous.sources.some(s=>!isRecord(s)||typeof s.id!=='string'||!s.id.length||s.id.length>200||s.kind!=='text'||typeof s.title!=='string'||!Number.isSafeInteger(s.revision)||s.revision<0||!Number.isSafeInteger(s.length)||s.length<0||s.length>100000||s.content!==undefined&&(!isRecord(s.content)||s.content.version!==1||s.content.field!=='title'||s.content.nodeRevision!==s.revision)))throw new Error('上轮成果参考版本或来源无效，已保留原数据');
  }
  assertCollaborationExecutionScope(configured,run.graph);assertCollaborationExecutionOrder(run.graph);
  for(const group of collaborationLoopGroups(run.graph))if(group.controllers.length>1&&group.controllers.some(card=>run.loops?.[card.id]?.version!==2))throw new Error('交叉循环需要共同验收，请停止旧流程后重新启动；原有成果已保留');
}
/** Manual publication, known failures, pauses and in-flight deliveries are not deadlocks. */
export function collaborationStallReason(run:CollaborationRun):string|undefined{
  if(run.state!=='running'||run.paused)return;
  const tasks=Object.values(run.tasks);
  if(!tasks.length||collaborationRunComplete(run)||tasks.some(task=>['running','failed','review'].includes(task.status)))return;
  if(run.graph.cards.some(card=>collaborationTaskReady(run,card)||card.loop&&collaborationLoopReady(run,card.id)))return;
  return '任务之间相互等待，流程已暂停；请检查上游依赖与循环验收范围，停止流程后调整连接';
}

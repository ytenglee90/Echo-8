import { isRecord } from '../core/contracts.ts';
import type { CollaborationCard,CollaborationGraph,CollaborationRun,CollaborationSource } from './ai-collaboration.ts';
import { connectionReturnsToUpstream } from './connections.ts';
import { isWorkflowProgress,type WorkflowProgress } from './workflow-progress.ts';

export interface CollaborationLoop {version:2;entryId:string;criteriaSource:'skills';maxRounds:number;roundSource?:{version:1;nodeId:string};previousDefinition?:unknown}
export interface CollaborationLoopVerdict {version:1;passed:boolean;feedback:string;resolution?:{version:1;status:'undetermined'}}
export interface CollaborationLoopRound {round:number;verdict:CollaborationLoopVerdict;attempts:Array<{cardId:string;attempt:string}>}
export interface CollaborationLoopCycle {version:1;ancestors:Array<{controllerId:string;round:number}>;round:number;status:'passed';history:CollaborationLoopRound[]}
export interface CollaborationLoopState {
  version:1|2;round:number;status:'active'|'passed'|'exhausted'|'blocked';history:CollaborationLoopRound[];
  processedAttempt?:string;feedbackSource?:CollaborationSource;entryOutputs?:CollaborationSource[];
  limitSource?:CollaborationSource;
  previousCycles?:CollaborationLoopCycle[];
  progress?:WorkflowProgress;
}
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200;
export function isCollaborationLoop(v:unknown):v is CollaborationLoop{return isRecord(v)&&v.version===2&&v.criteriaSource==='skills'&&!Object.hasOwn(v,'criteria')&&id(v.entryId)&&Number.isInteger(v.maxRounds)&&Number(v.maxRounds)>=1&&Number(v.maxRounds)<=10&&(v.roundSource===undefined||isRecord(v.roundSource)&&v.roundSource.version===1&&id(v.roundSource.nodeId));}
export function isLoopVerdict(v:unknown):v is CollaborationLoopVerdict{return isRecord(v)&&v.version===1&&typeof v.passed==='boolean'&&typeof v.feedback==='string'&&v.feedback.length<=4000&&(v.passed||!!v.feedback.trim())&&(v.resolution===undefined||isRecord(v.resolution)&&v.resolution.version===1&&v.resolution.status==='undetermined'&&!v.passed);}

/** Every published item participates; an earlier rejection cannot be replaced by the final item. */
export function aggregateLoopVerdicts(verdicts: readonly CollaborationLoopVerdict[]): CollaborationLoopVerdict {
  if (!verdicts.length || verdicts.length > 20 || verdicts.some(verdict => !isLoopVerdict(verdict))) {
    throw new Error('逐份循环验收结果缺失或版本无效，未放行下游');
  }
  const failed = verdicts.flatMap((verdict, index) => verdict.passed ? [] : [`第 ${index + 1} 份：${verdict.feedback}`]);
  const feedback = failed.join('\n');
  if (feedback.length > 4000) throw new Error('逐份循环修改意见合计超过 4000 字符，请缩短后重试；未放行下游');
  return { version: 1, passed: !failed.length, feedback,...verdicts.some(v=>v.resolution?.status==='undetermined')?{resolution:{version:1 as const,status:'undetermined' as const}}:{} };
}

/** The loop body is the intersection of forward and backward task reachability. */
export function collaborationLoopMembers(graph:CollaborationGraph,controllerId:string):string[]{
  const controller=graph.cards.find(card=>card.id===controllerId);if(!controller?.loop)return [];
  const byId=new Map(graph.cards.map(card=>[card.id,card])),outgoing=new Map<string,string[]>();
  for(const card of graph.cards)for(const parent of card.upstreamIds){if(!outgoing.has(parent))outgoing.set(parent,[]);outgoing.get(parent)!.push(card.id);}
  const trace=(start:string,reverse:boolean)=>{const seen=new Set([start]),queue=[start];for(let index=0;index<queue.length;index++)for(const next of reverse?byId.get(queue[index]!)?.upstreamIds??[]:outgoing.get(queue[index]!)??[])if(!seen.has(next)){seen.add(next);queue.push(next);}return seen;};
  const forward=trace(controller.loop.entryId,false),backward=trace(controllerId,true);
  return graph.cards.filter(card=>forward.has(card.id)&&backward.has(card.id)).map(card=>card.id);
}
export function assertCollaborationLoops(graph:CollaborationGraph):void{
  for(const controller of graph.cards.filter(card=>card.loop)){
    const loop=controller.loop!,members=collaborationLoopMembers(graph,controller.id);
    if(!isCollaborationLoop(loop)||loop.entryId===controller.id||!members.includes(loop.entryId)||!members.includes(controller.id)||members.length<2||members.length>32)throw new Error('循环起点必须沿任务实线到达验收助手，参与助手须为 2 至 32 位');
  }
}
export interface CollaborationLoopGroup {readonly controllers:readonly CollaborationCard[];readonly members:ReadonlySet<string>}
const groupCache=new WeakMap<CollaborationCard[],{topology:string;cards:CollaborationCard[];groups:readonly CollaborationLoopGroup[]}>();
/** Overlapping scopes share one atomic acceptance boundary; contained scopes remain nested. */
export function collaborationLoopGroups(graph:CollaborationGraph):readonly CollaborationLoopGroup[]{
  const topology=JSON.stringify(graph.cards.map(card=>[card.id,card.upstreamIds,card.loop?.entryId])),cached=groupCache.get(graph.cards);
  if(cached?.topology===topology&&cached.cards.every((card,index)=>card===graph.cards[index]))return cached.groups;
  const groups=graph.cards.filter(card=>card.loop).map(card=>({controllers:[card],members:new Set(collaborationLoopMembers(graph,card.id))}));
  let merged=true;
  while(merged){merged=false;outer:for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
    const a=groups[i]!,b=groups[j]!;if(![...a.members].some(id=>b.members.has(id)))continue;
    const aContains=[...b.members].every(id=>a.members.has(id)),bContains=[...a.members].every(id=>b.members.has(id));
    if(!aContains&&!bContains||aContains&&bContains){groups[i]={controllers:[...a.controllers,...b.controllers],members:new Set([...a.members,...b.members])};groups.splice(j,1);merged=true;break outer;}
  }}
  for(const group of groups)group.controllers.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  groups.sort((a,b)=>a.members.size-b.members.size||(a.controllers[0]!.id<b.controllers[0]!.id?-1:a.controllers[0]!.id>b.controllers[0]!.id?1:0));
  groupCache.set(graph.cards,{topology,cards:[...graph.cards],groups});return groups;
}
export function collaborationLoopAncestors(graph:CollaborationGraph,controllerId:string):CollaborationCard[]{
  const groups=collaborationLoopGroups(graph),own=groups.find(group=>group.controllers.some(card=>card.id===controllerId));
  return own?groups.filter(group=>group.members.size>own.members.size&&[...own.members].every(id=>group.members.has(id))).flatMap(group=>group.controllers):[];
}
/** Smallest scope first: nesting is determined by task reachability, never screen positions. */
export function collaborationLoopsContaining(graph:CollaborationGraph,cardId:string){
  return collaborationLoopGroups(graph).filter(scope=>scope.members.has(cardId)).flatMap(scope=>scope.controllers);
}
export function collaborationLoopDescendants(graph:CollaborationGraph,controllerId:string){
  const groups=collaborationLoopGroups(graph),own=groups.find(group=>group.controllers.some(card=>card.id===controllerId));
  return own?groups.filter(group=>group.members.size<own.members.size&&[...group.members].every(id=>own.members.has(id))).flatMap(group=>group.controllers):[];
}
/** A newly drawn task back edge expresses an explicit loop intent. */
export function collaborationLoopCreationControl(graph:CollaborationGraph,from:string,to:string){
  const controller=graph.cards.find(card=>card.id===from);if(!controller||!graph.cards.some(card=>card.id===to))return;
  const request={from:{nodeId:from,kind:'assistant' as const,side:'right' as const},to:{nodeId:to,kind:'assistant' as const,side:'left' as const}};
  const tasks=graph.cards.flatMap(card=>card.upstreamIds.map(parent=>({from:{...request.from,nodeId:parent},to:{...request.to,nodeId:card.id}})));
  if(!connectionReturnsToUpstream(request,tasks))return;
  if(controller.loop&&controller.loop.entryId!==to)throw new Error('该助手已有循环线，请拖动现有循环线的箭头修改起点');
  return {version:1 as const,kind:'loop' as const,maxRounds:controller.loop?.maxRounds??3,...controller.loop?.roundSource?{roundSource:controller.loop.roundSource}:{}};
}
export function loopBlocksDependency(run:CollaborationRun,parent:string,consumer:string):boolean{
  return collaborationLoopGroups(run.graph).some(group=>group.members.has(parent)&&!group.members.has(consumer)&&!group.controllers.every(card=>run.loops?.[card.id]?.status==='passed'));
}
export function collaborationRunComplete(run:CollaborationRun):boolean{return Object.values(run.tasks).every(task=>task.status==='published')&&run.graph.cards.filter(card=>card.loop).every(card=>run.loops?.[card.id]?.status==='passed');}
export function loopParentOutputs(run:CollaborationRun,parentId:string):CollaborationSource[]{
  const parent=run.graph.cards.find(card=>card.id===parentId),own=run.tasks[parentId]?.outputs??[];
  const group=parent?.loop&&collaborationLoopGroups(run.graph).find(group=>group.controllers.some(card=>card.id===parentId));
  if(!group||!group.controllers.every(card=>run.loops?.[card.id]?.status==='passed'))return own;
  return [...own,...[...group.members].filter(id=>id!==parentId).flatMap(id=>run.tasks[id]?.outputs??[])].filter((source,index,all)=>all.findIndex(other=>other.id===source.id)===index);
}
export function assertCollaborationLoopRun(run:CollaborationRun):void{
  const configured=run.graph.cards.filter(card=>card.loop);
  if(run.loops!==undefined&&!isRecord(run.loops))throw new Error('循环执行记录版本无效，已保留原数据');
  if(Object.keys(run.loops??{}).some(key=>!configured.some(card=>card.id===key)))throw new Error('循环执行记录不属于当前流程');
  const source=(value:unknown)=>isRecord(value)&&id(value.id)&&value.kind==='text'&&typeof value.title==='string'&&Number.isSafeInteger(value.revision)&&Number(value.revision)>=0&&Number.isSafeInteger(value.length)&&Number(value.length)>=0&&Number(value.length)<=100000;
  const scopes=configured.map(controller=>({controller,members:collaborationLoopMembers(run.graph,controller.id)}));
  for(const {controller,members}of scopes){
    const task = run.tasks[controller.id];
    if (controller.sequence && task) {
      const completed = task.sequence?.completed ?? [];
      const count = task.outputTargets?.titles.length ?? controller.outputTitles.length;
      if (task.sequence && task.sequence.version !== 1 || !Array.isArray(completed) || completed.length > count || completed.some((item, index) =>
        !isRecord(item) || item.index !== index || !isLoopVerdict(item.loopVerdict))) {
        throw new Error('逐份循环验收记录缺失或版本无效，已停止执行');
      }
      if (task.status === 'published' && completed.length !== count) throw new Error('逐份循环成果尚未全部发布，不能放行下游');
      if (completed.length === count) {
        const expected = aggregateLoopVerdicts(completed.map(item => item.loopVerdict!));
        if (!isLoopVerdict(task.loopVerdict) || task.loopVerdict.passed !== expected.passed || task.loopVerdict.feedback !== expected.feedback || JSON.stringify(task.loopVerdict.resolution)!==JSON.stringify(expected.resolution)) {
          throw new Error('逐份循环汇总与各项验收记录不一致，已停止执行');
        }
      }
    }
    const state=run.loops?.[controller.id];
    if(state?.progress!==undefined&&!isWorkflowProgress(state.progress))throw new Error('无进展检查记录版本或格式无效，已保留原数据');
    if(!state||![1,2].includes(state.version)||state.version===1&&state.status==='blocked'||!Number.isInteger(state.round)||state.round<1||state.round>controller.loop!.maxRounds||!['active','passed','exhausted','blocked'].includes(state.status))throw new Error('循环执行记录版本或轮次无效，已停止执行');
    const historyValid=(history:unknown,round:number,status:string)=>Array.isArray(history)&&history.length===(status==='active'?round-1:round)&&history.every((item,index)=>isRecord(item)&&item.round===index+1&&isLoopVerdict(item.verdict)&&Array.isArray(item.attempts)&&item.attempts.length===members.length&&new Set(item.attempts.map(a=>a?.cardId)).size===members.length&&item.attempts.every(a=>isRecord(a)&&id(a.cardId)&&id(a.attempt)&&members.includes(a.cardId)))&&(status!=='passed'||history.at(-1)?.verdict.passed===true)&&(status!=='exhausted'||round===controller.loop!.maxRounds&&(state.version===2||history.at(-1)?.verdict.passed===false));
    if(!historyValid(state.history,state.round,state.status)||state.processedAttempt!==undefined&&!id(state.processedAttempt))throw new Error('循环历史不符合当前轮次，已停止执行');
    if(state.entryOutputs!==undefined&&(!Array.isArray(state.entryOutputs)||state.entryOutputs.length>20||state.entryOutputs.some(item=>!source(item)))||state.limitSource!==undefined&&!source(state.limitSource)||state.feedbackSource!==undefined&&!source(state.feedbackSource))throw new Error('循环历史或反馈来源不符合当前轮次，已停止执行');
    if(controller.loop!.roundSource&&(!state.limitSource||state.limitSource.id!==controller.loop!.roundSource.nodeId||state.limitSource.length>32))throw new Error('循环轮数来源未锁定或版本无效，已停止执行');
    if(state.previousCycles!==undefined){
      const parents=collaborationLoopAncestors(run.graph,controller.id),keys=new Set<string>();
      if(!Array.isArray(state.previousCycles)||state.previousCycles.length>2000||state.previousCycles.some(cycle=>{
        if(!isRecord(cycle)||cycle.version!==1||cycle.status!=='passed'||!Number.isInteger(cycle.round)||Number(cycle.round)<1||Number(cycle.round)>controller.loop!.maxRounds||!historyValid(cycle.history,Number(cycle.round),'passed')||!Array.isArray(cycle.ancestors)||!parents.length||cycle.ancestors.length!==parents.length)return true;
        if(cycle.ancestors.some((parent,index)=>!isRecord(parent)||parent.controllerId!==parents[index]!.id||!Number.isInteger(parent.round)||Number(parent.round)<1||Number(parent.round)>parents[index]!.loop!.maxRounds))return true;
        const key=JSON.stringify(cycle.ancestors);if(keys.has(key))return true;keys.add(key);return false;
      }))throw new Error('嵌套循环历史版本或外层轮次无效，已保留原数据');
    }
  }
  for(const group of collaborationLoopGroups(run.graph)){
    const states=group.controllers.map(card=>run.loops![card.id]!);if(!states.every(state=>state.version===2))continue;
    const exhausted=states.some(state=>state.status==='exhausted'),passed=states.every(state=>state.status==='passed');
    if(new Set(states.map(state=>state.round)).size!==1||states.some(state=>state.status==='passed')&&!passed||states.some(state=>state.status==='blocked')&&!exhausted||(exhausted&&(!states.every(state=>['exhausted','blocked'].includes(state.status))||!states.some(state=>state.history.at(-1)?.verdict.passed===false))))throw new Error('共同循环的轮次或验收状态不一致，已保留原数据');
  }

}

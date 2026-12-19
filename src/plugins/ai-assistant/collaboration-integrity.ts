import type { PluginContext } from '../../core/contracts.ts';
import { collaborationLoopMembers } from '../../protocols/ai-collaboration-loop.ts';
import { type CollaborationGraph,type CollaborationRun,type CollaborationSource,type CollaborationTask,collaborationDependencies } from '../../protocols/ai-collaboration.ts';
import { collaborationTextSnapshot } from './collaboration-generation.ts';
import { inspectAssistantConnectionContract } from './engine/connection-contract.ts';
import { readAISkillCatalog } from './skills-runtime.ts';

export async function assertCollaborationBindings(context:PluginContext,graph:CollaborationGraph,run?:CollaborationRun,allowLegacyLoopLines=false){
 await context.queries.ask('canvasControl.state@1').catch(()=>{throw new Error('画布操作模块不可用，请启用后再执行；未发出新的模型请求');});
 const report=await inspectAssistantConnectionContract(context,graph,run,allowLegacyLoopLines);
 if(report.status==='blocked')throw new Error('画布连线与任务绑定不一致，已停止执行；'+report.issues[0]!.message);
}
export const sourceMatches=(a:CollaborationSource,b?:CollaborationSource)=>!!b&&a.revision===b.revision&&a.length===b.length&&(!a.content?!b.content:b.content?.nodeRevision===a.content.nodeRevision&&a.title===b.title);
/** Unpublished editable candidates are expected to change; earlier published sequence items are not. */
export function pendingEditableOutputIds(run:CollaborationRun,task:CollaborationTask):Set<string>{
 if(task.status!=='review'||run.graph.cards.find(c=>c.id===task.cardId)?.loop)return new Set();
 const published=new Set(task.sequence?.completed.flatMap(item=>item.outputs.map(o=>o.id))??[]);
 return new Set(task.outputs.filter(o=>!published.has(o.id)).map(o=>o.id));
}
/** Only explicit text artifacts and groups invalidate published work. Optional memory remains a historical reference. */
export async function changedCollaborationTasks(context:PluginContext,run:CollaborationRun,includeStale=false):Promise<Map<string,{reason:string;sourceIds:string[]}>>{
 const candidates=Object.values(run.tasks).filter(t=>(!t.stale||includeStale)&&(includeStale&&!!t.stale||['running','published','review'].includes(t.status)||t.status==='failed'&&t.inputs.length>0||!!t.sequence?.completed.length));
 const references=new Map<string,CollaborationSource[]>();
 for(const task of candidates){const editable=pendingEditableOutputIds(run,task);references.set(task.cardId,[...task.inputs,...task.sequence?.completed.flatMap(item=>item.inputs)??[],...task.outputTargets?task.destinations??[]:[],...task.outputs].filter(s=>s.kind==='text'&&!editable.has(s.id)).map(s=>task.outputs.find(o=>o.id===s.id)??s));}
 for(const [controller,state]of Object.entries(run.loops??{}))if(state.limitSource)references.set(controller,[...references.get(controller)??[],state.limitSource]);
 const ids=[...new Set([...references.values()].flat().map(s=>s.id))],current=new Map((await collaborationTextSourcesPresent(context,ids)).map(s=>[s.id,s]));
 const groups=Object.values(run.tasks).some(t=>t.groups?.length)?await context.capabilities.request('groups.list@1'):[];
 const catalog=run.definition?.skills.length?await readAISkillCatalog(context):[],changedSkills=new Set(run.definition?.skills.filter(s=>!catalog.some(c=>c.id===s.id&&c.revision===s.revision)).map(s=>s.id));
 const changed=new Map<string,{reason:string;sourceIds:string[]}>();
 for(const card of run.graph.cards){
   const task=run.tasks[card.id];if(!task||task.stale&&!includeStale)continue;
   const sources=[...new Set((references.get(card.id)??[]).filter(s=>!sourceMatches(s,current.get(s.id))&&
     !(task.outputs.some(output=>output.id===s.id&&sourceMatches(output,s))&&orderedOutputMatches(run,card.id,s,current.get(s.id)))).map(s=>s.id))];
   for(const group of task.groups??[])if(card.objectBindings?.inputGroupIds.includes(group.id)||task.outputTargets?.groupId===group.id){const now=groups.find(g=>g.id===group.id);if(!now||now.revision!==group.revision||JSON.stringify(now.memberIds)!==JSON.stringify(group.memberIds))sources.push(group.id);}
   const skills=card.agentOptions.skillIds.filter(id=>changedSkills.has(id));
   if(sources.length||skills.length)changed.set(card.id,{reason:skills.length?'角色技能规则已修改，当前成果使用的是旧版本':'输入资料或成果已修改，当前成果已过期',sourceIds:[...new Set([...sources,...skills])]});
 }
 const affected=new Set([...changed.keys(),...Object.values(run.tasks).filter(t=>t.stale).map(t=>t.cardId)]);let more=true;
 while(more){more=false;for(const controller of run.graph.cards.filter(card=>card.loop)){const members=collaborationLoopMembers(run.graph,controller.id);if(members.some(id=>affected.has(id)))for(const id of members)if(!affected.has(id)){affected.add(id);changed.set(id,{reason:'循环内资料已过期，需重新验收整个循环',sourceIds:[]});more=true;}}for(const card of run.graph.cards)if(!affected.has(card.id)&&collaborationDependencies(run.graph,card).some(id=>affected.has(id))){affected.add(card.id);changed.set(card.id,{reason:'上游成果已过期，需重跑受影响任务',sourceIds:collaborationDependencies(run.graph,card).filter(id=>affected.has(id))});more=true;}}
 return changed;
}
/** A downstream write may replace an output only through its exact recorded destination revision. */
function orderedOutputMatches(run:CollaborationRun,owner:string,source:CollaborationSource,current:CollaborationSource|undefined,visited=new Set<string>()):boolean{
 if(sourceMatches(source,current))return true;
 if(visited.has(owner))return false;
 const nextVisited=new Set(visited).add(owner);
 const dependsOn=(id:string,seen=new Set<string>()):boolean=>{
   if(seen.has(id))return false;seen.add(id);
   const card=run.graph.cards.find(card=>card.id===id);
   return !!card&&collaborationDependencies(run.graph,card).some(parent=>parent===owner||dependsOn(parent,seen));
 };
 return Object.values(run.tasks).some(task=>{
   if(task.stale||!['published','review'].includes(task.status)||!dependsOn(task.cardId))return false;
   const destination=task.destinations?.find(item=>item.id===source.id),output=task.outputs.find(item=>item.id===source.id);
   return !!destination&&sourceMatches(source,destination)&&!!output&&output.revision>source.revision&&
     orderedOutputMatches(run,task.cardId,output,current,nextVisited);
 });
}
async function collaborationTextSourcesPresent(context:PluginContext,ids:string[]){
 // Missing objects are evidence of invalidation; ordinary source binding remains strict.
 const summaries:import('../../protocols/content.ts').ContentSummary[]=[];
 for(let i=0;i<ids.length;i+=100)summaries.push(...await context.capabilities.request('content.canvasSummariesById@1',{nodeIds:ids.slice(i,i+100)}));
 return summaries.map(collaborationTextSnapshot);
}
export function invalidateCollaboration(run:CollaborationRun,changed:Map<string,{reason:string;sourceIds:string[]}>){
 for(const [id,change]of changed){const task=run.tasks[id];if(!task||task.stale)continue;task.stale={version:1,...change,at:Date.now()};task.status='failed';task.error=change.reason;}
 if(changed.size&&run.state!=='cancelled'){run.state='running';run.paused=true;}
 return changed.size>0;
}

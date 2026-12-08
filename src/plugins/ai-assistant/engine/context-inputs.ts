import type {PluginContext} from '../../../core/contracts.ts';
import type {CollaborationCard,CollaborationRun,CollaborationTask,CollaborationSource} from '../../../protocols/ai-collaboration.ts';
import type {AssistantContextIssue,AssistantContextItem} from '../../../protocols/assistant-context.ts';
import type {ContentSummary} from '../../../protocols/content.ts';
import type {GroupRecord} from '../../../protocols/groups.ts';
import {collaborationMemorySources,collaborationTextSnapshot,assertCollaborationSources} from '../collaboration-sources.ts';
import {collaborationParentSources,collaborationWorkCard} from '../collaboration-sequence.ts';
import {loopFeedbackInputs,loopWorkCard} from '../collaboration-loops.ts';
import {loopParentOutputs,loopBlocksDependency} from '../../../protocols/ai-collaboration-loop.ts';
import {collaborationSourceRelation} from '../collaboration-relations.ts';

export const contextGraphSignature=(graph:CollaborationRun['graph'])=>JSON.stringify({...graph,revision:0,cards:graph.cards.map(({x:_x,y:_y,name:_name,...card})=>{void _x;void _y;void _name;return card;})});
/** Metadata projection shared by preview and claim; no bodies, leases, tasks or durable writes. */
export async function resolveAssistantContextInputs(context:PluginContext,run:CollaborationRun,card:CollaborationCard,original:CollaborationTask,signal?:AbortSignal){
  const task=structuredClone(original),issues:AssistantContextIssue[]=[],items:AssistantContextItem[]=[];
  const missing=(id:string,title:string,reason:string,category:'reference'|'memory'='reference')=>{if(issues.length<128)issues.push({code:'input-missing',severity:'error',message:reason,ids:[id]});if(!items.some(i=>i.key==='missing:'+id))items.push({key:'missing:'+id,category,id,title:title.slice(0,500),characters:0,includedCharacters:0,estimatedTokens:0,required:true,status:'missing',reason,ranges:[]});};
  const text=async(ids:string[])=>{
    const summaries:ContentSummary[]=[];for(let i=0;i<ids.length;i+=100){signal?.throwIfAborted();summaries.push(...await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:ids.slice(i,i+100)},signal));}
    const map=new Map(summaries.map(s=>[s.id,s]));return ids.flatMap(id=>{const s=map.get(id);if(s)return [collaborationTextSnapshot(s)];missing(id,id,'已连接的文字对象不存在或不在当前画布：'+id);return [];});
  };
  const inherited:CollaborationSource[]=[];
  for(const id of card.upstreamIds){const parent=run.tasks[id];
    if(parent?.status==='published'&&!parent.stale&&!loopBlocksDependency(run,id,card.id))inherited.push(...collaborationParentSources(card,task,id,loopParentOutputs(run,id)));
    else{const title=run.graph.cards.find(c=>c.id===id)?.name??id,gated=parent?.status==='published'&&!parent.stale;issues.push({code:'upstream-waiting',severity:'waiting',message:gated?`等待上游 ${title} 的循环验收放行，未采用尚未放行的成果`:`等待上游 ${title} 发布真实成果，未读取其草稿`,ids:[id]});items.push({key:'upstream:'+id,category:'flow',id,title,characters:0,includedCharacters:0,estimatedTokens:0,required:true,status:'waiting',reason:'上游尚未放行，长度和Token尚不能确定',ranges:[]});}
  }
  const prior=task.previousOutputs?.sources??[],index=task.sequence?.completed.length??0,rework=card.sequence?prior.slice(index,index+1):prior,previous=[...task.sequence?.completed.at(-1)?.outputs??task.outputs,...rework];
  const groups=card.objectBindings?await context.capabilities.request<GroupRecord[]>('groups.list@1',undefined,signal):[];
  const groupIds=[...new Set([...card.objectBindings?.inputGroupIds??[],...card.objectBindings?.outputGroupId?[card.objectBindings.outputGroupId]:[]])];
  task.groups=groupIds.flatMap(id=>{const group=groups.find(g=>g.id===id);if(!group){missing(id,id,'绑定的群组已经不存在：'+id);return [];}return [{id,revision:group.revision,memberIds:[...group.memberIds]}];});
  const groupMembers=task.groups.filter(g=>card.objectBindings?.inputGroupIds.includes(g.id)).flatMap(g=>g.memberIds);
  if(new Set([...card.inputNodeIds,...groupMembers,...inherited.map(s=>s.id),...previous.map(s=>s.id),...card.memorySourceIds,...loopFeedbackInputs(run,card).map(s=>s.id)]).size>2000)throw new Error('每张助手卡最多装配2000份来源，请拆分任务与输入群组');
  const memories:CollaborationSource[]=[];
  for(const id of card.memorySourceIds){try{memories.push(...await collaborationMemorySources(context,[id],signal));}catch(error){signal?.throwIfAborted();missing(id,id,String(error instanceof Error?error.message:error),'memory');}}
  const sources=[...await text([...new Set([...card.inputNodeIds,...groupMembers])]),...inherited,...previous,...loopFeedbackInputs(run,card),...memories];
  task.inputs=sources.filter((s,i)=>sources.findIndex(p=>p.id===s.id&&p.kind===s.kind)===i).map(s=>({...s,relation:s.kind==='text'?collaborationSourceRelation(card,s.id):'insert'}));
  if(!task.sequence?.completed.length)for(const source of task.inputs)if(task.outputs.some(output=>output.id===source.id))source.relation='insert';
  for(const source of task.inputs)if(rework.some(output=>output.id===source.id))source.relation='insert';
  for(const s of task.inputs)if(!card.inputNodeIds.includes(s.id)&&!inherited.some(i=>i.id===s.id)&&groupMembers.includes(s.id))s.relation='insert';
  if(card.objectBindings?.outputGroupId&&!task.outputTargets){
    const group=task.groups.find(g=>g.id===card.objectBindings!.outputGroupId);
    if(group){const ids=[...new Set([...group.memberIds,...card.outputNodeIds??[]])];if(!ids.length||ids.length>20)throw new Error('群组与独立输出合计须为 1 至 20 个节点，请拆分输出任务');const targets=await text(ids);task.outputTargets={version:1,groupId:group.id,nodeIds:ids,titles:targets.map((s,i)=>`${s.title.slice(0,100)||'任务成果'}（目标 ${i+1}）`)};}
  }
  if(task.outputTargets&&card.sequence?.inputs?.some(input=>input.outputIndexes.length!==task.outputTargets!.nodeIds.length))throw new Error('群组输出数量与逐项输入映射不一致，请重新配置任务');
  const work=loopWorkCard(run,collaborationWorkCard(card,task));task.destinations=await text(work.outputNodeIds??[]);
  if(task.destinations.length&&task.destinations.length!==work.outputTitles.length)issues.push({code:'output-missing',severity:'error',message:'输出节点数量已变化，请重新设置任务'});
  if(!issues.some(i=>i.severity==='error'))await assertCollaborationSources(context,[...inherited,...task.sequence?.completed.flatMap(i=>[...i.inputs.map(source=>task.outputs.find(output=>output.id===source.id)??source),...i.outputs])??[],...previous],signal);
  return {task,work,issues,items};
}

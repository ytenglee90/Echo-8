import {isRecord,type PluginContext,type PatchOperation} from '../../../core/contracts.ts';
import type {WorkflowArtifact} from '../../../protocols/assistant-workbench.ts';
import {AI_COLLABORATION_NAMESPACE as NS,collaborationId,type CollaborationRun,type CollaborationTask} from '../../../protocols/ai-collaboration.ts';
import {collaborationTextSnapshot} from '../collaboration-generation.ts';
import type { ContentReadRequest, ContentReadResult, ContentSummary } from '../../../protocols/content.ts';
import {readInternalTranscript,sessionTranscriptSourceId,AI_SESSION_NAMESPACE,formatAITranscriptEntry,planTranscriptAppend} from '../transcript-storage.ts';
import type {AISessionRecord} from '../../../protocols/ai.ts';
import type {WorkflowVersionComparison} from '../../../protocols/assistant-diagnostics.ts';
import type {AssistantContextReport} from '../../../protocols/assistant-context.ts';
import {sourceMatches} from '../collaboration-integrity.ts';
import type {AcceptanceSource} from '../../../protocols/skill-acceptance.ts';
import {readCollaborationSource,assertCollaborationSources} from '../collaboration-sources.ts';
import {readArchivedSource} from './source-versions.ts';
const key=(runId:string,n:number)=>`artifact:${runId}:${String(n).padStart(6,'0')}`;
const countFor=(context:PluginContext,runId:string)=>{const count=context.store.readValue<number>(NS,'artifact-count:'+runId)??0;if(!Number.isSafeInteger(count)||count<0||count>10000)throw new Error('成果修订目录计数无效，已保留原数据');return count;};
export function recordWorkflowArtifact(context:PluginContext,run:CollaborationRun,task:CollaborationTask,kind:WorkflowArtifact['kind']='generated',transcript?:WorkflowArtifact['transcript'],bodyRanges?:WorkflowArtifact['bodyRanges']):PatchOperation[]{
 const sequence=countFor(context,run.id)+1;if(sequence>10000)throw new Error('本次流程成果修订记录已达上限，请保存并开始新流程');
 const record:WorkflowArtifact={version:1,sequence,runId:run.id,cardId:task.cardId,attempt:task.attempt,at:Date.now(),kind,outputs:structuredClone(task.outputs),inputs:structuredClone(task.inputs),...bodyRanges?{bodyRanges}:{},...transcript?{transcript}:{}};
 return [{op:'set',domain:'document',namespace:NS,key:key(run.id,sequence),value:record},{op:'set',domain:'document',namespace:NS,key:'artifact-count:'+run.id,value:sequence}];
}
export async function planWorkflowAdoption(context:PluginContext,run:CollaborationRun,task:CollaborationTask,session:AISessionRecord,bodies:string[]){
 if(bodies.length!==task.outputs.length)throw new Error('人工修订正文与成果引用数量不一致');
 const entry=formatAITranscriptEntry('助手','已采用人工修订：\n'+bodies.map((body,i)=>`【${task.outputs[i]!.title}】\n${body}`).join('\n\n'),'general',Date.now()),transcript=await planTranscriptAppend(context,session,entry,session.transcriptRevision??0);
 const blocks=bodies.map((body,i)=>'【'+task.outputs[i]!.title+'】\n'+body),section=blocks.join('\n\n');let offset=entry.lastIndexOf(section);if(offset<0)throw new Error('人工修订原文范围未形成');
 const ranges=blocks.map((block,i)=>{const range={id:task.outputs[i]!.id,start:offset+block.length-bodies[i]!.length,length:bodies[i]!.length};offset+=block.length+2;return range;});
 return {patches:[...transcript.patches,{op:'set' as const,domain:'document' as const,namespace:AI_SESSION_NAMESPACE,key:session.id,value:{...session,revision:session.revision+1,transcriptRevision:transcript.revision,transcriptLength:transcript.length,transcriptEntries:transcript.entries,updatedAt:Date.now()}},...recordWorkflowArtifact(context,run,task,'adopted',{sessionId:session.id,start:transcript.start,length:entry.length},{version:1,ranges})],events:transcript.events};
}
export function registerArtifactDirectory(context:PluginContext,options?:{evidence(runId:string,attempt:string):AcceptanceSource[]|undefined}){
 context.queries.register({type:'ai.workflow.compare@1',validate:(v):v is {runId:string;cardId:string;outputId?:string;inputId?:string;start?:number;length?:number}=>isRecord(v)&&['runId','cardId'].every(k=>collaborationId(v[k]))&&['outputId','inputId'].every(k=>v[k]===undefined||collaborationId(v[k]))&&['start','length'].every(k=>v[k]===undefined||Number.isSafeInteger(v[k])&&Number(v[k])>=0)&&(v.length===undefined||Number(v.length)<=8192),handle:async input=>{
   const run=context.store.readValue<CollaborationRun>(NS,'run:'+input.runId),task=run?.tasks[input.cardId];if(!run||!task)throw new Error('没有此卡的执行记录');
   const start=input.start??0,length=input.length??4096,view:WorkflowVersionComparison={version:1,inputs:[],outputs:task.outputs.map(s=>({id:s.id,title:s.title.slice(0,120)}))},output=task.outputs.find(s=>s.id===input.outputId)??task.outputs[0];
   if(output){const summary=(await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:[output.id]}))[0];if(summary){const current=collaborationTextSnapshot(summary);view.current={source:current,text:await readCollaborationSource(context,current,new AbortController().signal,start,Math.min(length,Math.max(0,current.length-start)))};}}
   const refs=task.inputs.filter(s=>s.kind==='text'),summaries:ContentSummary[]=[];for(let i=0;i<refs.length;i+=100)summaries.push(...await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:refs.slice(i,i+100).map(s=>s.id)}));
   view.inputs=refs.map(source=>{const now=summaries.find(s=>s.id===source.id);return {source,...now?{currentRevision:collaborationTextSnapshot(now).revision}:{},status:!now?'missing':sourceMatches(source,collaborationTextSnapshot(now))?'current':'changed'};});
   const selected=view.inputs.find(i=>i.source.id===input.inputId)??view.inputs[0];if(selected){const source=selected.source,cached=options?.evidence(run.id,task.attempt)?.find(s=>s.id===source.id&&s.revision===source.revision);const report=context.store.readValue<AssistantContextReport>(NS,'context:'+run.id+':'+task.attempt),range=report?.items.find(i=>i.id===source.id&&i.revision===source.revision)?.ranges[0];view.input={source,total:range?.length??0,...range?{range}:{}};
     const archived=await readArchivedSource(context,run.id,task.attempt,source,start,length);
     if(archived){view.input.text=archived.text;view.input.total=archived.total;view.input.retained=true;view.input.range=archived.ranges[0];}
     else if(cached){view.input.text=cached.text.slice(start,start+length);view.input.total=cached.text.length;}
     else if(selected.status==='current'&&range){await assertCollaborationSources(context,[source]);view.input.text=await readCollaborationSource(context,source,new AbortController().signal,range.start+Math.min(start,range.length),Math.min(length,Math.max(0,range.length-start)));}
     else view.input.reason='当时采用的修订已变化且本次打开未保留发送片段；请查看实际发送内容或原始版本。当前版本不能冒充旧版依据。';
   }
   let cursor=countFor(context,run.id),scanned=0;while(cursor>0&&scanned++<100){const artifact=context.store.readValue<WorkflowArtifact>(NS,key(run.id,cursor--));if(!artifact||artifact.cardId!==input.cardId)continue;if(artifact.version!==1)throw new Error('成果目录版本不支持，已保留原件');const range=artifact.bodyRanges?.version===1?artifact.bodyRanges.ranges.find(r=>r.id===output?.id)??artifact.bodyRanges.ranges[0]:undefined,ref=artifact.transcript;if(range&&ref){if(!Number.isSafeInteger(range.start)||range.start<0||range.length<0||range.start+range.length>ref.length)throw new Error('历史成果范围无效');const session=context.store.readValue<AISessionRecord>(AI_SESSION_NAMESPACE,ref.sessionId);if(session){const offset=ref.start+range.start+Math.min(start,range.length),size=Math.min(length,Math.max(0,range.length-start)),sourceId=sessionTranscriptSourceId(session);const text=session.transcriptSourceId?(await context.capabilities.request<ContentReadResult>('content.read@1',{nodeId:sourceId,start:offset,length:size} satisfies ContentReadRequest)).text:readInternalTranscript(context,session.id,{sourceId,start:offset,length:size}).text??'';view.previous={sequence:artifact.sequence,text,total:range.length};}}break;}
   return view;
 }});
 context.queries.register({type:'ai.workflow.artifacts@1',validate:(v):v is {runId:string;cardId?:string;cursor?:number}=>isRecord(v)&&collaborationId(v.runId)&&(v.cardId===undefined||collaborationId(v.cardId))&&(v.cursor===undefined||Number.isSafeInteger(v.cursor)&&Number(v.cursor)>=0),handle:async input=>{
   const count=countFor(context,input.runId);let cursor=Math.min(input.cursor??count,count);const items:WorkflowArtifact[]=[];let scanned=0;
   while(cursor>0&&items.length<10&&scanned++<100){const item=context.store.readValue<WorkflowArtifact>(NS,key(input.runId,cursor--));if(item&&item.version!==1)throw new Error('成果修订记录版本不受支持，已保留原数据');if(item?.version===1&&(!input.cardId||item.cardId===input.cardId))items.push(item);}
   const ids=[...new Set(items.flatMap(item=>item.outputs.map(o=>o.id)))],current=await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:ids});
   return {items:items.map(item=>({...item,states:item.outputs.map(output=>{const now=current.find(s=>s.id===output.id);return !now?'missing' as const:JSON.stringify(collaborationTextSnapshot(now))===JSON.stringify(output)?'current' as const:now.revision===output.revision&&now.length===output.length&&(!output.content||now.title===output.title)?'current' as const:'superseded' as const;})})),...cursor>0?{nextCursor:cursor}:{}};
 }});
 context.queries.register({type:'ai.workflow.artifactText@1',validate:(v):v is {runId:string;sequence:number;start:number;length:number}=>isRecord(v)&&collaborationId(v.runId)&&['sequence','start','length'].every(k=>Number.isSafeInteger(v[k])&&Number(v[k])>=0)&&Number(v.length)<=8192,handle:async input=>{
   const item=context.store.readValue<WorkflowArtifact>(NS,key(input.runId,input.sequence));if(!item||item.version!==1||!item.transcript)throw new Error('此记录未保留历史原文位置，可在助手对话中查看');const ref=item.transcript,session=context.store.readValue<AISessionRecord>(AI_SESSION_NAMESPACE,ref.sessionId);if(!session)throw new Error('历史对话已不存在');
   const start=Math.min(input.start,ref.length),length=Math.min(input.length,ref.length-start),sourceId=sessionTranscriptSourceId(session);
   const text=session.transcriptSourceId?(await context.capabilities.request<ContentReadResult>('content.read@1',{nodeId:sourceId,start:ref.start+start,length} satisfies ContentReadRequest)).text:readInternalTranscript(context,session.id,{sourceId,start:ref.start+start,length}).text??'';
   return {text,total:ref.length};
 }});
 context.queries.register({type:'ai.workflow.requests@1',validate:(v):v is {runId:string;cardId:string;attempt:string;cursor?:number;requestId?:string;start?:number;length?:number}=>isRecord(v)&&['runId','cardId','attempt'].every(k=>collaborationId(v[k]))&&['cursor','start','length'].every(k=>v[k]===undefined||Number.isSafeInteger(v[k])&&Number(v[k])>=0)&&(v.length===undefined||Number(v.length)<=8192),handle:async input=>{
   const run=context.store.readValue<CollaborationRun>(NS,'run:'+input.runId),card=run?.graph.cards.find(c=>c.id===input.cardId);if(!card)throw new Error('运行中的助手不存在');
   return context.capabilities.request('ai.provider.requestTrace@2',{sessionId:card.sessionId,workflow:{version:1,runId:input.runId,cardId:input.cardId,attempt:input.attempt},cursor:input.cursor,requestId:input.requestId,start:input.start,length:input.length});
 }});
}

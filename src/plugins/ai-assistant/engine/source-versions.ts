import {isRecord,type PatchOperation,type PluginContext} from '../../../core/contracts.ts';
import {AI_COLLABORATION_NAMESPACE as NS,type CollaborationRun,type CollaborationSource} from '../../../protocols/ai-collaboration.ts';
import {isAssistantContextReport} from '../../../protocols/assistant-context.ts';
import {isWorkflowSourceArchive,isWorkflowSourceArchiveInput,SOURCE_VERSION_CHUNK,type WorkflowSourceArchive,type WorkflowSourceArchiveInput} from '../../../protocols/workflow-source-versions.ts';
import type {DocumentRevisionSnapshot} from '../../../protocols/files.ts';
import {scopeAssistantContext,assertAssistantSourceReads,assertAssistantAccessCurrent} from '../assistant-access.ts';
import {assertCollaborationSources,readCollaborationSource} from '../collaboration-sources.ts';

export const sourceArchiveKey=(runId:string,attempt:string)=>`source-version:${runId}:${attempt}`;
const chunkKey=(runId:string,digest:string)=>`source-version-chunk:${runId}:${digest}`;
const hash=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(text)))),b=>b.toString(16).padStart(2,'0')).join('');
const patch=(key:string,value:unknown):PatchOperation=>({op:'set',domain:'document',namespace:NS,key,value});
interface PreparedArchive {head:WorkflowSourceArchive;chunks:Map<string,string>;sources:CollaborationSource[];scope:PluginContext;epoch:number;report:string}
export function registerSourceVersions(context:PluginContext,options:{current():CollaborationRun|undefined;held():boolean}){
 const preparing=new Set<AbortController>();
 const cancelAll=()=>{for(const controller of preparing)controller.abort();preparing.clear();};
 context.resources.track('other',cancelAll);context.events.subscribe('document.replaced',cancelAll);
 const state=(input:WorkflowSourceArchiveInput)=>{
  const run=options.current(),task=run?.tasks[input.cardId],card=run?.graph.cards.find(c=>c.id===input.cardId);
  if(options.held()||!run||run.id!==input.runId||run.state!=='running'||!task||task.status!=='running'||task.stale||task.attempt!==input.attempt||task.lease?.id!==input.leaseId||!task.lease.started||!card)throw Error('保存资料版本的运行或授权已失效');
  const report=context.store.readValue<unknown>(NS,`context:${run.id}:${task.attempt}`);
  if(!isAssistantContextReport(report)||report.mode!=='execution'||report.status!=='ready'||report.cardId!==card.id||report.sessionId!==card.sessionId)throw Error('实际装配回执未就绪，不能保存历史资料');
  return {run,task,card,report};
 };
 context.commands.register({type:'ai.collaboration.sources.record@1',validate:isWorkflowSourceArchiveInput,
  // The caller is already an owned AI task. Claiming a second scheduler slot here would deadlock a full pool.
  // Core command preparation yields the formal lane; cancellation and lifetime remain resource-owned.
  prepare:{version:1,run:async(value):Promise<PreparedArchive>=>{
   const controller=new AbortController(),signal=controller.signal,cancelTimeout=context.resources.timeout(()=>controller.abort(Error('资料版本准备超时')),30000);preparing.add(controller);
   try{
   const input=value as WorkflowSourceArchiveInput,{run,task,card,report}=state(input),identity=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
   const scope=scopeAssistantContext(context,{sessionId:card.sessionId,memorySourceIds:card.memorySourceIds,explicitSourceIds:task.inputs.filter(s=>s.kind==='text').map(s=>s.id)});
   const items=report.items.filter(i=>['flow','reference','memory'].includes(i.category)&&['included','excerpt'].includes(i.status));
   if(items.length!==input.evidence.length||input.evidence.some(e=>!items.some(i=>i.id===e.id&&i.revision===e.revision&&i.includedCharacters===e.text.length)))throw Error('历史资料与实际采用范围不一致');
   const head:WorkflowSourceArchive={version:1,runId:run.id,cardId:card.id,attempt:task.attempt,createdAt:report.createdAt,sources:[]},chunks=new Map<string,string>(),sources:CollaborationSource[]=[];
   for(const item of items){
    signal.throwIfAborted();const source=task.inputs.find(s=>s.id===item.id&&s.revision===item.revision&&s.kind===(item.category==='memory'?'memory':'text'));
    if(!source||item.ranges.reduce((n,r)=>n+r.length,0)!==item.includedCharacters)throw Error('历史资料缺少本次真实来源或范围');
    await assertAssistantSourceReads(scope,[source.id],signal);let actualText='';
    for(const range of item.ranges){if(range.start+range.length>source.length)throw Error('资料范围超出来源');actualText+=await readCollaborationSource(scope,source,signal,range.start,range.length);}
    const evidence=input.evidence.find(e=>e.id===item.id&&e.revision===item.revision&&e.text===actualText);if(!evidence)throw Error('历史资料正文与实际来源不一致');
    const entry:WorkflowSourceArchive['sources'][number]={id:source.id,kind:source.kind,revision:source.revision,sourceLength:source.length,characters:evidence.text.length,ranges:structuredClone(item.ranges),chunks:[]};
    for(let start=0;start<evidence.text.length;start+=SOURCE_VERSION_CHUNK){signal.throwIfAborted();const text=evidence.text.slice(start,start+SOURCE_VERSION_CHUNK),digest=await hash(text);entry.chunks.push({digest,length:text.length});chunks.set(digest,text);}
    head.sources.push(entry);sources.push(source);
   }
   if(!isWorkflowSourceArchive(head))throw Error('历史资料版本结构无效');
   if(identity.identity?.version!==1)throw Error('书籍身份不可用，不能保存资料版本');
   return {head,chunks,sources,scope,epoch:identity.identity.epoch,report:JSON.stringify(report)};
   }finally{cancelTimeout();preparing.delete(controller);}
  }},
  handle:async(input,_envelope,prepared)=>{
   const ready=prepared as PreparedArchive,{run,report}=state(input),identity=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
   if(identity.identity?.version!==1||identity.identity.epoch!==ready.epoch||JSON.stringify(report)!==ready.report)throw Error('准备资料版本期间书籍或装配已变化');
   assertAssistantAccessCurrent(ready.scope);await assertAssistantSourceReads(ready.scope,ready.sources.map(s=>s.id));await assertCollaborationSources(ready.scope,ready.sources);
   const key=sourceArchiveKey(run.id,input.attempt),existing=context.store.readValue<unknown>(NS,key);
   if(existing!==undefined){if(!isWorkflowSourceArchive(existing)||JSON.stringify(existing)!==JSON.stringify(ready.head))throw Error('已保留的历史资料版本未知或不一致，原件未覆盖');return {};}
   const patches:PatchOperation[]=[];
   for(const [digest,text]of ready.chunks){const key=chunkKey(run.id,digest),existing=context.store.readValue<unknown>(NS,key);if(existing!==undefined){if(!isRecord(existing)||existing.version!==1||existing.text!==text)throw Error('历史资料分块未知或不一致，原件未覆盖');}else patches.push(patch(key,{version:1,text}));}
   return {transaction:{label:'保留本次实际采用的资料版本',history:false,patches:[...patches,patch(key,ready.head)],events:[{type:'ai.collaboration.telemetry@1',payload:{}}]}};
  },
 });
}
/** Human-facing range read only. Archive records are never registered as model context sources. */
export async function readArchivedSource(context:PluginContext,runId:string,attempt:string,source:CollaborationSource,start:number,length:number){
 const raw=context.store.readValue<unknown>(NS,sourceArchiveKey(runId,attempt));if(raw===undefined)return undefined;
 if(!isWorkflowSourceArchive(raw)||raw.runId!==runId||raw.attempt!==attempt)throw Error('历史资料目录版本或结构未知，原件已保留');
 const entry=raw.sources.find(s=>s.id===source.id&&s.revision===source.revision&&s.kind===source.kind);if(!entry)return undefined;
 if(entry.sourceLength!==source.length)throw Error('历史资料长度与冻结输入不一致');
 const end=Math.min(entry.characters,start+length),parts:string[]=[];let offset=0;
 for(const chunk of entry.chunks){const next=offset+chunk.length;if(start<next&&end>offset){const record=context.store.readValue<unknown>(NS,chunkKey(runId,chunk.digest));if(!isRecord(record)||record.version!==1||typeof record.text!=='string'||record.text.length!==chunk.length||await hash(record.text)!==chunk.digest)throw Error('历史资料分块缺失或校验失败，当前正文不能代替旧版本');parts.push(record.text.slice(Math.max(0,start-offset),Math.min(chunk.length,end-offset)));}offset=next;}
 return {text:parts.join(''),total:entry.characters,ranges:entry.ranges};
}
/** Manual adoption keeps the original material basis; it does not assemble or send a new model context. */
export function inheritSourceArchive(context:PluginContext,runId:string,cardId:string,previousAttempt:string,nextAttempt:string):PatchOperation[]{
 const record=context.store.readValue<unknown>(NS,sourceArchiveKey(runId,previousAttempt));if(record===undefined)return [];
 if(!isWorkflowSourceArchive(record)||record.runId!==runId||record.cardId!==cardId||record.attempt!==previousAttempt)throw Error('人工采用的历史资料版本未知，原件已保留');
 const key=sourceArchiveKey(runId,nextAttempt);if(context.store.readValue(NS,key)!==undefined)throw Error('人工采用的资料版本目标已存在，未覆盖');
 return [patch(key,{...record,attempt:nextAttempt})];
}

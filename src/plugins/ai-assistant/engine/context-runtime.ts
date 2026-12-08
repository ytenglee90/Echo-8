import type {DocumentRevisionSnapshot} from '../../../protocols/files.ts';
import {createId,isRecord,type PluginContext,type TaskHandle} from '../../../core/contracts.ts';
import {AI_COLLABORATION_NAMESPACE as NS,assertCollaborationGraph,collaborationId,type CollaborationGraph,type CollaborationRun,type CollaborationSource,type CollaborationTaskKey} from '../../../protocols/ai-collaboration.ts';
import {assertCollaborationExecutionOrder} from '../../../protocols/ai-collaboration-scheduling.ts';
import {loopBlocksDependency} from '../../../protocols/ai-collaboration-loop.ts';
import {isAssistantContextReport,type AssistantContextReport,type AssistantContextPage,type AssistantContextView} from '../../../protocols/assistant-context.ts';
import type {GroupRecord} from '../../../protocols/groups.ts';
import type {AIProviderCatalog} from '../../../protocols/ai.ts';
import {readAISkillCatalog} from '../skills-runtime.ts';
import {assertCollaborationBindings,changedCollaborationTasks} from '../collaboration-integrity.ts';
import {assertCollaborationSources} from '../collaboration-sources.ts';
import {initializeCollaborationLoops,resolveCollaborationLoopLimits} from '../collaboration-loops.ts';
import {assertAssistantAccessCurrent} from '../assistant-access.ts';
import {assembleAssistantContext,emptyContextReport,finishContextReport} from './context-assembly.ts';
import {contextGraphSignature,resolveAssistantContextInputs} from './context-inputs.ts';
import {assertAssistantOutputOrder} from './output-conflicts.ts';

const CHANGED='ai.context.changed@1',PAGE=20;
interface Preview {report:AssistantContextReport;signature:string;sources:CollaborationSource[];groups:Array<{id:string;revision:number;memberIds:string[]}>;access?:()=>void;stale?:boolean;id:string}
export function registerAssistantContextRuntime(context:PluginContext,options:{graph():CollaborationGraph;current():CollaborationRun|undefined;held():boolean}){
  const previews=new Map<string,Preview>();let job:{id:string;cardId:string;identity:Promise<DocumentRevisionSnapshot>;handle:TaskHandle<Preview>}|undefined;
  const emit=()=>context.signals.emit(CHANGED);
  const released=(id:string,cardId:string)=>{const run=options.current();return !!run&&run.tasks[id]?.status==='published'&&!run.tasks[id]?.stale&&!loopBlocksDependency(run,id,cardId);};
  const cancel=()=>{const previous=job;job=undefined;previous?.handle.cancel();emit();};
  context.resources.track('other',()=>{cancel();previews.clear();});
  const page=(report:AssistantContextReport,offset:number,stale=false):AssistantContextPage=>({...report,items:report.items.slice(offset,offset+PAGE),totalItems:report.items.length,...offset+PAGE<report.items.length?{nextOffset:offset+PAGE}:{},...stale?{stale:true}:{}});
  const build=async(cardId:string,id:string,signal:AbortSignal):Promise<Preview>=>{
    const graph=structuredClone(options.graph()),card=graph.cards.find(c=>c.id===cardId);if(!card)throw new Error('助手卡不存在');
    const signature=contextGraphSignature(graph),fallback=emptyContextReport(card,'preview');let report=fallback,sources:CollaborationSource[]=[],groups:Preview['groups']=[],access:Preview['access'];
    const check=async(code:string,work:()=>unknown|Promise<unknown>)=>{try{await work();}catch(error){signal.throwIfAborted();fallback.issues.push({code,severity:'error',message:String(error instanceof Error?error.message:error).slice(0,2000)});}};
    const current=options.current();
    await check('graph',()=>{assertCollaborationGraph(graph);assertCollaborationExecutionOrder(graph);});
    await check('bindings',()=>assertCollaborationBindings(context,graph,current));
    await check('output-conflict',async()=>{
      const groups=graph.cards.some(c=>c.objectBindings?.outputGroupId)?await context.capabilities.request<GroupRecord[]>('groups.list@1',undefined,signal):[];
      assertAssistantOutputOrder(graph,graph.cards.map(c=>({cardId:c.id,outputIds:[...new Set([...c.outputNodeIds??[],...groups.find(g=>g.id===c.objectBindings?.outputGroupId)?.memberIds??[]])]})));
    });
    if(card.loopEnabled&&!card.loop)fallback.issues.push({code:'loop-missing',severity:'error',message:'循环线尚未连接，请选择循环起点或关闭循环执行'});
    const useCurrent=current?.state==='running'&&contextGraphSignature(current.graph)===signature;
    const run:CollaborationRun=useCurrent?structuredClone(current):{version:1,id:'context-preview',createdAt:Date.now(),state:'running',paused:true,graph,tasks:Object.fromEntries(graph.cards.map(c=>[c.id,{cardId:c.id,attempt:'preview-'+c.id,status:'waiting',inputs:[],outputs:[]}]))};
    if(!useCurrent)initializeCollaborationLoops(run);
    else await check('upstream-revision',async()=>{const changed=await changedCollaborationTasks(context,run);for(const [id,reason]of changed)if(run.tasks[id])run.tasks[id]!.stale={version:1,...reason,at:Date.now()};});
    await check('loop-settings',()=>resolveCollaborationLoopLimits(context,run));
    await check('inputs',async()=>{
      let task=run.tasks[card.id]!;if(task.status==='published')task={cardId:card.id,attempt:'preview-'+card.id,status:'waiting',inputs:[],outputs:[]};
      const resolved=await resolveAssistantContextInputs(context,run,card,task,signal);sources=resolved.task.inputs;groups=resolved.task.groups??[];
      const assembled=await assembleAssistantContext(context,resolved.work,sources,id,signal,{mode:'preview',issues:[...fallback.issues,...resolved.issues],items:resolved.items,connectedIds:resolved.task.groups?.filter(g=>card.objectBindings?.inputGroupIds.includes(g.id)).flatMap(g=>g.memberIds),previousIds:[...resolved.task.previousOutputs?.sources??[],...resolved.task.outputs].map(s=>s.id)});report=assembled.report;access=()=>assertAssistantAccessCurrent(assembled.context);
    });
    if(report!==fallback)for(const issue of fallback.issues)if(!report.issues.some(i=>i.code===issue.code&&i.message===issue.message))report.issues.push(issue);
    finishContextReport(report);signal.throwIfAborted();return {id,report,signature,sources,groups,access};
  };
  const start=(cardId:string)=>{
    cancel();const id=createId('context-preview'),identity=context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');
    const handle=context.tasks.schedule<Preview>({category:'ai-context-preview',label:'助手卡上下文试运行',priority:10,timeoutMs:30000,maxRetries:0,run:signal=>build(cardId,id,signal)});
    job={id,cardId,identity,handle};void handle.result.catch(()=>{if(job?.id===id){job=undefined;emit();}});emit();return handle.result;
  };
  context.commands.register({type:'ai.context.preview@1',validate:(v):v is {version:1;cardId:string}=>isRecord(v)&&v.version===1&&collaborationId(v.cardId)&&Object.keys(v).every(k=>['version','cardId'].includes(k)),prepare:{version:1,run:input=>start((input as {cardId:string}).cardId)},handle:async(_input,_envelope,value)=>{
    const ready=value as Preview;if(job?.id!==ready.id)throw new Error('上下文试运行已取消或失效');
    try{
      const initial=(await job.identity).identity,current=(await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision')).identity;
      if(!initial||!current||initial.version!==1||current.version!==1||initial.epoch!==current.epoch)throw new Error('预检期间书籍已替换，结果已失效');
      if(contextGraphSignature(options.graph())!==ready.signature||ready.report.items.some(i=>i.status==='waiting'&&released(i.id,ready.report.cardId)))ready.stale=true;
      try{
        ready.access?.();await assertCollaborationSources(context,ready.sources);const catalog=await readAISkillCatalog(context);
        if(ready.report.skills.some(s=>!catalog.some(c=>c.id===s.id&&c.revision===s.revision)))ready.stale=true;
        if(ready.groups.length){const groups=await context.capabilities.request<GroupRecord[]>('groups.list@1');if(ready.groups.some(g=>{const now=groups.find(n=>n.id===g.id);return !now||now.revision!==g.revision||JSON.stringify(now.memberIds)!==JSON.stringify(g.memberIds);}))ready.stale=true;}
        if(ready.report.model){const catalog=await context.capabilities.request<AIProviderCatalog>('ai.provider.catalog@1');const current=catalog.options.find(p=>p.id===ready.report.model!.id);if(!current||current.model!==ready.report.model.model||current.contextWindowTokens!==ready.report.model.configuredWindowTokens)ready.stale=true;}
      }catch{ready.stale=true;}
      previews.delete(ready.report.cardId);previews.set(ready.report.cardId,{...ready,access:undefined});while(previews.size>10)previews.delete(previews.keys().next().value!);
      return {};
    }finally{job=undefined;emit();}
  }});
  context.commands.register({type:'ai.context.cancel@1',validate:(v):v is {id:string}=>isRecord(v)&&collaborationId(v.id)&&Object.keys(v).every(k=>k==='id'),handle:input=>{if(job?.id===input.id)cancel();else for(const [id,p]of previews)if(p.id===input.id)previews.delete(id);emit();return {};}});
  context.commands.register({type:'ai.collaboration.context.record@1',validate:(v):v is CollaborationTaskKey&{version:1;leaseId:string;report:AssistantContextReport}=>isRecord(v)&&v.version===1&&['runId','cardId','attempt','leaseId'].every(k=>collaborationId(v[k]))&&Object.keys(v).every(k=>['version','runId','cardId','attempt','leaseId','report'].includes(k))&&isAssistantContextReport(v.report),handle:input=>{
    const run=options.current(),task=run?.tasks[input.cardId],card=run?.graph.cards.find(c=>c.id===input.cardId),plan=run?.engine?.cards.find(c=>c.cardId===input.cardId);
    if(options.held()||run?.id!==input.runId||run.state!=='running'||!task||task.status!=='running'||task.attempt!==input.attempt||task.lease?.id!==input.leaseId||!task.lease.started||task.stale||!card||input.report.mode!=='execution'||input.report.cardId!==card.id||input.report.sessionId!==card.sessionId)throw new Error('上下文装配回执的运行或授权已失效');
    if(input.report.skills.some(s=>!plan?.skills.some(p=>p.id===s.id&&p.revision===s.revision))||input.report.status==='ready'&&input.report.skills.length!==plan?.skills.length)throw new Error('上下文装配技能与冻结计划不一致');
    const budget=input.report.budget;if(input.report.status==='ready'&&(budget.inputTokens+budget.outputTokens+budget.reserveTokens>budget.windowTokens||budget.outputTokens<budget.minimumOutputTokens||budget.sourceCharacters>budget.sourceCharacterLimit||input.report.allocations.reduce((n,a)=>n+a.tokens,0)!==budget.inputTokens))throw new Error('上下文装配预算不一致');
    for(const item of input.report.items.filter(i=>['flow','reference','memory'].includes(i.category)&&i.status!=='waiting'))if(!task.inputs.some(s=>s.id===item.id&&s.revision===item.revision&&s.length===item.characters))throw new Error('上下文装配来源与本次真实输入不一致');
    const existing=context.store.readValue(NS,`context:${run.id}:${task.attempt}`);if(existing){if(JSON.stringify(existing)!==JSON.stringify(input.report))throw new Error('本次尝试的首次上下文装配已记录，不能覆盖为不同结果');return {};}
    return {transaction:{label:'记录助手卡实际上下文装配',history:false,patches:[{op:'set',domain:'document',namespace:NS,key:`context:${run.id}:${task.attempt}`,value:input.report}],events:[{type:'ai.collaboration.telemetry@1',payload:{}}]}};
  }});
  context.queries.register({type:'ai.context.state@1',validate:(v):v is {cardId:string;offset?:number}=>isRecord(v)&&collaborationId(v.cardId)&&Object.keys(v).every(k=>['cardId','offset'].includes(k))&&(v.offset===undefined||Number.isSafeInteger(v.offset)&&Number(v.offset)>=0&&Number(v.offset)<=2200),handle:(input):AssistantContextView=>{
    const preview=previews.get(input.cardId),run=options.current(),task=run?.tasks[input.cardId],attempt=task?.execution?task.attempt:task?.sequence?.completed.at(-1)?.attempt??task?.attempt;
    const actual=run&&attempt?context.store.readValue<unknown>(NS,`context:${run.id}:${attempt}`):undefined,offset=input.offset??0;
    return {version:1,cardId:input.cardId,...job?.cardId===input.cardId?{preparing:{id:job.id}}:{},...preview?{preview:page(preview.report,offset,preview.stale)}:{},...actual&&isAssistantContextReport(actual)?{actual:page(actual,offset)}:{},...actual&&!isAssistantContextReport(actual)?{error:'未知上下文回执版本或格式，原记录已保留'}:{}};
  }});
  const invalidate=(all=false,ids:string[]=[])=>{let changed=false;for(const p of previews.values())if(!p.stale&&(all||contextGraphSignature(options.graph())!==p.signature||p.groups.some(g=>ids.includes(g.id))||p.report.items.some(i=>ids.includes(i.id)||i.status==='waiting'&&released(i.id,p.report.cardId)))){p.stale=true;changed=true;}if(changed)emit();};
  for(const type of ['content.changed','node.renamed','node.presentation.changed','nodes.deleted','group.members.changed','group.ungrouped','ai.skills.changed@1','ai.memory.updated','ai.toolsAccess.changed@1'] as const)context.events.subscribe(type,envelope=>{const p=isRecord(envelope.payload)?envelope.payload:{},ids=['id','nodeId','groupId','sourceId','ids','nodeIds'].flatMap(k=>Array.isArray(p[k])?p[k].filter(v=>typeof v==='string'):typeof p[k]==='string'?[p[k]]:[]) as string[];invalidate(!ids.length,ids);});
  context.events.subscribe('ai.collaboration.changed@1',()=>invalidate());
  context.events.subscribe('history.changed',envelope=>{if(envelope.sourcePlugin!=='core.persistence'){cancel();invalidate(true);}});
  context.events.subscribe('document.replaced',envelope=>{const previous=job,payload=envelope.payload as {identity?:{version:1;epoch:number}};if(previous)void previous.identity.then(snapshot=>{const identity=snapshot.identity;if(job===previous&&(!identity||payload.identity?.version!==1||identity.epoch<payload.identity.epoch))cancel();}).catch(()=>{if(job===previous)cancel();});previews.clear();emit();});
  context.signals.subscribe('ai.provider.changed',()=>invalidate(true));
}

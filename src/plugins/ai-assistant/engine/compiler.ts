import {assertAssistantOutputOrder} from './output-conflicts.ts';
import {AssistantFault} from '../../../protocols/assistant-fault.ts';
import type {PluginContext} from '../../../core/contracts.ts';
import type {AssistantEnginePlan} from '../../../protocols/assistant-card-engine.ts';
import type {CollaborationGraph,CollaborationRun} from '../../../protocols/ai-collaboration.ts';
import type {GroupRecord} from '../../../protocols/groups.ts';
import {readAISkillCatalog,type ResolvedAISkillDetails} from '../skills-runtime.ts';
import {readAssistantRules} from './skill-rules.ts';
import {collaborationTextSources} from '../collaboration-generation.ts';
import {readWorkflowModelCatalog,selectWorkflowModel} from './model-admission.ts';
import {inspectAcceptanceMaterials} from './acceptance.ts';

export const LEGACY_CHECK_NOTICE='旧交接检查已归档，请转换为技能并按画布连接配置检查流程；引擎不再执行独立业务审校';

export async function compileAssistantEngine(context:PluginContext,graph:CollaborationGraph,signal?:AbortSignal):Promise<AssistantEnginePlan> {
  const scopeId=context.store.readValue<{id:string}>('aiCollaboration','toolsScope@1')?.id;if(!scopeId)throw new Error('书籍执行身份缺失');
  const providers=await readWorkflowModelCatalog(context,signal);
  const catalog=await readAISkillCatalog(context,signal);
  const groups=graph.cards.some(c=>c.objectBindings)?await context.capabilities.request<GroupRecord[]>('groups.list@1',undefined,signal):[];
  const cache={catalog,details:new Map<string,ResolvedAISkillDetails>()};
  const cards:AssistantEnginePlan['cards']=[];
  for(const card of graph.cards){
    if(card.qualityGate||card.legacyCheck)throw new Error(LEGACY_CHECK_NOTICE);
    if(!card.agentOptions.skillIds.length)throw new Error(`${card.name}尚未选择技能，请先选择负责本项任务的技能`);
    const rules=await readAssistantRules(context,card,signal??new AbortController().signal,cache);
    const skills=rules.catalog.map(({id,revision})=>({id,revision})),outputContracts=rules.contracts,contextPolicy=rules.policy;
    const ids=[...new Set([...card.objectBindings?.inputGroupIds??[],...card.objectBindings?.outputGroupId?[card.objectBindings.outputGroupId]:[]])];
    const bindings=ids.map(id=>{const g=groups.find(g=>g.id===id);if(!g)throw new Error('绑定的群组已不存在');return {id,memberIds:[...g.memberIds]};});
    const outputIds=[...new Set([...bindings.find(g=>g.id===card.objectBindings?.outputGroupId)?.memberIds??[],...card.outputNodeIds??[]])];
    if(outputIds.length>20)throw new Error('每张卡最多绑定20份成果，请拆分任务');
    const sourceIds=[...new Set([...card.inputNodeIds,...bindings.filter(g=>card.objectBindings?.inputGroupIds.includes(g.id)).flatMap(g=>g.memberIds),...outputIds])];
    const provider=selectWorkflowModel(providers,card.providerId);
    const sources=await collaborationTextSources(context,sourceIds,signal),connected=[...card.inputNodeIds,...bindings.filter(g=>card.objectBindings?.inputGroupIds.includes(g.id)).flatMap(g=>g.memberIds)];
    const potential=[...sources,...card.upstreamIds.flatMap(id=>graph.cards.find(c=>c.id===id)?.outputTitles.map((title,i)=>({id:id+':'+i,revision:0,title,length:1,kind:'text' as const,relation:'flow' as const}))??[])];
    const missing=inspectAcceptanceMaterials({...card,inputNodeIds:connected},potential,rules.acceptance).filter(i=>i.severity==='error');if(missing.length)throw new AssistantFault(missing[0]!.code,card.name+'：'+missing[0]!.message,'missing-target','locate-or-clarify');
    cards.push({modelAdmission:{version:1,mode:providers?'catalog':'adapter'},...provider?{provider:{id:provider.id,model:provider.model,platform:provider.platform,contextWindowTokens:provider.contextWindowTokens,...provider.configurationFingerprint?{configurationFingerprint:provider.configurationFingerprint}:{}}}:{},cardId:card.id,skills,outputContracts,contextPolicy,...rules.acceptance.length?{acceptance:rules.acceptance}:{},sources,groups:bindings,outputIds});
  }
  assertAssistantOutputOrder(graph,cards);
  const storage=await context.capabilities.request<{version:1;mode:'journal'|'session'}>('persistence.barrier@1',undefined,signal);signal?.throwIfAborted();
  return {version:1,scopeId,graphRevision:graph.revision,storageMode:storage.mode,cards};
}

/** Only explicit upstream publications may advance a frozen input's revision. */
export async function assertEngineCardSources(context:PluginContext,run:CollaborationRun,cardId:string):Promise<void>{
  if(!run.engine)throw new Error('旧执行记录已暂停，请保留成果并重新启动技能驱动流程');
  const plan=run.engine.cards.find(c=>c.cardId===cardId);if(!plan)throw new Error('执行计划缺少当前助手');
  const ancestors=new Set<string>();
  const visit=(id:string)=>{for(const parent of run.graph.cards.find(c=>c.id===id)?.upstreamIds??[])if(!ancestors.has(parent)){ancestors.add(parent);visit(parent);}};visit(cardId);
  const current=await collaborationTextSources(context,plan.sources.map(s=>s.id));
  for(const old of plan.sources){
    const now=current.find(s=>s.id===old.id)!;
    const priorAttempts=Object.values(run.loops??{}).flatMap(loop=>loop.history.at(-1)?.attempts.filter(item=>item.cardId===cardId)??[]);
    const priorPublications=priorAttempts.flatMap(item=>context.store.readValue<{outputs:CollaborationRun['tasks'][string]['outputs']}>('aiCollaboration',`attempt:${run.id}:${item.attempt}`)?.outputs??[]);
    const previousOwn=[...priorPublications,...run.tasks[cardId]?.sequence?.completed.flatMap(item=>item.outputs)??[],...run.graph.cards.filter(c=>c.loop?.entryId===cardId).flatMap(c=>run.loops?.[c.id]?.entryOutputs??[])].filter(s=>s.id===old.id);
    const permitted=[old,...previousOwn,...[...ancestors].flatMap(id=>run.tasks[id]?.status==='published'?run.tasks[id]!.outputs.filter(s=>s.id===old.id):[])];
    if(!permitted.some(s=>s.revision===now.revision&&s.length===now.length&&JSON.stringify(s.content)===JSON.stringify(now.content)&&(!s.content||s.title===now.title)))throw new Error('启动后输入或目标已变化，请重跑受影响任务');
  }
  if(plan.groups.length){const groups=await context.capabilities.request<GroupRecord[]>('groups.list@1');for(const old of plan.groups)if(JSON.stringify(groups.find(g=>g.id===old.id)?.memberIds)!==JSON.stringify(old.memberIds))throw new Error('启动后群组成员已变化，请重跑受影响任务');}
}

export async function assertEngineModel(context:PluginContext,run:CollaborationRun,cardId:string){
  const plan=run.engine?.cards.find(card=>card.cardId===cardId),expected=plan?.provider,catalog=await readWorkflowModelCatalog(context);
  if(!expected){if(catalog&&plan?.modelAdmission?.mode==='adapter')throw new AssistantFault('model-binding-changed','运行采用的模型适配器已变化，请保留成果并重新启动流程','stale-evidence','reobserve');return;}
  const current=selectWorkflowModel(catalog,expected.id);
  if(!current||current.model!==expected.model||current.platform!==expected.platform||current.contextWindowTokens!==expected.contextWindowTokens||expected.configurationFingerprint!==undefined&&current.configurationFingerprint!==expected.configurationFingerprint)throw new AssistantFault('model-binding-changed','运行采用的模型配置已变化，请保留成果并重新启动流程','stale-evidence','reobserve');
}

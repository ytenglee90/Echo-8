import {createId,type PluginContext,type CommandOutcome,type CommandRegistration} from '../../core/contracts.ts';
import type {CollaborationCard,CollaborationRun,CollaborationTaskKey,CollaborationSource} from '../../protocols/ai-collaboration.ts';
import {collaborationLoopMembers,collaborationLoopGroups,collaborationLoopAncestors,collaborationLoopDescendants,collaborationLoopsContaining,collaborationRunComplete,isLoopVerdict} from '../../protocols/ai-collaboration-loop.ts';
import {collaborationLoopReady} from '../../protocols/ai-collaboration-scheduling.ts';
import type {CanvasControlAction,CanvasOperationReceipt} from '../../protocols/canvas-control.ts';
import {assertCollaborationSources,collaborationTextSnapshot,collaborationTextSources,readCollaborationSource} from './collaboration-generation.ts';
import {assertCollaborationBindings,changedCollaborationTasks,invalidateCollaboration} from './collaboration-integrity.ts';
import {advanceWorkflowProgress,workflowProgressStop} from '../../protocols/workflow-progress.ts';
import {prepareLoopProgress,loopProgressAttempts,type PreparedLoopProgress} from './engine/loop-progress.ts';
import type {CollaborationLedger} from '../../protocols/ai-collaboration-execution.ts';
import {agentToolFailure} from './agent-failures.ts';

export function initializeCollaborationLoops(run:CollaborationRun):void{
  const controllers=run.graph.cards.filter(card=>card.loop);
  if(controllers.length)run.loops=Object.fromEntries(controllers.map(card=>[card.id,{version:2,round:1,status:'active',history:[]}]));
}
export async function resolveCollaborationLoopLimits(context:PluginContext,run:CollaborationRun,controllerIds?:ReadonlySet<string>):Promise<void>{
  for(const card of run.graph.cards){
    if(!card.loop?.roundSource||controllerIds&&!controllerIds.has(card.id))continue;
    const [source]=await collaborationTextSources(context,[card.loop.roundSource.nodeId]);
    if(!source||source.length>32)throw new Error('循环轮数文本必须只包含 1–10 的整数');
    const value=(await readCollaborationSource(context,source,new AbortController().signal)).trim();
    if(!/^(?:[1-9]|10)$/u.test(value))throw new Error('循环轮数文本必须只包含 1–10 的整数');
    await assertCollaborationSources(context,[source]);
    card.loop={...card.loop,maxRounds:Number(value)};
    if(!run.loops?.[card.id])throw new Error('循环轮数来源缺少执行记录');
    run.loops[card.id]!.limitSource=source;
  }
}
export function loopFeedbackInputs(run:CollaborationRun,card:CollaborationCard):CollaborationSource[]{
  return run.graph.cards.filter(item=>item.loop?.entryId===card.id).flatMap(controller=>{
    const state=run.loops?.[controller.id];if(!state)return [];
    const index=run.tasks[card.id]?.sequence?.completed.length??0,prior=card.sequence?state.entryOutputs?.slice(index,index+1):state.entryOutputs;
    return [...prior??[],...state.feedbackSource?[state.feedbackSource]:[]].map(source=>run.tasks[card.id]?.outputs.find(output=>output.id===source.id)??source);
  }).filter((source,index,all)=>all.findIndex(item=>item.id===source.id)===index);
}
export function loopWorkCard(run:CollaborationRun,card:CollaborationCard):CollaborationCard{
  const contexts=collaborationLoopsContaining(run.graph,card.id).filter(controller=>run.loops?.[controller.id]?.status==='active');
  return contexts.length?{...card,instruction:card.instruction+contexts.map(controller=>`\n${controller.name}循环第 ${run.loops![controller.id]!.round}/${controller.loop!.maxRounds} 轮。${controller.id===card.id?'根据本助手已选技能的规则审查本轮真实上游成果，明确提交是否通过及修改意见。':'保留任务要求及已确认事实，结合上一轮自己的成果和验收修改意见完成本轮工作。'}`).join('')} :card;
}

export function registerCollaborationLoops(context:PluginContext,options:{
  graph():CollaborationRun['graph'];
  current():CollaborationRun|undefined;held():boolean;
  register(registration:CommandRegistration):void;
  save(run:CollaborationRun,label:string,history?:boolean):CommandOutcome;
  execute(outcome:CommandOutcome,actions:CanvasControlAction[],finalize:(receipt:CanvasOperationReceipt)=>Promise<CommandOutcome>):Promise<CommandOutcome>;
}){
  const pending=new Set<string>();context.resources.track('other',()=>pending.clear());
  options.register({type:'ai.collaboration.loop.advance@1',prepare:{version:1,run:async raw=>{const input=raw as CollaborationTaskKey,run=options.current(),group=run&&collaborationLoopGroups(run.graph).find(g=>g.controllers[0]?.id===input.cardId),policy=run&&context.store.readValue<CollaborationLedger>('aiCollaboration','execution:'+run.id)?.policy.progressPolicy;if(!run||run.paused||!group||!policy||!collaborationLoopReady(run,input.cardId)||group.controllers.every(c=>run.tasks[c.id]!.loopVerdict?.passed))return undefined;return context.tasks.schedule({category:'workflow-progress-preview',priority:18,timeoutMs:30000,maxRetries:0,run:signal=>prepareLoopProgress(context,run,group,signal)}).result;}},validate:(v):v is CollaborationTaskKey=>typeof v==='object'&&v!==null&&['runId','cardId','attempt'].every(key=>typeof (v as Record<string,unknown>)[key]==='string'),handle:async (raw,_envelope,prepared)=>{
    const input=raw as CollaborationTaskKey;
    pending.delete(input.attempt);const current=options.current();
    if(!current||current.id!==input.runId||current.state!=='running'||current.paused||options.held())return {};
    const run=structuredClone(current),group=collaborationLoopGroups(run.graph).find(group=>group.controllers[0]?.id===input.cardId),controller=group?.controllers[0],task=run.tasks[input.cardId];
    if(!group||!controller?.loop||!task||task.attempt!==input.attempt||!collaborationLoopReady(run,input.cardId))return {};
    try{
      await assertCollaborationBindings(context,options.graph(),current);
      const invalid=await changedCollaborationTasks(context,current);if(invalid.size){invalidateCollaboration(run,invalid);return options.save(run,'循环判定依据已变化，保留成果并暂停',true);}
      const members=[...group.members],round=run.loops![controller.id]!.round;
      const descendants=collaborationLoopDescendants(run.graph,controller.id);
      for(const peer of group.controllers){const report=run.tasks[peer.id]!;if(!isLoopVerdict(report.loopVerdict))throw new Error(`${peer.name}的循环验收结果缺失或格式无效，未开始下一轮`);await assertCollaborationSources(context,[...report.inputs.map(source=>report.outputs.find(output=>output.id===source.id)??source),...report.outputs]);}
      const undetermined=group.controllers.filter(peer=>run.tasks[peer.id]!.loopVerdict!.resolution?.status==='undetermined');
      if(undetermined.length){run.paused=true;for(const peer of undetermined){run.tasks[peer.id]!.status='failed';run.tasks[peer.id]!.failure={version:1,code:'acceptance-undetermined',category:'missing-target',recovery:'locate-or-clarify',writeConfirmed:false};run.tasks[peer.id]!.error='验收无法判断，请补充资料或技能后明确重试：'+run.tasks[peer.id]!.loopVerdict!.feedback;}return options.save(run,'验收缺少依据，保留成果并暂停',true);}
      const progressPolicy=context.store.readValue<CollaborationLedger>('aiCollaboration','execution:'+run.id)?.policy.progressPolicy;
      if(progressPolicy&&group.controllers.some(peer=>!run.tasks[peer.id]!.loopVerdict!.passed)){
        const checked=prepared as PreparedLoopProgress|undefined;if(!checked||checked.runId!==run.id||checked.attempts!==loopProgressAttempts(run,group))throw new Error('无进展检查的来源或尝试已变化，请重新检查后继续');
        for(const peer of group.controllers.filter(peer=>!run.tasks[peer.id]!.loopVerdict!.passed)){
          const report=run.tasks[peer.id]!,state=run.loops![peer.id]!,progress=advanceWorkflowProgress(state.progress,report.attempt,checked.outputDigest,checked.findings[peer.id]!);state.progress=progress;
          const reason=workflowProgressStop(progress,progressPolicy);if(reason){run.paused=true;report.status='failed';report.error=reason+'，已暂停返工；成果、验收和用量现场保留，请修改稿件或调整阈值后明确继续';report.failure={version:1,code:'workflow-no-progress',category:'invalid-arguments',recovery:'correct-arguments',writeConfirmed:false};return options.save(run,'返工没有进展，保留现场并暂停',true);}
        }
      }
      for(const peer of group.controllers){
        const state=run.loops![peer.id]!,report=run.tasks[peer.id]!;state.version=2;
        state.history.push({round:state.round,verdict:structuredClone(report.loopVerdict!),attempts:collaborationLoopMembers(run.graph,peer.id).map(cardId=>({cardId,attempt:run.tasks[cardId]!.attempt}))});state.processedAttempt=report.attempt;
      }
      const rejected=group.controllers.filter(peer=>!run.tasks[peer.id]!.loopVerdict!.passed);
      if(!rejected.length){for(const peer of group.controllers)run.loops![peer.id]!.status='passed';if(collaborationRunComplete(run))run.state='completed';return options.save(run,'全部循环验收通过，放行下游',true);}
      const feedback=rejected.map(peer=>`${peer.name}：${run.tasks[peer.id]!.loopVerdict!.feedback}`).join('\n');
      const limited=group.controllers.find(peer=>round>=peer.loop!.maxRounds);
      if(limited){
        run.paused=true;
        for(const peer of group.controllers){run.loops![peer.id]!.status=round>=peer.loop!.maxRounds?'exhausted':'blocked';run.tasks[peer.id]!.status='failed';run.tasks[peer.id]!.error=`循环已达到 ${limited.loop!.maxRounds} 轮，仍未全部通过：${feedback}。请停止流程后调整循环设置再运行。`;}
        return options.save(run,'共同循环达到轮数上限，保留成果并暂停',true);
      }
      const names=group.controllers.map(peer=>peer.name).join('、').slice(0,80);
      const caption=await context.capabilities.request<{resolvedTitle:string}>('content.createPlan@1',{title:`${names} · 第${round}轮修改意见`});
      const actions:CanvasControlAction[]=[{type:'create-node',ref:'loop-feedback',title:caption.resolvedTitle,text:`循环判断依据：验收助手本轮已选技能。\n\n第 ${round} 轮未通过，下一轮修改意见：\n${feedback}`,x:controller.x+340,y:controller.y+240+round*160}];
      const action=actions[0] as Extract<CanvasControlAction,{type:'create-node'}>;
      for(const peer of group.controllers){const state=run.loops![peer.id]!;state.entryOutputs=structuredClone(run.tasks[peer.loop!.entryId]!.outputs);state.feedbackSource={id:'loop-feedback',revision:1,title:action.title!,length:action.text!.length,kind:'text'};state.round++;}
      for(const child of descendants){
        const previous=run.loops![child.id]!;
        const ancestors=collaborationLoopAncestors(current.graph,child.id).map(parent=>({controllerId:parent.id,round:current.loops![parent.id]!.round}));
        const archived={version:1 as const,ancestors,round:previous.round,status:'passed' as const,history:structuredClone(previous.history)};
        run.loops![child.id]={version:2,round:1,status:'active',history:[],previousCycles:[...previous.previousCycles??[],archived],...previous.limitSource?{limitSource:previous.limitSource}:{}};
      }
      // Previous-cycle references are context, never outputs of the new attempt.
      for(const id of members)run.tasks[id]={cardId:id,attempt:createId('collaboration-task'),status:'waiting',inputs:[],outputs:[],previousOutputs:{version:1,sources:structuredClone(run.tasks[id]!.outputs)}};
      return await options.execute(options.save(run,'登记循环修改意见并开始下一轮',true),actions,async receipt=>{
        const node=receipt.nodes.find(node=>node.id===receipt.created['loop-feedback']);if(!node)throw new Error('循环修改意见未实际保存');
        for(const peer of group.controllers)run.loops![peer.id]!.feedbackSource=collaborationTextSnapshot(node);
        return options.save(run,'登记循环修改意见并开始下一轮',true);
      });
    }catch(error){const failed=structuredClone(current);failed.paused=true;failed.tasks[input.cardId]!.status='failed';failed.tasks[input.cardId]!.failure=agentToolFailure(error,'loop').failure as import('../../protocols/assistant-fault.ts').AssistantFailure;failed.tasks[input.cardId]!.error=error instanceof Error?error.message:'循环交接失败';return options.save(failed,'循环交接暂停');}
  }});
  return {schedule(run:CollaborationRun){if(run.paused||options.held())return;for(const controller of run.graph.cards.filter(card=>card.loop)){const task=run.tasks[controller.id];if(task&&collaborationLoopReady(run,controller.id)&&!pending.has(task.attempt)){pending.add(task.attempt);context.commands.defer('ai.collaboration.loop.advance@1',{runId:run.id,cardId:controller.id,attempt:task.attempt});}}}};
}

import {collaborationDependencies,type CollaborationState} from '../../protocols/ai-collaboration.ts';
import type {AIExecutionKind,AIExecutionView} from '../../protocols/ai-execution.ts';
import {loopBlocksDependency,collaborationLoopsContaining} from '../../protocols/ai-collaboration-loop.ts';
import {isDailyProviderQuota,DAILY_PROVIDER_QUOTA_HELP} from '../../protocols/assistant-fault.ts';

export const EXECUTION_STEP_NAMES: Record<AIExecutionKind,string> = {sources:'读取资料',skills:'读取技能规则',generate:'生成成果',review:'检查成果',save:'保存成果',deliver:'交付成果',tool:'调用工具'};
export function projectExecution(state:CollaborationState,sessionId:string,offset=0):AIExecutionView {
  const card=state.graph.cards.find(card=>card.sessionId===sessionId),run=state.run,task=card&&run?.tasks[card.id];
  const base:AIExecutionView={version:1,sessionId,cardId:card?.id,sequence:task?.execution?.sequence??0,status:'idle',current:'task',label:'待执行 · 等待任务',steps:[],inputs:[],outputs:[]};
  if(!task||!run||!run.graph.cards.some(c=>c.id===card?.id&&c.sessionId===sessionId))return base;
  const steps=task.execution?.steps??[],current=steps.findLast(s=>s.status==='running')?.kind??steps.at(-1)?.kind??(task.delivery?'save':'task');
  const view:AIExecutionView={...base,runId:run.id,attempt:task.attempt,current,steps:steps.slice(offset,offset+20),totalSteps:steps.length,...offset+20<steps.length?{nextOffset:offset+20}:{},inputs:task.inputs.slice(0,100),outputs:task.outputs.slice(0,20),legacy:!task.execution,detail:task.error??task.stale?.reason};
  const name=current==='task'?'处理任务':EXECUTION_STEP_NAMES[current];
  const scopes=collaborationLoopsContaining(run.graph,card!.id),loopController=scopes.find(item=>item.id===card!.id&&run.loops?.[item.id]?.status==='active')??scopes.find(item=>run.loops?.[item.id]?.status==='active')??scopes.find(item=>item.id===card!.id)??scopes[0],loop=loopController&&run.loops?.[loopController.id];
  if(loop&&loop.status!=='passed'&&task.status==='published')return {...view,status:run.state==='cancelled'?'cancelled':run.paused?'paused':'waiting',current:'review',label:run.state==='cancelled'?'已停止 · 保留本轮成果':run.paused?`已暂停 · 循环第 ${loop.round} 轮`:`循环第 ${loop.round}/${loopController!.loop!.maxRounds} 轮 · 等待本轮验收`};
  if(task.stale)return {...view,status:'paused',label:'已暂停 · 资料需要重新核对'};
  if(task.status==='published')return {...view,status:'completed',current:'deliver',label:'已完成 · 成果已交付'};
  if(run.state==='cancelled')return {...view,status:'cancelled',label:'已停止 · 保留已生成成果'};
  if(task.status==='failed'&&isDailyProviderQuota(task.failure,task.error))return {...view,status:'failed',label:'受阻 · 模型每日额度已用尽',detail:DAILY_PROVIDER_QUOTA_HELP};
  if(task.status==='failed')return {...view,status:'failed',label:task.failure?.code==='workflow-no-progress'?'已暂停 · 返工没有进展':task.failure?.code==='acceptance-undetermined'?'等待处理 · 缺少验收依据':task.failure?.category==='budget'?'失败 · 预算或时限不足':task.failure?.category==='scope-denied'?'失败 · 权限或认证受限':current==='task'?'失败 · 任务未完成':`失败 · ${name}失败`};
  if(task.status==='review')return {...view,status:'review',current:'deliver',label:'待交接 · 请点击卡片交接成果',detail:'成果已经保存。此为旧版人工交接运行；点击卡片上的交接按钮后，下游才会继续。重新从卡片启动使用自动交接。'};
  if(run.paused){const inFlight=task.status==='running'&&!task.delivery;return {...view,status:inFlight?'pausing':'paused',label:inFlight?'暂停中 · 等待当前请求结束':task.status==='waiting'?'已暂停 · 等待执行':`已暂停 · ${name}`};}
  if(task.status==='waiting'){
    const waiting=collaborationDependencies(run.graph,run.graph.cards.find(c=>c.id===card!.id)!).some(id=>run.tasks[id]?.status!=='published'||loopBlocksDependency(run,id,card!.id));
    const blockers=collaborationDependencies(run.graph,run.graph.cards.find(c=>c.id===card!.id)!).filter(id=>run.tasks[id]?.status!=='published'||loopBlocksDependency(run,id,card!.id)).map(id=>run.graph.cards.find(c=>c.id===id)?.name??'上游助手');
    return {...view,status:'waiting',current:waiting?'upstream':'queue',label:waiting?'等待中 · 等待上游成果':'等待中 · 等待执行名额',detail:waiting?'等待'+blockers.join('、')+'完成并交接成果后自动开始。':view.detail};
  }
  return {...view,status:'running',label:`进行中 · ${loop?`第 ${loop.round}/${loopController!.loop!.maxRounds} 轮，`:''}正在${name}`};
}

'use client';
import type { ViewClient } from '../../core/contracts.ts';
import { DAILY_PROVIDER_QUOTA_HELP,isDailyProviderQuota } from '../../protocols/assistant-fault.ts';
import { useCommandAvailability } from '../../ui/runtime-hooks.ts';
import { useCollaborationState } from './AICollaborationLayer.tsx';
import { ExecutionStatus } from './ExecutionStatus.tsx';
import { projectExecution } from './execution-state.ts';
import { useAssistantCardTitle } from './use-assistant-card-title.ts';

/** Live owner receipts, not generated claims or polling model calls. */
export function AICollaborationManagerProgress({client,onError}:{client:ViewClient;onError:(message:string)=>void}) {
  const state=useCollaborationState(client),editor=useCommandAvailability(client,'editor.open');
  const cardTitle=useAssistantCardTitle(client);
  const run=state.run,cards=state.graph.cards.filter(card=>!run||run.graph.cards.some(active=>active.id===card.id)),total=cards.reduce((sum,card)=>sum+(run?.tasks[card.id]?.outputTargets?.titles.length??card.outputTitles.length),0);
  const completed=Object.values(run?.tasks??{}).reduce((sum,task)=>sum+(task.stale?0:task.sequence?.completed.length??(task.status==='published'?task.outputs.length:0)),0);
  const failed=Object.values(run?.tasks??{}).some(task=>task.status==='failed');
  const dailyQuota=Object.values(run?.tasks??{}).some(task=>task.status==='failed'&&isDailyProviderQuota(task.failure,task.error));
  const status=!state.graph.cards.length?'尚未创建流程':!run?'已配置 · 尚未启动':run.state==='completed'?'已完成':run.state==='cancelled'?'已停止':dailyQuota?'受阻 · 模型每日额度已用尽':failed?'需要处理':run.paused?'已暂停':'执行中';
  return <details className="ai-manager-progress" aria-label="实际流程进度" open>
    <summary><strong>协作进度</strong><span role="status" aria-live="polite">{status}{total?` · ${completed}/${total} 份成果`:''}</span></summary>
      <progress aria-label="协作成果进度" value={completed} max={Math.max(1,total)}/>
      {dailyQuota&&run?.state==='running'&&<section aria-label="模型每日额度提示"><p>{DAILY_PROVIDER_QUOTA_HELP}</p><button type="button" onClick={()=>void client.dispatch('aiProvider.open@1').catch(error=>onError(String(error)))}>打开模型连接设置</button></section>}
      {!state.graph.cards.length&&<p role="status">尚未收到流程配置回执。对话中的“已规划、已启动”文字不能代替实际执行。</p>}
      {state.preparation&&<p role="status">正在准备流程启动，校验任务与输入资料。</p>}
      <ul>{cards.map(card=>{const task=run?.tasks[card.id];return <li key={card.id}><span title={cardTitle(card)}>{card.name}</span><ExecutionStatus view={projectExecution(state,card.sessionId)} onOpen={()=>void client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}).catch(e=>onError(String(e)))}/>{task?.error&&<small>{isDailyProviderQuota(task.failure,task.error)?'平台每日额度已耗尽；已有成果保留，下游等待恢复。':task.error}</small>}</li>;})}</ul>
      {run&&<div className="ai-manager-results">{Object.values(run.tasks).flatMap(task=>task.outputs).slice(-4).map(source=><button key={source.id} disabled={!editor} onClick={()=>void client.dispatch('editor.open',{id:source.id}).catch(reason=>onError(reason instanceof Error?reason.message:String(reason)))}>{source.title}</button>)}</div>}
    {state.error&&<p role="alert">{state.error}</p>}
  </details>;
}

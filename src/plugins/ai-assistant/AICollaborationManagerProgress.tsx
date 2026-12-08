'use client';
import type { ViewClient } from '../../core/contracts.ts';
import { useCommandAvailability } from '../../ui/runtime-hooks.ts';
import { useCollaborationState } from './AICollaborationLayer.tsx';
import {ExecutionStatus} from './ExecutionStatus.tsx';
import {projectExecution} from './execution-state.ts';
import { useAssistantCardTitle } from './use-assistant-card-title.ts';

/** Live owner receipts, not generated claims or polling model calls. */
export function AICollaborationManagerProgress({client,onError}:{client:ViewClient;onError:(message:string)=>void}) {
  const state=useCollaborationState(client),editor=useCommandAvailability(client,'editor.open');
  const cardTitle=useAssistantCardTitle(client);
  if(!state.graph.cards.length)return null;
  const run=state.run,total=state.graph.cards.reduce((sum,card)=>sum+(run?.tasks[card.id]?.outputTargets?.titles.length??card.outputTitles.length),0);
  const completed=Object.values(run?.tasks??{}).reduce((sum,task)=>sum+(task.stale?0:task.sequence?.completed.length??(task.status==='published'?task.outputs.length:0)),0);
  const failed=Object.values(run?.tasks??{}).some(task=>task.status==='failed');
  const status=!run?'待建立或启动':run.state==='completed'?'已完成':run.state==='cancelled'?'已停止':failed?'需要处理':run.paused?'已暂停':'执行中';
  return <details className="ai-manager-progress" open>
    <summary><strong>协作进度</strong><span>{status}{total?` · ${completed}/${total} 份成果`:''}</span></summary>
      <progress aria-label="协作成果进度" value={completed} max={Math.max(1,total)}/>
      <ul>{state.graph.cards.map(card=>{const task=run?.tasks[card.id];return <li key={card.id}><span title={cardTitle(card)}>{cardTitle(card)}</span><ExecutionStatus view={projectExecution(state,card.sessionId)} onOpen={()=>void client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}).catch(e=>onError(String(e)))}/>{task?.error&&<small>{task.error}</small>}</li>;})}</ul>
      {run&&<div className="ai-manager-results">{Object.values(run.tasks).flatMap(task=>task.outputs).slice(-4).map(source=><button key={source.id} disabled={!editor} onClick={()=>void client.dispatch('editor.open',{id:source.id}).catch(reason=>onError(reason instanceof Error?reason.message:String(reason)))}>{source.title}</button>)}</div>}
    {state.error&&<p role="alert">{state.error}</p>}
  </details>;
}

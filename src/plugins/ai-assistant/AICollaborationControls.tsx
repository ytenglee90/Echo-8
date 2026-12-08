'use client';
import { useState } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import { IconButton } from '../../ui/Icon.tsx';
import type { CollaborationState } from '../../protocols/ai-collaboration.ts';
export function AICollaborationControls({client,state,cardId,onError}:{client:ViewClient;state:CollaborationState;cardId:string;onError?:(message:string)=>void}) {
  const [error,setError]=useState('');
  if(!state.graph.cards.length)return null;
  if(state.takeover&&state.takeover.runId===state.run?.id)return null;
  const card=state.graph.cards.find(c=>c.id===cardId)!;
  const run=state.run,active=run?.state==='running',task=run?.tasks[cardId],ready=!!card.instruction.trim();
  const report=(p:Promise<unknown>)=>{setError('');onError?.('');void p.catch(e=>{const message=e instanceof Error?e.message:String(e);setError(message);onError?.(message);});};
  const exhausted=active&&Object.values(run.loops??{}).some(loop=>loop.status==='exhausted');
  const retry=active&&task?.status==='failed'&&!exhausted,publish=active&&task?.status==='review';
  const controlsRun=active&&!!task;
  const label=state.preparation?'取消启动准备':exhausted?'停止协作以调整循环':task?.stale?'查看改稿影响':retry?`重试${card.name}`:publish?`发布${card.name}成果`:controlsRun?run.paused?'继续协作':'暂停协作':`运行${card.name}流程`;
  const execute=()=>state.preparation?client.dispatch('ai.collaboration.prepare.cancel@1',{id:state.preparation.id}):exhausted?client.dispatch('ai.collaboration.control@1',{runId:run!.id,action:'cancel'}):task?.stale?client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}):retry?client.dispatch('ai.collaboration.retry@1',{runId:run!.id,cardId})
    :publish?client.dispatch('ai.collaboration.publish@1',{runId:run!.id,cardId,attempt:task!.attempt})
    :controlsRun?client.dispatch('ai.collaboration.control@1',{runId:run!.id,action:run!.paused?'resume':'pause'})
    :client.dispatch('ai.collaboration.startFrom@1',{cardId});
  return <div className="ai-collaboration-controls" role="group" aria-label="协作执行">
    <IconButton className="ai-send-button ai-collaboration-run" icon={!!state.preparation||exhausted||controlsRun&&!run.paused&&!retry&&!publish?'stop':'send'} disabled={state.preparation?false:controlsRun?false:!ready||active} label={label} onClick={()=>report(execute())}/>
    {error&&<span className="sr-only" role="alert">{error}</span>}
  </div>;
}

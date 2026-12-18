'use client';
import { useState } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { CollaborationState } from '../../protocols/ai-collaboration.ts';
import { IconButton } from '../../ui/Icon.tsx';
import { projectExecution } from './execution-state.ts';
export function AICollaborationControls({client,state,cardId,onError}:{client:ViewClient;state:CollaborationState;cardId:string;onError?:(message:string)=>void}) {
  const [error,setError]=useState(''),[pending,setPending]=useState(false);
  if(!state.graph.cards.length)return null;
  const card=state.graph.cards.find(c=>c.id===cardId)!;
  const run=state.run,active=run?.state==='running',task=run?.tasks[cardId],ready=!!card.instruction.trim();
  const report=(work:()=>Promise<unknown>,allowPending=false)=>{if(pending&&!allowPending)return;setPending(true);setError('');onError?.('');void work().catch(e=>{const message=e instanceof Error?e.message:String(e);setError(message);onError?.(message);}).finally(()=>setPending(false));};
  const inRun=active&&!!task&&run.graph.cards.some(item=>item.id===cardId),takeover=state.takeover?.runId===run?.id;
  const exhausted=active&&Object.values(run.loops??{}).some(loop=>loop.status==='exhausted');
  const retry=inRun&&task?.status==='failed'&&!exhausted&&!takeover,publish=inRun&&task?.status==='review'&&!takeover;
  const preparing=state.preparation?.cardId===cardId;
  const execution=projectExecution(state,card.sessionId),busy=preparing||execution.status==='running'||execution.status==='pausing';
  const pause=inRun&&!run.paused&&!takeover&&execution.status==='running';
  const resume=inRun&&run.paused&&!takeover&&!exhausted&&execution.status!=='completed'&&!Object.values(run.tasks).some(item=>item.stale||item.status==='failed');
  const stop=inRun&&execution.status!=='completed';
  const icon=preparing?'stop':resume?'play':task?.stale?'activity':execution.status==='failed'?'reset':publish?'send':execution.status==='completed'?'check':execution.status==='cancelled'?'stop':busy?'pause':'play';
  const label=preparing?'取消启动准备':pause?`暂停协作流程（${card.name}）`:resume?`继续协作流程（${card.name}）`:task?.stale?'查看改稿影响':retry?`重试${card.name}`:publish?`交接${card.name}成果`:active?`查看${card.name}执行状态`:!ready?`输入${card.name}任务`:`运行${card.name}流程`;
  const execute=()=>preparing?client.dispatch('ai.collaboration.prepare.cancel@1',{id:state.preparation!.id}):pause?client.dispatch('ai.collaboration.control@1',{runId:run!.id,action:'pause'}):resume?client.dispatch('ai.collaboration.control@1',{runId:run!.id,action:'resume'}):task?.stale||active&&!retry&&!publish?client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}):retry?client.dispatch('ai.collaboration.retry@1',{runId:run!.id,cardId})
    :publish?client.dispatch('ai.collaboration.publish@1',{runId:run!.id,cardId,attempt:task!.attempt})
    :!ready?client.dispatch('ai.assistant.openSession',{sessionId:card.sessionId})
    :client.dispatch('ai.collaboration.startFrom@2',{cardId,expectedRevision:state.graph.revision});
  return <div className="ai-collaboration-controls" role="group" aria-label="协作执行">
    <IconButton className="ai-send-button ai-collaboration-run" icon={icon} busy={busy} busyIcon={icon} data-card-action-status={preparing?'preparing':execution.status} aria-description={preparing?'正在准备启动':pause?'暂停整个当前协作流程；已发送的请求可能仍需收尾，已有成果保留。':resume?'继续整个当前协作流程；失败、资料变化或人工接管须先在执行过程中处理。':execution.label} disabled={pending&&!preparing||!!state.preparation&&!preparing} label={label} onClick={()=>report(execute,preparing)}/>
    {stop&&<IconButton className="ai-send-button ai-collaboration-stop" icon="stop" label={`停止协作流程（${card.name}）`} aria-description="停止整个当前协作流程，保留已有成果；停止后可以修改任务配置。" disabled={pending} onClick={()=>report(()=>client.dispatch('ai.collaboration.control@1',{runId:run!.id,action:'cancel'}))}/>}
    {error&&<span className="sr-only" role="alert">{error}</span>}
  </div>;
}

'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {AIExecutionView} from '../../protocols/ai-execution.ts';
import {ExecutionStatus} from './ExecutionStatus.tsx';
import {EXECUTION_STEP_NAMES} from './execution-state.ts';
import {useCollaborationState} from './AICollaborationLayer.tsx';
import {collaborationLoopGroups} from '../../protocols/ai-collaboration-loop.ts';
import {AICollaborationControls} from './AICollaborationControls.tsx';
import {AssistantContextView} from './AssistantContextView.tsx';
import {WorkflowWorkbench,WorkflowDiagnostics} from './WorkflowWorkbench.tsx';

export function AIExecutionProcess({client,sessionId,compact=false}:{client:ViewClient;sessionId:string;compact?:boolean}) {
  const [view,setView]=useState<AIExecutionView>(),[error,setError]=useState(''),[offset,setOffset]=useState(0);
  const [pane,setPane]=useState<'overview'|'details'>('overview');
  const [inspectRequested,setInspectRequested]=useState(false);
  const state=useCollaborationState(client);
  useEffect(()=>{let active=true,request=0;const refresh=()=>{const id=++request;void client.ask<AIExecutionView>('ai.execution.state@1',{sessionId,offset}).then(value=>{if(active&&request===id){setView(value);setError('');}}).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e));});};refresh();const stops=['ai.execution.changed@1','ai.collaboration.changed@1','ai.collaboration.telemetry@1'].map(type=>client.subscribeSignal(type,refresh));return()=>{active=false;stops.forEach(stop=>stop());};},[client,sessionId,offset]);
  if(!view)return error?<p role="alert" className="ai-error">{error}</p>:null;
  if(compact&&!view.cardId)return null;
  const locate=async(id:string)=>{setError('');try{await client.dispatch('selection.set',{ids:[id],mode:'replace'});await client.dispatch('canvas.focusEntity',{id});await client.dispatch('editor.open',{id});}catch(e){setError(e instanceof Error?e.message:String(e));}};
  const outputs=<div className="ai-execution-outputs">{view.outputs.map(output=><button type="button" key={output.id} onClick={()=>void locate(output.id)}>查看成果 · {output.title}</button>)}</div>;
  const own=state.run?.graph.cards.find(card=>card.sessionId===sessionId),loop=own&&state.run?.loops?.[own.id],group=own&&state.run&&collaborationLoopGroups(state.run.graph).find(group=>group.controllers.some(card=>card.id===own.id));
  const task=view.cardId?state.run?.tasks[view.cardId]:undefined;
  const workbenchControls=!!(task?.stale||state.takeover||state.run?.paused)&&view.status!=='review';
  return <section className={`ai-execution-process${compact?' is-summary':''}`} aria-label="执行过程">
    {!compact&&<strong className="ai-execution-task-name">{state.graph.cards.find(card=>card.id===view.cardId)?.name??'当前助手'}</strong>}
    <ExecutionStatus view={view} onOpen={compact?()=>void client.dispatch('ai.execution.open@1',{sessionId}).catch(e=>setError(String(e))):undefined}/>
    {!compact&&<nav className="ai-execution-tabs" aria-label="执行过程视图"><button type="button" aria-pressed={pane==='overview'} onClick={()=>setPane('overview')}>概览</button><button type="button" aria-pressed={pane==='details'} onClick={()=>setPane('details')}>详细记录</button></nav>}
    {compact?<>{outputs}{view.cardId&&view.status==='review'&&<AICollaborationControls client={client} state={state} cardId={view.cardId} onError={setError}/>} {view.cardId&&<WorkflowWorkbench client={client} cardId={view.cardId} compact/>}</>:<>
      {pane==='overview'?<>
        {view.detail&&!task?.stale&&task?.status!=='failed'&&<p className="ai-field-help">{view.detail}</p>}
        {loop&&<p className="ai-execution-loop-summary">第 {loop.round}/{own!.loop?.maxRounds} 轮{loop.status==='passed'?' · 验收已通过':loop.status==='exhausted'?' · 已到轮数上限':loop.status==='blocked'?' · 等待共同验收':' · 本轮验收后继续'}{group&&group.controllers.length>1?` · ${group.controllers.length} 位助手共同验收`:''}</p>}
        {view.cardId&&!workbenchControls&&<div className="ai-execution-actions"><AICollaborationControls client={client} state={state} cardId={view.cardId} onError={setError}/></div>}
        {view.outputs.length>0&&<section className="ai-execution-result"><h3>已有成果</h3>{outputs}</section>}
        {view.cardId&&<WorkflowWorkbench client={client} cardId={view.cardId} onInspect={()=>{setInspectRequested(true);setPane('details');}}/>}
      </>:<>
      <p className="ai-field-help">用于核对来源、版本和执行记录。查看这些记录不会调用模型。</p>
      {view.cardId&&<WorkflowDiagnostics client={client} cardId={view.cardId}/>}
      {view.cardId&&<AssistantContextView client={client} cardId={view.cardId} initialOpen={inspectRequested}/>}
      {loop&&<details aria-label="循环轮次记录"><summary>循环验收记录 · 第 {loop.round}/{own!.loop?.maxRounds} 轮</summary>{group&&group.controllers.length>1&&<p>共同验收 · {group.controllers.length} 位助手，全部通过后继续。</p>}<ol>{loop.history.map(item=><li key={item.round}>第 {item.round} 轮 · {item.verdict.passed?'通过':'需修改'}{item.verdict.feedback?'：'+item.verdict.feedback:''}</li>)}</ol>{loop.previousCycles?.length?<details><summary>此前外层轮次 · {loop.previousCycles.length} 次</summary>{loop.previousCycles.slice(-10).map((cycle,index)=><div key={index}><strong>{cycle.ancestors.map(parent=>`${state.run!.graph.cards.find(card=>card.id===parent.controllerId)?.name}第 ${parent.round} 轮`).join(' · ')}</strong><ol>{cycle.history.map(item=><li key={item.round}>第 {item.round} 轮 · {item.verdict.passed?'通过':'需修改'}{item.verdict.feedback?'：'+item.verdict.feedback:''}</li>)}</ol></div>)}</details>:null}<small>各轮完整成果保存在参与助手的对话原文中。</small></details>}
      {(view.steps.length>0||view.legacy&&view.runId)&&<details className="ai-execution-record"><summary>执行步骤{view.totalSteps?' · '+view.totalSteps:''}</summary>
      {view.legacy&&view.runId?<p>历史运行未记录详细步骤。</p>:view.steps.length?<ol className="ai-execution-steps">{view.steps.map(step=><li key={step.id}><span aria-hidden="true">{step.status==='completed'?'✓':view.status==='failed'?'!':'○'}</span><div><strong>{EXECUTION_STEP_NAMES[step.kind]}</strong><small>{step.status==='completed'?'已完成':view.status==='failed'?'失败':view.status==='cancelled'?'已取消':view.status==='paused'?'已暂停':'进行中'}{step.message?' · '+step.message:''}</small></div></li>)}</ol>:<p className="ai-field-help">运行后按实际操作显示每一步状态。</p>}
      <div>{view.nextOffset!==undefined&&<button type="button" onClick={()=>setOffset(view.nextOffset!)}>后续步骤</button>}{offset>0&&<button type="button" onClick={()=>setOffset(0)}>首批步骤</button>}</div>
      <details className="ai-collaboration-advanced"><summary>实际使用的资料与规则</summary><ul>{view.inputs.map(source=><li key={source.id}>{source.title} · {source.relation==='insert'?'虚线参考':'主要输入'} · 修订 {source.revision}</li>)}</ul><ul>{[...new Set(view.steps.flatMap(step=>step.resources??[]))].map(path=><li key={path}>{path}</li>)}</ul></details>
      </details>}
      </>}
    </>}
    {error&&<p role="alert" className="ai-error">{error}</p>}
  </section>;
}

'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {WorkflowHighlight,WorkflowImpact,WorkflowRoute,WorkflowVersionComparison} from '../../protocols/assistant-diagnostics.ts';
import type {CollaborationState} from '../../protocols/ai-collaboration.ts';
import {isAcceptanceReport} from '../../protocols/skill-acceptance.ts';
import {isDailyProviderQuota,DAILY_PROVIDER_QUOTA_HELP} from '../../protocols/assistant-fault.ts';
const message=(e:unknown)=>e instanceof Error?e.message:String(e);
const actionNames={keep:'保持',adopt:'采用人工稿',rerun:'重跑'};
function highlight(client:ViewClient,ownerId:string,cards:WorkflowHighlight['cards']){client.emit('ai.workflow.highlight@1',{version:1,ownerId,cards} satisfies WorkflowHighlight);}

export function WorkflowImpactView({client,cardId,impact}:{client:ViewClient;cardId:string;impact:WorkflowImpact}){
  const [shown,setShown]=useState(false),owner=cardId+':impact';
  useEffect(()=>client.subscribeSignal('ai.agent.options.changed@1',()=>setShown(false)),[client]);
  useEffect(()=>{if(shown)highlight(client,owner,impact.cards.map(c=>({id:c.id,kind:c.action})));return()=>{if(shown)highlight(client,owner,[]);};},[client,owner,impact,shown]);
  const affected=impact.cards.filter(c=>c.action!=='keep');
  if(!affected.length)return null;
  const rerun=affected.filter(c=>c.action==='rerun').length,adopt=affected.filter(c=>c.action==='adopt').length;
  return <section className="ai-workflow-impact" aria-label="改稿影响预览">
    <h3>{rerun?`${rerun} 个任务需要重新执行`:'可以保留你的修改'}</h3>
    <p>{adopt?`采用 ${adopt} 份人工修订。`:''}{rerun?'将按最新资料和规则处理，现有成果保留。重新执行会调用模型。':'确认后继续处理后续任务。'}</p>
    <details className="ai-workflow-impact-list" onToggle={event=>{if(!event.currentTarget.open)setShown(false);}}><summary>查看受影响任务（{affected.length}）</summary>
      <button type="button" aria-pressed={shown} onClick={()=>setShown(v=>!v)}>{shown?'清除影响高亮':'在画布上高亮影响'}</button>
      <ul>{affected.map(c=><li key={c.id}><strong>{c.name}</strong><small>{actionNames[c.action]}{c.acceptanceInvalidated?' · 需要重新验收':''}</small>{c.sourceNames?.length?<small>变化资料：{c.sourceNames.join('、')}</small>:null}</li>)}</ul>
      <details><summary>技术原因</summary><ul>{affected.map(c=><li key={c.id}>{c.name}：{c.reason}{c.sourceIds.length?'；来源：'+c.sourceIds.join('、'):''}</li>)}</ul></details>
    </details>
  </section>;
}
export function WorkflowRouteView({client,state,cardId}:{client:ViewClient;state:CollaborationState;cardId:string}){
  const [open,setOpen]=useState(false),[route,setRoute]=useState<WorkflowRoute>(),[error,setError]=useState(''),owner=cardId+':route';
  useEffect(()=>{let active=true;if(open)void client.ask<WorkflowRoute>('ai.workflow.route@1').then(v=>{if(active){setRoute(v);setError('');}}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[client,open,state.graph.revision,state.run]);
  useEffect(()=>()=>highlight(client,owner,[]),[client,owner]);
  useEffect(()=>client.subscribeSignal('ai.agent.options.changed@1',()=>highlight(client,owner,[])),[client,owner]);
  const name=(id:string)=>state.graph.cards.find(c=>c.id===id)?.name??id;
  return <details open={open} onToggle={e=>{setOpen(e.currentTarget.open);if(!e.currentTarget.open)highlight(client,owner,[]);}}><summary>整图执行路线与循环</summary><p>每层可并行，实际执行受并发和预算限制。循环内成果通过全部验收后，才放行循环外的依赖卡。</p>{route&&<><ol>{route.stages.map((stage,i)=><li key={i}>第 {i+1} 层：{stage.map(name).join('、')}{stage.some(id=>route.joins.includes(id))?' · 包含汇合点':''}</li>)}</ol>{route.loops.map(loop=><section key={loop.controllerId}><strong>{name(loop.controllerId)} · 第 {loop.round}/{loop.maxRounds} 轮</strong><p>退回目标：{name(loop.entryId)}；成员：{loop.members.map(name).join('、')}。</p><p>循环外暂不放行：{loop.blockedOutside.length?loop.blockedOutside.map(name).join('、'):'无'}。</p><button type="button" onClick={()=>highlight(client,owner,[...loop.members.map(id=>({id,kind:'loop' as const})),...loop.blockedOutside.map(id=>({id,kind:'blocked' as const})),{id:loop.entryId,kind:'entry'}])}>高亮此循环范围</button></section>)}</>}{error&&<p role="alert">{error}</p>}</details>;
}
export function WorkflowVersionsView({client,runId,cardId,epoch}:{client:ViewClient;runId:string;cardId:string;epoch:number}){
  const [open,setOpen]=useState(false),[view,setView]=useState<WorkflowVersionComparison>(),[inputId,setInput]=useState(''),[outputId,setOutput]=useState(''),[start,setStart]=useState(0),[error,setError]=useState('');
  useEffect(()=>{let active=true;if(open)void client.ask<WorkflowVersionComparison>('ai.workflow.compare@1',{runId,cardId,inputId:inputId||undefined,outputId:outputId||undefined,start,length:4096}).then(v=>{if(active){setView(v);setError('');}}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[client,runId,cardId,inputId,outputId,start,open,epoch]);
  let report:unknown;try{report=JSON.parse(view?.current?.text??'');}catch{/* A paged body may not be a complete report. */}
  return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>并排比较稿件与采用资料</summary>{view&&<><label className="ai-field"><span>比较哪份成果</span><select aria-label="比较哪份成果" value={outputId||view.outputs[0]?.id||''} onChange={e=>{setOutput(e.target.value);setStart(0);}}>{view.outputs.map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select></label><label className="ai-field"><span>本次采用的资料版本</span><select aria-label="比较采用的资料" value={inputId||view.inputs[0]?.source.id||''} onChange={e=>{setInput(e.target.value);setStart(0);}}>{view.inputs.map(i=><option value={i.source.id} key={i.source.id}>{i.source.title} · 采用修订 {i.source.revision} · {i.status==='current'?'仍为当前版本':i.status==='changed'?'当前已为修订 '+i.currentRevision:'已删除'}</option>)}</select></label><div className="ai-workflow-comparison"><section><h4>当前稿 · 修订 {view.current?.source.revision??'缺失'}</h4><pre aria-label="当前稿片段">{view.current?.text??'成果不存在'}</pre></section><section><h4>上次成果 · 记录 {view.previous?.sequence??'未保留'}</h4><pre aria-label="上次成果片段">{view.previous?.text??'旧记录无独立正文范围，可在成果修订目录查看当时原文。'}</pre></section><section><h4>采用资料 · 修订 {view.input?.source.revision??'无'}</h4>{view.input?.range&&<small>采用字符 {view.input.range.start}–{view.input.range.start+view.input.range.length} / {view.input.source.length}</small>}{view.input?.retained&&<small>已随书籍保留采用范围，重开后仍可对照。</small>}<pre aria-label="采用资料片段">{view.input?.text??view.input?.reason??'本卡未采用资料'}</pre></section></div><p>当前片段起点 {start}。版本来源由执行记录确定；当时未保留的旧版正文会明确标记。</p><div className="ai-execution-actions"><button type="button" disabled={start===0} onClick={()=>setStart(Math.max(0,start-4096))}>上一段对照</button><button type="button" disabled={start+4096>=Math.max(view.current?.source.length??0,view.previous?.total??0,view.input?.total??0)} onClick={()=>setStart(start+4096)}>下一段对照</button></div>{isAcceptanceReport(report)&&<section aria-label="逐项验收依据"><h4>逐项验收依据</h4><ul>{report.checks.map(c=><li key={c.id}><strong>{c.id} · {c.status==='pass'?'通过':c.status==='fail'?'需修改':'无法判断'}</strong><p>{c.finding}</p>{c.change&&<p>修改要求：{c.change}</p>}{c.evidence.map((e,i)=><small key={i}>{e.sourceId} · 修订 {e.revision}：“{e.quote}”</small>)}</li>)}</ul></section>}</>}{error&&<p role="alert">{error}</p>}</details>;
}
export function WorkflowRecoveryView({client,state,cardId,onInspect,compact=false}:{client:ViewClient;state:CollaborationState;cardId:string;onInspect?:()=>void;compact?:boolean}){
  const task=state.run?.tasks[cardId],failure=task?.failure,[error,setError]=useState('');if(!task||task.status!=='failed')return null;
  const dailyQuota=isDailyProviderQuota(failure,task.error);
  const budget=failure?.category==='budget',material=failure?.code.startsWith('material-')||failure?.code==='acceptance-undetermined',progress=failure?.code==='workflow-no-progress';
  const next=task.stale?'先检查改稿影响，再采用人工稿或重跑。':dailyQuota?DAILY_PROVIDER_QUOTA_HELP:progress?'对照本轮成果和重复检查项，修改稿件或调整无进展阈值，再明确重试。':material?'补齐资料虚线或上游成果，再运行上下文预检。':budget?'调整本流程预算或时限，已发生用量继续累计，再明确重试。':failure?.recovery==='correct-arguments'?'按下方错误修正技能参数或报告结构，再明确重试。':failure?.category==='transient'?'连接恢复后明确重试；已登记用量保留。':'核对来源、连接和当前错误，再明确重试。';
  const perform=(p:Promise<unknown>)=>void p.catch(e=>setError(message(e)));
  if(task.stale)return null;
  if(compact){const card=state.graph.cards.find(c=>c.id===cardId);return <section className="ai-workflow-recovery" aria-label="恢复入口"><p>{next}</p>{card&&<button type="button" onClick={()=>perform(client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}))}>查看处理建议</button>}{error&&<p role="alert" className="ai-error">{error}</p>}</section>;}
  return <section className="ai-workflow-recovery" aria-label="恢复入口"><h3>需要处理</h3><p>{next}</p><div className="ai-execution-actions">{dailyQuota?<button type="button" onClick={()=>perform(client.dispatch('ai.agent.options.close@1').then(()=>client.dispatch('aiProvider.open@1')))}>打开模型连接设置</button>:<><button type="button" onClick={()=>perform(client.dispatch('ai.collaboration.openSettings@1',{cardId}))}>修参数或补资料</button><button type="button" onClick={()=>{onInspect?.();perform(client.dispatch('ai.context.preview@1',{version:1,cardId}));}}>重新检查资料</button>{(budget||progress)&&<button type="button" onClick={()=>client.emit('ai.workflow.policy.focus@1')}>调整预算或无进展阈值</button>}</>}</div><details><summary>查看错误详情</summary><p>{task.error}</p>{failure&&<small>故障码：{failure.code}</small>}</details>{error&&<p role="alert">{error}</p>}</section>;
}

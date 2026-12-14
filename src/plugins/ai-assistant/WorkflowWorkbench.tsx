'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {WorkflowArtifactPage,WorkflowWorkbenchState} from '../../protocols/assistant-workbench.ts';
import type {AIWorkflowTracePage} from '../../protocols/ai-request-inspection.ts';
import type {WorkflowImpact} from '../../protocols/assistant-diagnostics.ts';
import {WorkflowImpactView,WorkflowRouteView,WorkflowVersionsView,WorkflowRecoveryView} from './WorkflowDiagnosticsView.tsx';
import {useCollaborationState} from './AICollaborationLayer.tsx';
const message=(error:unknown)=>error instanceof Error?error.message:String(error);
export function WorkflowWorkbench({client,cardId,compact=false,onInspect}:{client:ViewClient;cardId:string;compact?:boolean;onInspect?:()=>void}){
 const state=useCollaborationState(client),run=state.run,card=state.graph.cards.find(c=>c.id===cardId),[view,setView]=useState<WorkflowWorkbenchState>(),[impact,setImpact]=useState<WorkflowImpact>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[target,setTarget]=useState(''),[epoch,setEpoch]=useState(0);
 useEffect(()=>{let active=true,sequence=0;const refresh=()=>{const n=++sequence;void Promise.all([client.ask<WorkflowWorkbenchState>('ai.workflow.workbench@1',{cardId}),client.ask<WorkflowImpact|undefined>('ai.workflow.impact@1',{cardId})]).then(([v,p])=>{if(active&&n===sequence){setView(v);setImpact(p);setError('');}}).catch(e=>{if(active)setError(message(e));});};refresh();const stops=['ai.collaboration.changed@1','ai.collaboration.telemetry@1','ai.state.invalidated'].map(type=>client.subscribeSignal(type,refresh));return()=>{active=false;stops.forEach(stop=>stop());};},[client,cardId,epoch]);
 if(!card||!view)return null;
 const execute=(work:()=>Promise<unknown>)=>{setBusy(true);setError('');void work().then(()=>setEpoch(n=>n+1)).catch(e=>setError(message(e))).finally(()=>setBusy(false));};
 const selected=target||view.takeover?.targetId||view.targets[0]?.id,takeover=view.takeover;
 const exhausted=Object.values(run?.loops??{}).some(loop=>loop.status==='exhausted')&&!impact?.cards.some(c=>c.action!=='keep');
 const needsAction=!!(takeover||run?.paused||impact?.cards.some(c=>c.action!=='keep'));
 if(compact&&!needsAction)return null;
 return <section className="ai-workflow-workbench" aria-label={compact?'人工接管':'流程工作台'}>
 {run&&run.state!=='cancelled'&&<div>
   {takeover&&<p role="status">{takeover.mode==='discuss'?'正在讨论，成果保持原样。':'正在修改选定成果。'}自动执行已暂停。</p>}
   {impact&&<WorkflowImpactView client={client} cardId={cardId} impact={impact}/>}
   <WorkflowRecoveryView client={client} state={state} cardId={cardId} onInspect={onInspect} compact={compact}/>
   {!compact&&run.state==='running'&&!run.paused&&<button type="button" disabled={busy} onClick={()=>execute(()=>client.dispatch('ai.collaboration.control@1',{runId:run.id,action:'pause'}))}>暂停整个流程</button>}
   {(!compact||needsAction)&&<div className="ai-workflow-actions">
     {(takeover||run.paused)&&<div className="ai-workflow-primary-action">{exhausted&&<p>已达到本轮修改上限。先检查成果和循环设置，再重新启动。</p>}<button className="ai-workflow-primary" type="button" disabled={busy||view.chatBusy||!impact} onClick={()=>execute(()=>exhausted?client.dispatch('ai.collaboration.control@1',{runId:run.id,action:'cancel'}):client.dispatch('ai.workflow.continue@2',{runId:run.id,cardId,preview:impact!.revision,...view.action==='adopt'?{adopt:true}:{}}))}>{busy?'正在处理…':exhausted?'停止协作以调整循环':view.action==='adopt'?'采用修订并继续':view.action==='rerun'?'重跑受影响任务':view.action==='retry'?'重试中断项并继续':'继续自动化'}</button>{view.action==='retry'&&!exhausted&&<small>将重新调用模型，已发生的用量继续累计。</small>}</div>}
     {takeover&&!compact&&<button type="button" disabled={busy} onClick={()=>execute(async()=>{await client.dispatch('ai.agent.options.close@1');await client.dispatch('ai.assistant.openSession',{sessionId:card.sessionId});})}>返回对话</button>}
     <details className="ai-workflow-alternatives"><summary>其他处理方式</summary><p className="ai-field-help">接管后自动执行暂停，已有成果保留。</p>
       <button type="button" disabled={busy||view.chatBusy} onClick={()=>execute(()=>client.dispatch('ai.workflow.takeover@1',{runId:run.id,cardId,mode:'discuss'}))}>接管并讨论</button>
       {view.targets.length>0&&<details className="ai-workflow-edit"><summary>修改已有成果</summary><div className="ai-workflow-edit-fields"><label className="ai-field"><span>选择要修改的成果</span><select aria-label="要修改的成果" value={selected} onChange={e=>setTarget(e.target.value)}>{view.targets.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label><button type="button" disabled={busy||view.chatBusy} onClick={()=>execute(()=>client.dispatch('ai.workflow.takeover@1',{runId:run.id,cardId,mode:'edit',targetId:selected}))}>接管并修改成果</button></div></details>}
       {run.state==='running'&&<button type="button" onClick={()=>execute(()=>client.dispatch('ai.collaboration.control@1',{runId:run.id,action:'cancel'}))}>停止协作</button>}
     </details>
   </div>}
 </div>}
 {error&&<p role="alert" className="ai-error">{error}</p>}
 </section>;
}
export function WorkflowDiagnostics({client,cardId}:{client:ViewClient;cardId:string}){
 const state=useCollaborationState(client),run=state.run;
 const [epoch,setEpoch]=useState(0);
 useEffect(()=>{const stops=['ai.collaboration.changed@1','ai.state.invalidated'].map(type=>client.subscribeSignal(type,()=>setEpoch(n=>n+1)));return()=>stops.forEach(stop=>stop());},[client]);
 return <div className="ai-workflow-workbench ai-workflow-diagnostics">{state.graph.cards.length>1&&<WorkflowRouteView client={client} state={state} cardId={cardId}/>} {run&&<><WorkflowVersionsView client={client} runId={run.id} cardId={cardId} epoch={epoch}/><details><summary>实际发送内容</summary><WorkflowRequests client={client} runId={run.id} cardId={cardId} attempt={run.tasks[cardId]?.attempt}/></details><details><summary>成果修订目录</summary><WorkflowArtifacts client={client} runId={run.id} cardId={cardId} epoch={epoch}/></details></>}</div>;
}
function WorkflowRequests({client,runId,cardId,attempt}:{client:ViewClient;runId:string;cardId:string;attempt?:string}){
 const [page,setPage]=useState<AIWorkflowTracePage>(),[cursor,setCursor]=useState(0),[id,setId]=useState<string>(),[start,setStart]=useState(0),[selectedAttempt,setAttempt]=useState(''),[error,setError]=useState(''),[versions,setVersions]=useState<WorkflowArtifactPage>();
 const selected=selectedAttempt||attempt;
 useEffect(()=>{let active=true;void client.ask<WorkflowArtifactPage>('ai.workflow.artifacts@1',{runId,cardId}).then(v=>{if(active)setVersions(v);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[client,runId,cardId,attempt]);
 useEffect(()=>{let active=true;if(!selected)return;void client.ask<AIWorkflowTracePage>('ai.workflow.requests@1',{runId,cardId,attempt:selected,cursor,requestId:id,start,length:8192}).then(v=>{if(active){setPage(v);setError('');}}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[client,runId,cardId,selected,cursor,id,start]);
 return <div><p className="ai-field-help">按执行尝试显示实际发出的请求。密钥与平台续轮状态已隐藏，正文仅在当前打开期间保留，不随书籍导出。</p><label className="ai-field"><span>查看哪次执行</span><select aria-label="查看请求的执行尝试" value={selectedAttempt} onChange={e=>{setAttempt(e.target.value);setCursor(0);setId(undefined);setStart(0);}}><option value="">当前尝试</option>{versions?.items.filter(item=>item.attempt!==attempt).map(item=><option key={item.sequence} value={item.attempt}>成果 {item.sequence} · {item.kind==='adopted'?'人工修订':'模型生成'} · {new Date(item.at).toLocaleString('zh-CN')}</option>)}</select></label>
 {!page?.requests.length&&<p>没有保留该尝试的请求，可能尚未发送、已清理或来自重新打开前。</p>}
 <ul>{page?.requests.map((request,i)=><li key={request.id}><button type="button" onClick={()=>{setId(request.id);setStart(0);}}>{new Date(request.timestamp).toLocaleTimeString('zh-CN')} · 请求 {cursor+i+1} · {request.bodyLength.toLocaleString()} 字符</button>{request.omitted&&<small>超过单条缓存上限，正文未保留</small>}</li>)}</ul>
 {page?.nextCursor!==undefined&&<button type="button" onClick={()=>setCursor(page.nextCursor!)}>下一批请求</button>}{cursor>0&&<button type="button" onClick={()=>setCursor(0)}>首批请求</button>}
 {page?.body!==undefined&&<><pre aria-label="实际发送正文片段">{page.body}</pre><small>字符 {start}–{start+page.body.length} / {page.totalCharacters}</small><div>{start>0&&<button type="button" onClick={()=>setStart(Math.max(0,start-8192))}>上一段请求</button>}{start+page.body.length<(page.totalCharacters??0)&&<button type="button" onClick={()=>setStart(start+8192)}>下一段请求</button>}</div></>}{error&&<p role="alert">{error}</p>}
 </div>;
}
function WorkflowArtifacts({client,runId,cardId,epoch}:{client:ViewClient;runId:string;cardId:string;epoch:number}){
 const [page,setPage]=useState<WorkflowArtifactPage>(),[cursor,setCursor]=useState<number>(),[selected,setSelected]=useState<number>(),[start,setStart]=useState(0),[body,setBody]=useState<{text:string;total:number}>(),[error,setError]=useState('');
 useEffect(()=>{let active=true;void client.ask<WorkflowArtifactPage>('ai.workflow.artifacts@1',{runId,cardId,cursor}).then(v=>{if(active)setPage(v);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[client,runId,cardId,cursor,epoch]);
 useEffect(()=>{let active=true;if(selected===undefined)return;void client.ask<{text:string;total:number}>('ai.workflow.artifactText@1',{runId,sequence:selected,start,length:8192}).then(v=>{if(active){setBody(v);setError('');}}).catch(e=>{if(active){setBody(undefined);setError(message(e));}});return()=>{active=false;};},[client,runId,selected,start]);
 return <div>{!page?.items.length&&<p>暂无此卡的成果修订记录。旧运行可在原对话中查看。</p>}<ol>{page?.items.map(item=><li key={item.sequence}><strong>{item.kind==='adopted'?'采用人工修订':'生成成果'} · {new Date(item.at).toLocaleString('zh-CN')}</strong><small>尝试 {item.attempt}</small><ul>{item.outputs.map((output,i)=><li key={output.id+':'+i}>{output.title} · 修订 {output.revision} · {item.states[i]==='current'?'当前版本':item.states[i]==='missing'?'节点已删除':'已有后续修订'}</li>)}</ul>{item.transcript&&<button type="button" onClick={()=>{setSelected(item.sequence);setStart(0);}}>查看当时原文</button>}</li>)}</ol>{page?.nextCursor!==undefined&&<button type="button" onClick={()=>setCursor(page.nextCursor)}>更早的成果</button>}{cursor!==undefined&&<button type="button" onClick={()=>setCursor(undefined)}>最新成果</button>}
 {body&&<><pre aria-label="历史成果原文片段">{body.text}</pre><small>字符 {start}–{start+body.text.length} / {body.total}</small>{start>0&&<button type="button" onClick={()=>setStart(Math.max(0,start-8192))}>上一段成果</button>}{start+body.text.length<body.total&&<button type="button" onClick={()=>setStart(start+8192)}>下一段成果</button>}</>}{error&&<p role="alert">{error}</p>}</div>;
}

'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {AIAssistantConnections} from '../../protocols/ai-agent.ts';
import {IconButton} from '../../ui/Icon.tsx';
import {AIAssistantConnectionList} from './AIAssistantConnectionList.tsx';

const kinds={text:'文字节点','text-box':'文本框',assistant:'AI 助手',group:'群组'};
export function AIAssistantConnectionsView({client,assistantId}:{client:ViewClient;assistantId:string}){
  const [offsets,setOffsets]=useState({inputOffset:0,outputOffset:0}),[state,setState]=useState<AIAssistantConnections>(),[error,setError]=useState('');
  useEffect(()=>{let current=true,request=0;const refresh=()=>{const sequence=++request;void client.ask<AIAssistantConnections>('ai.agent.connections@1',{assistantId,...offsets}).then(value=>{if(current&&sequence===request){setState(value);setError('');const next={inputOffset:Math.min(offsets.inputOffset,Math.max(0,Math.ceil(value.inputs.total/20)-1)*20),outputOffset:Math.min(offsets.outputOffset,Math.max(0,Math.ceil(value.outputs.total/20)-1)*20)};if(next.inputOffset!==offsets.inputOffset||next.outputOffset!==offsets.outputOffset)setOffsets(next);}}).catch(reason=>{if(current&&sequence===request){setState(undefined);setError(reason instanceof Error?reason.message:String(reason));}});};refresh();const stop=client.subscribeSignal('ai.agent.options.changed@1',refresh);return()=>{current=false;stop();};},[client,assistantId,offsets]);
  const locate=(id:string)=>void(async()=>{try{await client.dispatch('selection.set',{ids:[id],mode:'replace'});await client.dispatch('canvas.focusEntity',{id});}catch(e){setError(e instanceof Error?e.message:String(e));}})();
  return <details className="ai-collaboration-advanced"><summary>画布连接 · 上游 {state?.primaryTotal??0} · 资料 {state?.referenceTotal??0} · 成果 {state?.displayTotal??0} · 下游 {state?.downstreamTotal??0}</summary><section className="ai-assistant-connections" aria-label="已连接的输入输出">
    <p>虚线绑定资料与成果，实线决定任务依赖，点划线退回指定助手。左侧输入，右侧输出。</p>
    {state?.contract&&<p role={state.contract.status==='ready'?'status':'alert'}>{state.contract.status==='ready'?'三类连线检查通过；运行时仍会复核资料、技能和成果修订。':'连线检查未通过：'+(state.contract.issues[0]?.message??'请检查当前连接')}</p>}
    {state?.returnTo&&<p role="status">循环退回：{state.returnTo.title} · {state.returnTo.roundSource?'轮数由连接的数字资料确定':'最多 '+state.returnTo.maxRounds+' 轮'}。由本助手当前所选技能判定：通过放行，不通过退回，依据不足暂停。</p>}
    {(state?.primaryTotal??0)>1&&<p role="status">已连接 {state?.primaryTotal} 个上游任务，全部发布成果后才开始执行；任一任务失败或待交接时继续等待。</p>}
    {state?.legacyMixedRouting&&<p role="status">旧中转网络混合了任务线和资料线。为保留其他连线，请把助手直接重新连接到目标对象；原有内容和连线均已保留。</p>}
    {(['inputs','outputs'] as const).map(direction=>{const page=state?.[direction],input=direction==='inputs',title=input?'已连接输入':'已连接输出',key=input?'inputOffset':'outputOffset',offset=offsets[key];return <div key={direction} className="ai-assistant-connection-section">
      <strong>{title}<small>{page?.total??0}</small></strong>
      {page?.total?<>{(['flow','insert'] as const).map(relation=><div key={relation}><h4>{relation==='flow'?input?'上游任务':'下游任务':input?'插入资料':'成果展示'}</h4><AIAssistantConnectionList label={relation==='insert'?input?'插入资料':'成果展示':title} items={page.items.filter(item=>(item.kind==='assistant')===(relation==='flow')).map(item=>({key:item.id+item.relation,id:item.id,title:item.title,detail:`${kinds[item.kind]} · ${item.kind==='assistant'?'实线任务':input?'虚线读取':'虚线展示'}`}))} onLocate={locate}/></div>)}{page.total>20&&<div className="ai-connection-pages"><IconButton icon="chevron-left" label={`上一页${input?'输入':'输出'}`} disabled={!offset} onClick={()=>setOffsets({...offsets,[key]:Math.max(0,offset-20)})}/><small>{Math.floor(offset/20)+1} / {Math.ceil(page.total/20)}</small><IconButton icon="chevron-right" label={`下一页${input?'输入':'输出'}`} disabled={offset+20>=page.total} onClick={()=>setOffsets({...offsets,[key]:offset+20})}/></div>}</>:<p>{state?input?'尚未连接输入':'尚未连接输出，运行后自动创建文字成果':error?'连接暂不可用':'正在读取连接…'}</p>}
    </div>;})}
    {error&&<p role="alert" className="ai-error">{error}</p>}
  </section></details>;
}

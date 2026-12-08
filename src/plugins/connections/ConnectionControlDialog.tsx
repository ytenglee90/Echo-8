'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {ConnectionRecord} from '../../protocols/connections.ts';
import type {ContentSummary} from '../../protocols/content.ts';
import {IconButton} from '../../ui/Icon.tsx';

export function ConnectionControlDialog({client}:{client:ViewClient}){
  const [edge,setEdge]=useState<ConnectionRecord>();
  useEffect(()=>{let alive=true;const refresh=()=>void client.ask<ConnectionRecord|undefined>('connection.properties@1').then(value=>{if(alive)setEdge(value);}).catch(()=>{if(alive)setEdge(undefined);});refresh();const stop=client.subscribeSignal('connections.controlEditor.changed@1',refresh);return()=>{alive=false;stop();};},[client]);
  return edge?<ConnectionControlForm key={edge.id} client={client} edge={edge} onClose={()=>void client.dispatch('connection.properties.close@1')}/>:null;
}
function ConnectionControlForm({client,edge,onClose}:{client:ViewClient;edge:ConnectionRecord;onClose:()=>void}){
  const [kind,setKind]=useState(edge.control?'loop':'task'),[rounds,setRounds]=useState(edge.control?.maxRounds??3),[source,setSource]=useState(edge.control?.roundSource?.nodeId??'');
  const [nodes,setNodes]=useState<ContentSummary[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{let alive=true;void client.request<ContentSummary[]>('content.summaries@1').then(items=>{if(alive)setNodes(items);}).catch(()=>undefined);return()=>{alive=false;};},[client]);
  const save=()=>{setError('');setBusy(true);void client.dispatch('connection.setControl@1',{id:edge.id,expectedRevision:edge.revision,control:kind==='loop'?{...edge.control,version:1,kind:'loop',maxRounds:rounds,roundSource:source?{version:1,nodeId:source}:undefined}:null}).then(onClose).catch(e=>setError(e instanceof Error?e.message:String(e))).finally(()=>setBusy(false));};
  return <div className="confirmation-dialog-backdrop" onPointerDown={()=>{if(!busy)onClose();}}><section className="confirmation-dialog connection-control-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-control-title" onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Escape'&&!busy){event.stopPropagation();onClose();}}}>
    <header><div className="confirmation-dialog-copy"><strong id="connection-control-title">连线属性</strong><p>拖动箭头可更换循环起点。</p></div><IconButton autoFocus icon="close" label="关闭连线属性" onClick={onClose} disabled={busy}/></header>
    <form onSubmit={event=>{event.preventDefault();save();}}>
      <label>连线用途<select aria-label="连线用途" value={kind} onChange={event=>setKind(event.target.value)}><option value="task">任务依赖</option><option value="loop">循环回退</option></select></label>
      {kind==='loop'&&<>
        <label>轮数来源<select aria-label="轮数来源" value={source?'text':'fixed'} onChange={event=>setSource(event.target.value==='fixed'?'':nodes[0]?.id??'')}><option value="fixed">固定轮数</option><option value="text" disabled={!nodes.length}>文本数值</option></select></label>
        {source?<label>轮数文本<select aria-label="轮数文本" required value={source} onChange={event=>setSource(event.target.value)}>{!nodes.some(node=>node.id===source)&&<option value={source}>原文本已不可用，请重新选择</option>}{nodes.map(node=><option key={node.id} value={node.id}>{node.title||'未命名文本'}</option>)}</select></label>:<label>最多循环轮数<input aria-label="最多循环轮数" type="number" required min={1} max={10} step={1} value={rounds} onChange={event=>setRounds(Number(event.target.value))}/></label>}
        <p>{source?'文本只填 1–10 的整数。':'达到轮数上限仍未通过时暂停。'}</p>
      </>}
      {error&&<p className="confirmation-dialog-error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>取消</button><button type="submit" disabled={busy}>保存连线属性</button></footer>
    </form>
  </section></div>;
}

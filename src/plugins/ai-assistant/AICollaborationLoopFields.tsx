'use client';
import { useState } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { AIAssistantTaskSettings } from '../../protocols/ai-agent.ts';
import type { CollaborationGraph } from '../../protocols/ai-collaboration.ts';
import { AIAssistantConnectionList } from './AIAssistantConnectionList.tsx';

export function AICollaborationLoopFields({client,task,graph,cardId,onChange}:{client:ViewClient;task:AIAssistantTaskSettings;graph:CollaborationGraph;cardId:string;onChange:(task:AIAssistantTaskSettings)=>void}){
  const [error,setError]=useState(''),loop=task.loop,enabled=task.loopEnabled??!!loop;
  const incoming=graph.cards.filter(card=>card.loop?.entryId===cardId),entry=loop&&graph.cards.find(card=>card.id===loop.entryId);
  const detail=(rule:NonNullable<AIAssistantTaskSettings['loop']>)=>`AI 助手 · ${rule.roundSource?'轮数取自文本':`最多 ${rule.maxRounds} 轮`}`;
  const locate=(id:string)=>void(async()=>{setError('');try{await client.dispatch('selection.set',{ids:[id],mode:'replace'});await client.dispatch('canvas.focusEntity',{id});}catch(e){setError(e instanceof Error?e.message:String(e));}})();
  return <section className="ai-collaboration-loop-fields" aria-label="循环执行设置">
    <div className="ai-tools-toggle"><div><strong>循环执行</strong><small>按所选技能检查，未通过就重做，通过后继续。</small></div><button type="button" role="switch" aria-label="循环执行" aria-checked={enabled} onClick={()=>onChange({...task,loopEnabled:!enabled,...enabled?{loop:undefined}:{}})}>{enabled?'已开启':'已关闭'}</button></div>
    {enabled&&!loop&&<p className="ai-field-help">从本助手的输出端口拖线到循环起点。</p>}
    {(incoming.length>0||loop)&&<section className="ai-assistant-connections" aria-label="循环连接"><div className="ai-assistant-connection-section">
      <strong>循环连接<small>{incoming.length+(loop?1:0)}</small></strong>
      {loop&&<div><h4>返回起点</h4><AIAssistantConnectionList label="循环返回起点" items={[{key:loop.entryId,id:loop.entryId,title:entry?.name??'助手已不存在',detail:detail(loop)}]} onLocate={locate}/></div>}
      {incoming.length>0&&<div><h4>回到本助手</h4><AIAssistantConnectionList label="回到本助手的循环" items={incoming.map(card=>({key:card.id,id:card.id,title:card.name,detail:detail(card.loop!)}))} onLocate={locate}/></div>}
    </div></section>}
    {enabled&&loop&&<p className="ai-field-help">拖动箭头改起点，拖动把手调高度。</p>}
    {error&&<p role="alert" className="ai-error">{error}</p>}
  </section>;
}

'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import type {AIMemoryCatalogSnapshot,AIStatusSignal} from '../../protocols/ai.ts';
import type {AIAssistantState} from './types.ts';
import {AIMemoryCenter} from './AIMemoryViews.tsx';
import {chooseAIMemoryDirectory} from './memory-directory-picker.ts';
export function AIAssistantMemorySettings({client,assistantId}:{client:ViewClient;assistantId:string}){
 const [data,setData]=useState<{state:AIAssistantState;catalog:AIMemoryCatalogSnapshot}>(),[status,setStatus]=useState<AIStatusSignal>({state:'idle',message:''}),[error,setError]=useState('');
 useEffect(()=>{let active=true,sequence=0;const refresh=()=>{const id=++sequence;void Promise.all([client.ask<AIAssistantState>('ai.state'),client.ask<AIMemoryCatalogSnapshot>('ai.memoryCatalog')]).then(([state,catalog])=>{if(active&&id===sequence)setData({state,catalog});}).catch(e=>{if(active)setError(String(e));});};refresh();const stops=['ai.state.invalidated','ai.memory.invalidated','ai.catalog.invalidated'].map(type=>client.subscribeSignal(type,refresh));stops.push(client.subscribeSignal<AIStatusSignal>('ai.status',e=>{setStatus(e.payload);refresh();}));return()=>{active=false;stops.forEach(stop=>stop());};},[client]);
 if(!data)return error?<p role="alert">{error}</p>:<p>正在读取记忆库…</p>;
 const assistant=data.state.assistants.find(a=>a.id===assistantId),session=data.state.sessions.find(s=>s.id===assistant?.sessionId);
 const save=async()=>{if(!session)return;setError('');try{if(!data.state.memoryFiles.linked){const directory=await chooseAIMemoryDirectory(client);if(!directory)throw new Error('当前浏览器不支持选择文件夹，请使用 Chromium 版 Echo-8');await client.dispatch('ai.memory.linkDirectory',{directory});}await client.dispatch('ai.session.save',{sessionId:session.id});}catch(e){if((e as {name?:string}).name!=='AbortError')setError(e instanceof Error?e.message:String(e));}};
 return <AIMemoryCenter onOpenOriginal={()=>void client.dispatch('ai.agent.options.close@1')} client={client} catalog={data.catalog} assistantId={assistantId} selectedSourceIds={new Set(assistant?.memorySourceIds??[])} contextMode={assistant?.contextMode??'automatic'} memoryCandidates={data.state.memoryCandidates} currentSessionId={session?.id} currentSessionTurns={session?.turns??0} memoryFiles={data.state.memoryFiles} status={status} onSaveSession={()=>void save()} onCorrectMemory={prompt=>{client.emit('ai.composer.prefill@1',{assistantId,prompt});void client.dispatch('ai.agent.options.close@1');}} error={error} onError={setError}/>;
}

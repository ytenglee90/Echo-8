'use client';
import {useEffect,useState} from 'react';
import type {ViewClient} from '../../core/contracts.ts';
import {IconButton} from '../../ui/Icon.tsx';
export function AIAssistantSettingsButton({client,assistantId,hasSkills}:{client:ViewClient;assistantId:string;hasSkills:boolean}){
 const [open,setOpen]=useState(false);
 useEffect(()=>{let active=true;const refresh=()=>void client.ask<{assistantId:string}|undefined>('ai.agent.options@1').then(v=>{if(active)setOpen(v?.assistantId===assistantId);}).catch(()=>undefined);refresh();const stop=client.subscribeSignal('ai.agent.options.changed@1',refresh);return()=>{active=false;stop();};},[client,assistantId]);
 return <IconButton icon="book-open" className={`icon-button ai-agent-options-button${hasSkills?' has-skills':''}${open?' is-open':''}`} label="助手设置" aria-description={hasSkills?'已选技能':'通用助手'} aria-pressed={hasSkills} aria-expanded={open} onClick={()=>void client.dispatch('ai.agent.options.open@1',{assistantId})}/>;
}

import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import type {ViewClient} from '../src/core/contracts.ts';
import {useAIComposerController} from '../src/plugins/ai-assistant/use-ai-composer-controller.ts';
import {emptyCollaborationGraph} from '../src/protocols/ai-collaboration.ts';

const requests:string[]=[],pending:Array<{resolve:()=>void;reject:()=>void}>=[];
let notify=()=>{};
let clearNotifications=0;
const client={
 ask:async(type:string)=>{
  if(type!=='ai.collaboration.state@1')throw Error('Unexpected fixture query: '+type);
  return {graph:emptyCollaborationGraph()};
 },
 dispatch:async(_type:string,input:{prompt:string})=>{
  requests.push(input.prompt);notify();
  await new Promise<void>((resolve,reject)=>pending.push({resolve,reject:()=>reject(Error('synthetic acknowledgement failure'))}));
 },
 emit:(type:string,input:{draft?:string})=>{if(type==='ai.composer.draft.preview'&&input.draft===''){clearNotifications++;notify();}},
} as unknown as ViewClient;
const session={id:'composer-regression-session',title:'合成对话',revision:0,turns:0,createdAt:0,updatedAt:0};
const savedAssistant={id:'composer-regression',sessionId:session.id,rect:{x:0,y:0,width:500,height:600},composerHeight:100,view:'chat' as const,createdAt:0,draft:'保存的旧草稿'};
const noop=()=>{};
function Fixture(){
 const [,refresh]=useState(0),[acknowledged,setAcknowledged]=useState(0),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 useEffect(()=>{notify=()=>refresh(value=>value+1);return()=>{notify=()=>{};};},[]);
 const {textareaRef,prompt,composerProps}=useAIComposerController({client,assistantId:'composer-regression',assistant:loaded?savedAssistant:undefined,activeSession:session,catalog:{sources:[]},selectedProviderId:'',selectedProviderConfigured:true,status:'idle',panelHeight:600,stableHeight:100,dropReady:false,setPrepared:noop,onSubmitted:noop,onError:setError});
 const acknowledge=(index:number,reject=false)=>{const entry=pending[index];if(!entry)throw Error('missing pending acknowledgement');if(reject)entry.reject();else entry.resolve();setTimeout(()=>setAcknowledged(value=>value+1),0);};
 return <main><label>下一条草稿<textarea ref={textareaRef} value={prompt} onChange={composerProps.onChange} onKeyDown={composerProps.onKeyDown}/></label><button onClick={composerProps.onSend}>发送</button><button onClick={()=>setLoaded(true)}>载入保存草稿</button><output aria-label="已确认数">{acknowledged}</output><output aria-label="清空广播数">{clearNotifications}</output><output aria-label="错误">{error}</output><ol aria-label="实际提交">{requests.map((text,index)=><li key={index}>{text}<button onClick={()=>acknowledge(index)}>确认 {index+1}</button><button onClick={()=>acknowledge(index,true)}>拒绝 {index+1}</button></li>)}</ol></main>;
}
function Root(){const [instance,setInstance]=useState(0);return <><button onClick={()=>setInstance(value=>value+1)}>重开编辑器</button><Fixture key={instance}/></>;}
createRoot(document.getElementById('root')!).render(React.createElement(Root));

'use client';

export interface AssistantConnectionListItem {key:string;id:string;title:string;detail:string}
export function AIAssistantConnectionList({label,items,onLocate}:{label:string;items:AssistantConnectionListItem[];onLocate:(id:string)=>void}){
  return <ul aria-label={label}>{items.map(item=><li key={item.key}>
    <button type="button" title="定位原画布对象" onClick={()=>onLocate(item.id)}>{item.title}</button>
    <small>{item.detail}</small>
  </li>)}</ul>;
}

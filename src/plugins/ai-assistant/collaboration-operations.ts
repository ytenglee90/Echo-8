import {createId,type PluginContext,type CommandOutcome,type PatchOperation} from '../../core/contracts.ts';
import type {CanvasControlAction,CanvasOperationParticipant,CanvasOperationParticipantRequest,CanvasOperationReceipt} from '../../protocols/canvas-control.ts';
import type {CollaborationGraph,CollaborationRun,CollaborationLinkLabels} from '../../protocols/ai-collaboration.ts';
import {assistantGeometry,collaborationLinks} from './collaboration-canvas.ts';
import type {ConnectionGraphSnapshot,ConnectionLogicalGraph,ConnectionLoopControl} from '../../protocols/connections.ts';

export interface CanvasBinding {id:string;from:string;to:string;line:'solid'|'dashed'}
export interface CollaborationCanvasBindings {version:1|2;values:Record<string,CanvasBinding>}
const NS='aiCollaboration';
export function registerCollaborationOperations(context:PluginContext,options:{graph():CollaborationGraph;run():CollaborationRun|undefined;labels():CollaborationLinkLabels}){
  const pending=new Map<string,{prepare:NonNullable<CanvasOperationParticipant['preparation']>;commit(receipt:CanvasOperationReceipt):Promise<CanvasOperationParticipant>}>();
  context.resources.track('other',()=>pending.clear());
  context.capabilities.provide<CanvasOperationParticipantRequest,CanvasOperationParticipant>({key:'canvasControl.operationParticipant@1',invoke:async request=>{
    if(request.owner!==context.pluginId)return {handled:false};const entry=pending.get(request.token);if(!entry)throw new Error('协作画布操作授权已失效');
    return request.phase==='prepare'?{handled:true,preparation:entry.prepare}:entry.commit(request.receipt);
  }});
  const bindings=()=>{
    const saved=context.store.readValue<CollaborationCanvasBindings>(NS,'canvasBindings')??{version:2,values:{}};
    if(saved.version!==1&&saved.version!==2)throw new Error('画布绑定版本不受支持，已保留原始数据');return saved;
  };
  const execute=async(outcome:CommandOutcome,actions:CanvasControlAction[]=[],finalize?:(receipt:CanvasOperationReceipt)=>Promise<CommandOutcome>):Promise<CommandOutcome>=>{
    const tx=outcome.transaction;if(!tx)return outcome;
    let graph=options.graph(),run=options.run();
    for(const p of tx.patches)if(p.namespace===NS){if(p.key==='graph'&&p.op==='set')graph=p.value as CollaborationGraph;if(p.key==='latestRunId'&&p.op==='delete')run=undefined;if(p.key.startsWith('run:')&&p.op==='set')run=p.value as CollaborationRun;}
    const previous=bindings(),desired=collaborationLinks(graph,run),current=await context.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
    const present=new Map(current.connections.map(edge=>[edge.id,edge])),next:Record<string,CanvasBinding>={},created=new Map<string,string>();
    const refs=new Set(actions.flatMap(action=>'ref'in action?[action.ref]:[])),initialLabelSizes:Record<string,{width:number;height:number}>={},connectionControls:Record<string,ConnectionLoopControl>={};
    const logical=await context.capabilities.request<ConnectionLogicalGraph>('connections.logicalGraph@1');
    for(const [index,link]of desired.entries()){
      const prior=previous.values[link.id],line=link.relation==='insert'?'dashed':'solid';
      const loop=link.kind==='loop'?graph.cards.find(card=>card.id===link.from)?.loop:undefined;
      const control:ConnectionLoopControl|undefined=loop?{version:1,kind:'loop',maxRounds:loop.maxRounds,...loop.roundSource?{roundSource:loop.roundSource}:{}}:undefined;
      const defaultLabel=loop?loop.roundSource?'循环 · 轮数读取文本':`循环 · 最多 ${loop.maxRounds} 轮`:undefined;
      if(prior&&present.has(prior.id)){
        next[link.id]={...prior,line};
        if(control){
          for(const id of logical.links.find(edge=>edge.id===prior.id)?.segments??[prior.id]){
            const edge=present.get(id)!;
            const nextControl={...edge.control,...control};if(!control.roundSource)delete nextControl.roundSource;
            if(JSON.stringify(edge.control)!==JSON.stringify(nextControl)){
              connectionControls[id]=nextControl;
              actions.push({type:'update-connection',id,...id===prior.id&&(!edge.label||edge.label==='下一轮'||edge.label==='循环 · 轮数读取文本'||/^循环 · 最多 \d+ 轮(?: · 文本数值)?$/u.test(edge.label))?{label:defaultLabel}:{}});
            }
          }
        }else if(prior.line!==line)actions.push({type:'update-connection',id:prior.id,line});
        continue;
      }
      const ref='collab-edge-'+index;created.set(link.id,ref);
      if(control)connectionControls[ref]=control;
      const size=options.labels().sizes?.[link.id];if(size)initialLabelSizes[ref]=size;
      actions.push({type:'create-connection',ref,from:link.from,to:link.to,line,...options.labels().values[link.id]?{label:options.labels().values[link.id]}:defaultLabel?{label:defaultLabel}:{}});
      next[link.id]={id:ref,from:link.from,to:link.to,line};
    }
    const deleted=Object.entries(previous.values).filter(([key,edge])=>!desired.some(link=>link.id===key)&&present.has(edge.id)).map(([,edge])=>edge.id);
    if(deleted.length)actions.push({type:'delete',ids:deleted});
    // Pure orchestration metadata does not depend on a canvas mutation owner.
    if(!actions.length&&!finalize)return outcome;
    const token=createId('collaboration-canvas'),sourceIds=[...new Set(actions.flatMap(action=>[...('id'in action?[action.id]:action.type==='delete'?action.ids:action.type==='create-connection'?[action.from,action.to]:[]),...('members'in action?action.members??[]:[])]).filter(id=>!refs.has(id)))];
    const large=actions.length>100||actions.some(action=>action.type==='delete'&&action.ids.length>80)||JSON.stringify(actions).length>125000;
    pending.set(token,{prepare:{...large?{version:2 as const}:{},plan:{version:2,actions},sourceIds,targets:graph.cards.map(assistantGeometry),label:tx.label,history:tx.history!==false,initialLabelSizes,connectionControls},commit:async receipt=>{
      const resolved=Object.fromEntries(Object.entries(next).map(([key,edge])=>{
        const from=receipt.created[edge.from]??edge.from,to=receipt.created[edge.to]??edge.to;
        const logical=desired.find(link=>link.id===key)!;
        const resolvedKey='assistant-link:'+ [logical.kind,from,to].map(encodeURIComponent).join(':');
        return [resolvedKey,{...edge,id:created.has(key)?receipt.created[created.get(key)!]!:edge.id,from,to}];
      }));
      const final=finalize?await finalize(receipt):outcome;
      const patches:PatchOperation[]=[...final.transaction?.patches??[],{op:'set',domain:'document',namespace:NS,key:'canvasBindings',value:{version:2,values:resolved}}];
      return {handled:true,patches,events:final.transaction?.events};
    }});
    try{const receipt=await context.commands.invoke(large?'canvasControl.execute@2':'canvasControl.execute@1',{owner:context.pluginId,token});return {result:finalize?receipt:outcome.result};}finally{pending.delete(token);}
  };
  return {execute,bindings,busy:()=>pending.size>0};
}

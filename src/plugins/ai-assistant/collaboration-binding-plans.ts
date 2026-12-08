import type {PluginContext} from '../../core/contracts.ts';
import {connectionExecutionControl,isTitleConnection,type ConnectionBindingChanges,type ConnectionEndpoint,type ConnectionLoopControl} from '../../protocols/connections.ts';
import type {EntityDeletePlan} from '../../protocols/selection.ts';
import type {CollaborationGraph,CollaborationRun} from '../../protocols/ai-collaboration.ts';
import {collaborationLoopCreationControl} from '../../protocols/ai-collaboration-loop.ts';
import {cleanCollaborationInsertion} from './collaboration-relations.ts';
import {collaborationLinks} from './collaboration-canvas.ts';
import type {CollaborationCanvasBindings} from './collaboration-operations.ts';

export function registerCollaborationBindingPlans(context:PluginContext,options:{graph():CollaborationGraph;run():CollaborationRun|undefined;bindings():CollaborationCanvasBindings;busy():boolean;plan(next:CollaborationGraph):EntityDeletePlan}){
  context.capabilities.provide<{from:ConnectionEndpoint;to:ConnectionEndpoint},ConnectionLoopControl|undefined>({key:'connections.creationControl@1',invoke:input=>{
    return collaborationLoopCreationControl(options.graph(),input.from.nodeId,input.to.nodeId);
  }});
  context.capabilities.provide<ConnectionBindingChanges,EntityDeletePlan>({key:'connections.bindingChangesPlan@1',invoke:async input=>{
    if(options.busy())return {patches:[]};
    const before=options.graph(),values={...options.bindings().values};let cards=before.cards;
    for(const change of input.changes){
      if(change.before&&change.after&&change.before.from.nodeId===change.after.from.nodeId&&change.before.to.nodeId===change.after.to.nodeId&&isTitleConnection(change.before)===isTitleConnection(change.after)&&JSON.stringify(connectionExecutionControl(change.before.control))===JSON.stringify(connectionExecutionControl(change.after.control)))continue;
      const old=Object.entries(values).find(([,edge])=>edge.id===change.before?.id);
      const priorLoop=old?.[0].startsWith('assistant-link:loop:')||!!change.before?.control;
      if(priorLoop){cards=cards.map(card=>card.id===(old?.[1].from??change.before?.from.nodeId)?{...card,loopEnabled:true,loop:undefined}:card);if(old)delete values[old[0]];}
      if(change.after?.control){
        const edge=change.after,from=cards.find(card=>card.id===edge.from.nodeId),to=cards.find(card=>card.id===edge.to.nodeId);
        if(!from||!to)throw new Error('循环线的两端必须是助手的输出口与输入口');
        if(from.loop)throw new Error('每位验收助手只能有一条循环回路线');
        const control=edge.control!;
        cards=cards.map(card=>card.id===from.id?{...card,loopEnabled:true,loop:{version:2,criteriaSource:'skills',entryId:to.id,maxRounds:control.maxRounds,...control.roundSource?{roundSource:control.roundSource}:{}}}:card.id===to.id&&!priorLoop?{...card,upstreamIds:card.upstreamIds.filter(id=>id!==from.id)}:card);
        if(old)delete values[old[0]];
        values['assistant-link:'+['loop',from.id,to.id].map(encodeURIComponent).join(':')]={id:edge.id,from:from.id,to:to.id,line:'solid'};
        continue;
      }
      if(priorLoop&&!change.after)continue;
      if(old){
        if(priorLoop)delete values[old[0]];
        const [,edge]=old,styleOnly=change.after?.from.nodeId===edge.from&&change.after?.to.nodeId===edge.to;
        if(!styleOnly)cards=cards.map(card=>cleanCollaborationInsertion({...card,
          ...(card.id===edge.to?{inputNodeIds:card.inputNodeIds.filter(id=>id!==edge.from),upstreamIds:card.upstreamIds.filter(id=>id!==edge.from),...card.objectBindings?{objectBindings:{...card.objectBindings,inputGroupIds:card.objectBindings.inputGroupIds.filter(id=>id!==edge.from),insertionGroupIds:card.objectBindings.insertionGroupIds.filter(id=>id!==edge.from)}}:{}}:{}),
          ...(card.id===edge.from?{outputNodeIds:card.outputNodeIds?.filter(id=>id!==edge.to),hiddenOutputNodeIds:[...new Set([...card.hiddenOutputNodeIds??[],edge.to])],...card.objectBindings?{objectBindings:{...card.objectBindings,outputGroupId:card.objectBindings.outputGroupId===edge.to?undefined:card.objectBindings.outputGroupId}}:{}}:{})}));delete values[old[0]];
      }
      const edge=change.after;if(!edge)continue;
      const from=cards.find(card=>card.id===edge.from.nodeId),to=cards.find(card=>card.id===edge.to.nodeId);
      if(!from&&!to)continue;if(edge.from.kind==='junction'||edge.to.kind==='junction')continue;
      const insert=!(from&&to);
      const groups=await context.capabilities.request<import('../../protocols/groups.ts').GroupRecord[]>('groups.list@1').catch(()=>[]),inputGroup=groups.find(group=>group.id===edge.from.nodeId),outputGroup=groups.find(group=>group.id===edge.to.nodeId);
      const text=from&&!to&&!outputGroup?(await context.capabilities.request<import('../../protocols/content.ts').ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:[edge.to.nodeId]}))[0]:undefined;
      if(from&&!to&&!outputGroup&&!text||to&&!from&&!inputGroup&&!(await context.capabilities.request<import('../../protocols/content.ts').ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:[edge.from.nodeId]}))[0])throw new Error('助手的资料和成果只能连接画布上的文字节点、文本框或群组');
      cards=cards.map(card=>{
        if(to?.id===card.id&&inputGroup){const bindings=card.objectBindings??{version:1 as const,inputGroupIds:[],insertionGroupIds:[]};return {...card,objectBindings:{...bindings,inputGroupIds:[...new Set([...bindings.inputGroupIds,inputGroup.id])],insertionGroupIds:insert?[...new Set([...bindings.insertionGroupIds,inputGroup.id])]:bindings.insertionGroupIds.filter(id=>id!==inputGroup.id)}};}
        if(from?.id===card.id&&outputGroup){if(card.objectBindings?.outputGroupId&&card.objectBindings.outputGroupId!==outputGroup.id)throw new Error('每位助手只能绑定一个输出群组，请先断开原输出群组');return {...card,objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],...card.objectBindings,outputGroupId:outputGroup.id}};}
        if(to?.id===card.id){const insertion=card.insertion??{version:1 as const,nodeIds:[],upstreamIds:[],outputs:[]};
          return {...card,...from?{upstreamIds:[...new Set([...card.upstreamIds,from.id])]}:{inputNodeIds:[...new Set([...card.inputNodeIds,edge.from.nodeId])]},insertion:{...insertion,nodeIds:from?insertion.nodeIds:[...new Set([...insertion.nodeIds,edge.from.nodeId])],upstreamIds:insertion.upstreamIds.filter(id=>id!==from?.id)}};
        }
        if(from?.id===card.id&&!to){const ids=[...new Set([...card.outputNodeIds??[],edge.to.nodeId])];return {...card,outputNodeIds:ids,outputTitles:ids.map((id,i)=>card.outputNodeIds?.includes(id)?card.outputTitles[card.outputNodeIds.indexOf(id)]??'任务成果':text?.title??'任务成果'+(i+1)),hiddenOutputNodeIds:card.hiddenOutputNodeIds?.filter(id=>id!==edge.to.nodeId)};}return card;
      });
      const kind=from&&to?'upstream':to?'input':'output',key='assistant-link:'+ [kind,edge.from.nodeId,edge.to.nodeId].map(encodeURIComponent).join(':');
      values[key]={id:edge.id,from:edge.from.nodeId,to:edge.to.nodeId,line:insert?'dashed':'solid'};
    }
    if(JSON.stringify(cards)===JSON.stringify(before.cards)&&JSON.stringify(values)===JSON.stringify(options.bindings().values))return {patches:[]};
    const next={...before,cards},plan=options.plan(next);let cleanup:EntityDeletePlan={patches:[]};
    if(options.run()){
      const desired=new Set(collaborationLinks(next).map(link=>link.id)),touched=new Set(input.changes.flatMap(change=>[...change.before?[change.before.id]:[],...change.after?[change.after.id]:[]]));
      const obsolete=Object.entries(values).filter(([key])=>!desired.has(key));for(const [key]of obsolete)delete values[key];
      const native=await context.capabilities.request<import('../../protocols/connections.ts').ConnectionGraphSnapshot>('connections.graph@1');
      const ids=new Set(obsolete.map(([,edge])=>edge.id));
      const connections=native.connections.filter(edge=>ids.has(edge.id)&&!touched.has(edge.id)).map(edge=>({id:edge.id,expectedRevision:edge.revision}));
      if(connections.length)cleanup=await context.capabilities.request<EntityDeletePlan>('connections.deletePlan@1',{connections});
    }
    return {...plan,patches:[...cleanup.patches,...plan.patches,{op:'set',domain:'document',namespace:'aiCollaboration',key:'canvasBindings',value:{version:2,values}}],events:[...cleanup.events??[],...plan.events??[]]};
  }});
}

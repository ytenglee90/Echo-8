import type {PluginContext} from '../../core/contracts.ts';
import {isTitleConnection,type ConnectionGraphSnapshot} from '../../protocols/connections.ts';
import type {AIAssistantConnections,AIAssistantConnectionItem} from '../../protocols/ai-agent.ts';
import type {CollaborationGraph,CollaborationRun} from '../../protocols/ai-collaboration.ts';
import type {ContentSummary} from '../../protocols/content.ts';
import type {GroupRecord} from '../../protocols/groups.ts';
import {primaryCollaborationInputs} from './collaboration-relations.ts';
import {inspectAssistantConnectionContract} from './engine/connection-contract.ts';

/** Read actual owner edges, following routing points only. Metadata lookup is limited to the visible page. */
export async function readAssistantConnections(context:PluginContext,graph:CollaborationGraph,sessionId:string,inputOffset=0,outputOffset=0,run?:CollaborationRun):Promise<AIAssistantConnections>{
  const card=graph.cards.find(item=>item.sessionId===sessionId),empty=():AIAssistantConnections=>({version:1,inputs:{items:[],total:0},outputs:{items:[],total:0}});
  if(!card)return empty();
  const connections=await context.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  const junctions=new Set(connections.junctions.map(point=>point.id)),incoming=new Map<string,typeof connections.connections>(),outgoing=new Map<string,typeof connections.connections>();
  for(const edge of connections.connections){if(!incoming.has(edge.to.nodeId))incoming.set(edge.to.nodeId,[]);if(!outgoing.has(edge.from.nodeId))outgoing.set(edge.from.nodeId,[]);incoming.get(edge.to.nodeId)!.push(edge);outgoing.get(edge.from.nodeId)!.push(edge);}
  const trace=(direction:'input'|'output')=>{
    const adjacent=direction==='input'?incoming:outgoing,queue=[{id:card.id,relation:'flow' as 'flow'|'insert'}],seen=new Set<string>(),found=new Map<string,{id:string;relation:'flow'|'insert'}>();
    for(let index=0;index<queue.length;index++){
      const point=queue[index]!,key=point.id+':'+point.relation;if(seen.has(key))continue;seen.add(key);
      for(const edge of adjacent.get(point.id)??[]){const id=direction==='input'?edge.from.nodeId:edge.to.nodeId,relation=point.relation==='insert'||isTitleConnection(edge)?'insert' as const:'flow' as const;if(id===card.id)continue;
        if(junctions.has(id))queue.push({id,relation});else found.set(id+':'+relation,{id,relation});}
    }
    return [...found.values()];
  };
  const inputs=trace('input').filter(item=>!graph.cards.some(controller=>controller.id===item.id&&controller.loop?.entryId===card.id)),outputs=trace('output').filter(item=>item.id!==card.loop?.entryId),pages=[inputs.slice(inputOffset,inputOffset+20),outputs.slice(outputOffset,outputOffset+20)],ids=[...new Set(pages.flat().map(item=>item.id))];
  const [nodes,groups]=await Promise.all([context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:ids}),context.capabilities.request<GroupRecord[]>('groups.list@1').catch(()=>[])]);
  const names=new Map<string,Omit<AIAssistantConnectionItem,'relation'>>([...nodes.map(node=>({id:node.id,title:node.title,kind:node.presentation==='text-box'?'text-box' as const:'text' as const})),...groups.filter(group=>ids.includes(group.id)).map(group=>({id:group.id,title:group.title,kind:'group' as const})),...graph.cards.filter(item=>ids.includes(item.id)).map(item=>({id:item.id,title:item.name,kind:'assistant' as const}))].map(item=>[item.id,item]));
  const items=(page:typeof inputs):AIAssistantConnectionItem[]=>page.map(item=>({...names.get(item.id)??{id:item.id,title:'对象暂不可用',kind:'text' as const},relation:item.relation}));
  const assistantIds=new Set(graph.cards.map(card=>card.id));
  const contract=await inspectAssistantConnectionContract(context,graph,run,false,connections);
  return {version:1,contract,...card.loop?{returnTo:{version:1 as const,id:card.loop.entryId,title:graph.cards.find(c=>c.id===card.loop!.entryId)?.name??card.loop.entryId,maxRounds:card.loop.maxRounds,criteriaSource:'skills' as const,...card.loop.roundSource?{roundSource:{...card.loop.roundSource}}:{}}}:{},primaryTotal:primaryCollaborationInputs(card).length,referenceTotal:inputs.filter(item=>!assistantIds.has(item.id)).length,displayTotal:outputs.filter(item=>!assistantIds.has(item.id)).length,downstreamTotal:outputs.filter(item=>assistantIds.has(item.id)).length,legacyMixedRouting:[...inputs,...outputs].some(item=>item.relation!==(assistantIds.has(item.id)?'flow':'insert')),inputs:{total:inputs.length,items:items(pages[0]!)},outputs:{total:outputs.length,items:items(pages[1]!)}};
}

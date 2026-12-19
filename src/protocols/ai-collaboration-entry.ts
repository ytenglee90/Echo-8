import { collaborationLoopGroups } from './ai-collaboration-loop.ts';
import { collaborationDependencies,type CollaborationGraph } from './ai-collaboration.ts';

/** An explicit user submission starts here, rather than executing earlier coordinator cards. */
export interface CollaborationTaskEntry {version:1;cardId:string;upstreamIds:string[]}
export function collaborationForwardScope(graph:CollaborationGraph,cardId:string):CollaborationGraph{
  if(!graph.cards.some(card=>card.id===cardId))throw new Error('助手卡已不存在');
  const selected=new Set([cardId]),loops=collaborationLoopGroups(graph);
  let changed=true;
  while(changed){
    changed=false;
    const include=(id:string)=>{if(!selected.has(id)){selected.add(id);changed=true;}};
    for(const loop of loops)if([...loop.members].some(id=>selected.has(id)))for(const id of loop.members)include(id);
    for(const card of graph.cards)if(collaborationDependencies(graph,card).some(id=>selected.has(id)))include(card.id);
  }
  const cards=graph.cards.filter(card=>selected.has(card.id)).map(card=>{
    const missing=collaborationDependencies(graph,card).filter(id=>!selected.has(id));
    // Only ordinary incoming flow at the explicit entry is waived. Bound references and fan-in remain required.
    if(missing.length&&(card.id!==cardId||missing.some(id=>!card.upstreamIds.includes(id)||card.sequence?.inputs?.some(input=>input.upstreamId===id)))){
      throw new Error(`${card.name}还需要范围外上游 ${missing.map(id=>graph.cards.find(card=>card.id===id)?.name??id).join('、')}；请从共同上游启动或补齐实际输入`);
    }
    return card.id===cardId?{...card,upstreamIds:card.upstreamIds.filter(id=>selected.has(id))}:card;
  });
  return {...graph,cards};
}

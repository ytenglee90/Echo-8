import type { CollaborationGraph } from '../../../protocols/ai-collaboration.ts';

/** Declared write order comes only from explicit task edges, never card position or name. */
export function assertAssistantOutputOrder(graph:CollaborationGraph,cards:Array<{cardId:string;outputIds:string[]}>):void{
  const precedes=(from:string,to:string,seen=new Set<string>()):boolean=>{
    if(seen.has(to))return false;seen.add(to);
    const card=graph.cards.find(c=>c.id===to);return !!card&&(card.upstreamIds.includes(from)||card.upstreamIds.some(id=>precedes(from,id,seen)));
  };
  for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
    const a=cards[i]!,b=cards[j]!,overlap=a.outputIds.filter(id=>b.outputIds.includes(id));
    if(overlap.length&&!precedes(a.cardId,b.cardId)&&!precedes(b.cardId,a.cardId))throw new Error(`多张助手卡并行写入同一目标：${a.cardId}、${b.cardId}；目标 ${overlap.join('、')}。请用任务连接明确写入顺序`);
  }
}

import type { PluginContext } from '../../core/contracts.ts';
import { isAppearanceEntityUpdateRequest, type AppearanceReadRequest, type AppearanceReadContribution, type AppearanceUpdateRequest, type AppearanceUpdatePlan, type AppearanceColorReadRequest, type AppearanceColorContribution } from '../../protocols/appearance.ts';
import { AI_COLLABORATION_NAMESPACE, type CollaborationGraph } from '../../protocols/ai-collaboration.ts';

export const DEFAULT_ASSISTANT_COLOR='#ffffff';
/** The palette composes owner plans into its ordinary atomic color transaction. */
export function registerCollaborationAppearance(context:PluginContext,graph:()=>CollaborationGraph) {
  const plan=(next:CollaborationGraph,changed:number):AppearanceUpdatePlan=>({changed,patches:changed?[{op:'set',domain:'document',namespace:AI_COLLABORATION_NAMESPACE,key:'graph',value:{...next,revision:next.revision+1}}]:[],events:changed?[{type:'ai.collaboration.changed@1',payload:{}}]:[]});
  context.capabilities.provide<AppearanceReadRequest,AppearanceReadContribution>({key:'appearance.read@1',invoke:input=>{
    if(input?.mode!=='selection')return {targets:[]};
    const ids=new Set(input.selectedItems?.filter(item=>item.kind==='assistant').map(item=>item.id)??input.selectedIds),current=graph(),cards=current.cards.filter(card=>ids.has(card.id));
    const colors=cards.map(card=>card.color??DEFAULT_ASSISTANT_COLOR);
    return {targets:cards.length?[{kind:'assistant-fill',label:'助手卡',scopeLabel:`${cards.length} 张助手卡`,color:colors[0]!,mixed:new Set(colors).size>1,entities:cards.map((card,i)=>({id:card.id,revision:current.revision,expectedColor:colors[i]!}))}]:[]};
  }});
  context.capabilities.provide<AppearanceUpdateRequest,AppearanceUpdatePlan>({key:'appearance.updatePlan@1',invoke:input=>{
    if(input.kind!=='assistant-fill')return {patches:[],changed:0};
    if(!isAppearanceEntityUpdateRequest(input))throw new Error('助手卡颜色请求无效');
    const current=graph();
    for(const ref of input.entities){const card=current.cards.find(card=>card.id===ref.id);if(!card||ref.revision!==current.revision||(card.color??DEFAULT_ASSISTANT_COLOR).toLowerCase()!==ref.expectedColor.toLowerCase())throw new Error('助手卡已经变化，请重新打开调色盘');}
    const ids=new Set(input.entities.map(ref=>ref.id)),color=input.color.toLowerCase();let changed=0;
    return plan({...current,cards:current.cards.map(card=>{if(!ids.has(card.id)||card.color===color)return card;changed++;return {...card,color};})},changed);
  }});
  context.capabilities.provide<AppearanceColorReadRequest,AppearanceColorContribution>({key:'appearance.colors@1',invoke:()=>{
    const counts=new Map<string,number>();for(const card of graph().cards){const color=card.color??DEFAULT_ASSISTANT_COLOR;counts.set(color,(counts.get(color)??0)+1);}return {colors:[...counts].map(([color,count])=>({color,count}))};
  }});
  context.capabilities.provide<undefined,AppearanceUpdatePlan>({key:'appearance.resetPlan@1',invoke:()=>{const current=graph();let changed=0;const cards=current.cards.map(card=>{if(card.color===undefined)return card;const next={...card};delete next.color;changed++;return next;});return plan({...current,cards},changed);}});
}

import type { PluginContext } from '../../core/contracts.ts';
import type {
  CollaborationGraph,
  CollaborationRun,
  CollaborationCard,
} from '../../protocols/ai-collaboration.ts';
import type { ConnectionTargetsRequest, ConnectionTargetV2 } from '../../protocols/connections.ts';
import type { CanvasOverviewEntityV2, CanvasOverviewRequest } from '../../protocols/canvas.ts';
import type {
  EntityDeletePlan,
  EntityMovePlan,
  EntityMoveRequest,
  SelectionCatalogContribution,
} from '../../protocols/selection.ts';
import {loopParentOutputs} from '../../protocols/ai-collaboration-loop.ts';
import { readAssistantDefault } from './collaboration-appearance.ts';
import { PALETTE_PREFERENCES_CHANGED } from '../../protocols/appearance.ts';

export const ASSISTANT_CARD_WIDTH = 300, ASSISTANT_CARD_HEIGHT = 96;
export const assistantGeometry = (card: CollaborationCard): ConnectionTargetV2 & { kind: 'assistant' } => ({ id: card.id, x:card.x,y:card.y,width:ASSISTANT_CARD_WIDTH,height:ASSISTANT_CARD_HEIGHT,kind:'assistant',...card.loopEnabled&&!card.loop?{creationControl:{version:1,kind:'loop',maxRounds:3}}:{} });
export interface CollaborationLink { id: string; from: string; to: string; kind: 'input'|'output'|'upstream'|'loop'; cardId: string; relation:'flow'|'insert'; inheritedFrom?: string[] }
const linkId = (kind: string, from: string, to: string) => 'assistant-link:' + [kind,from,to].map(encodeURIComponent).join(':');
export function collaborationLinks(graph: CollaborationGraph, run?: CollaborationRun): CollaborationLink[] {
  return graph.cards.flatMap(card => {
    const task=run?.tasks[card.id];
    const feedback=graph.cards.filter(item=>item.loop?.entryId===card.id).flatMap(controller=>{const loopState=run?.loops?.[controller.id];return [...loopState?.entryOutputs??[],...loopState?.feedbackSource?[loopState.feedbackSource]:[]];});
    const groupedOutputs=task?.outputTargets?task.groups?.find(group=>group.id===task.outputTargets!.groupId)?.memberIds??[]:[];
    const resultGroup=run?.automation?.outputGroups[card.id];
    const inherited=[...task?.inputs??[],...task?.sequence?.completed.flatMap(item=>item.inputs)??[]].filter(source=>source.kind==='text').flatMap(source=>{
      const parents=card.upstreamIds.filter(id=>run&&loopParentOutputs(run,id).some(output=>output.id===source.id));
      return (parents.length||task?.outputs.some(output=>output.id===source.id))&&!run?.automation?[{id:source.id,parents}]:[];
    });
    return [
    ...(card.objectBindings?.inputGroupIds??[]).map(id=>({id:linkId('input',id,card.id),from:id,to:card.id,kind:'input' as const,cardId:card.id,relation:'insert' as const})),
    ...(card.objectBindings?.outputGroupId?[card.objectBindings.outputGroupId]:[]).map(id=>({id:linkId('output',card.id,id),from:card.id,to:id,kind:'output' as const,cardId:card.id,relation:'insert' as const})),
    ...(resultGroup?[{id:linkId('output',card.id,resultGroup),from:card.id,to:resultGroup,kind:'output' as const,cardId:card.id,relation:'insert' as const}]:[]),
    ...[...new Set([...card.inputNodeIds,...feedback.map(source=>source.id),...inherited.map(source=>source.id)])].map(id => ({ id:linkId('input',id,card.id),from:id,to:card.id,kind:'input' as const,cardId:card.id,relation:'insert' as const,
      ...(inherited.some(source=>source.id===id)?{inheritedFrom:inherited.find(source=>source.id===id)!.parents}:{}) })),
    ...card.upstreamIds.map(id => ({ id:linkId('upstream',id,card.id),from:id,to:card.id,kind:'upstream' as const,cardId:card.id,relation:'flow' as const })),
    ...(card.loop?[{id:linkId('loop',card.id,card.loop.entryId),from:card.id,to:card.loop.entryId,kind:'loop' as const,cardId:card.id,relation:'flow' as const}]:[]),
    ...[...new Set([...(card.outputNodeIds??[]),...resultGroup?[]:(task?.outputs??[]).map(o=>o.id).filter(id=>!groupedOutputs.includes(id))])].filter(id=>!card.hiddenOutputNodeIds?.includes(id))
      .map(id=>({id:linkId('output',card.id,id),from:card.id,to:id,kind:'output' as const,cardId:card.id,relation:'insert' as const})),
    ];
  });
}
export function registerCollaborationCanvas(context: PluginContext, options: {
  graph(): CollaborationGraph;
  graphPlan(label:string,next:CollaborationGraph): EntityDeletePlan;
  deletePlan(ids: Set<string>): EntityDeletePlan | Promise<EntityDeletePlan>;
}) {
  const overview = async (): Promise<CanvasOverviewEntityV2[]> => {
    const defaultColor = await readAssistantDefault(context);
    return options.graph().cards.map(card => ({
    id: card.id, kind: 'assistant', shape: 'capsule', label: card.name,
    x: card.x, y: card.y, width: ASSISTANT_CARD_WIDTH, height: ASSISTANT_CARD_HEIGHT,
    color: card.color ?? defaultColor,
    }));
  };
  context.capabilities.provide<CanvasOverviewRequest, CanvasOverviewEntityV2[]>({
    key: 'canvas.overview@2', invoke: overview,
  });
  const projectionKey = () => JSON.stringify(options.graph().cards.map(({ id, name, x, y, color }) => ({ id, name, x, y, color })));
  let overviewKey = projectionKey();
  const invalidateOverview = () => {
    const next = projectionKey();
    if (next === overviewKey) return;
    overviewKey = next;
    context.signals.emit('canvas.overview.invalidated');
  };
  context.signals.subscribe(PALETTE_PREFERENCES_CHANGED, () => context.signals.emit('canvas.overview.invalidated'));
  context.events.subscribe('ai.collaboration.changed@1', invalidateOverview);
  context.events.subscribe('history.changed', invalidateOverview);
  context.events.subscribe('document.replaced', invalidateOverview);
  context.capabilities.provide<ConnectionTargetsRequest|undefined,ConnectionTargetV2[]>({key:'connections.targets@2',invoke:input=>options.graph().cards.filter(c=>!input?.excludedIds?.includes(c.id)).map(assistantGeometry)});
  context.capabilities.provide<undefined,SelectionCatalogContribution>({key:'selection.entities@1',invoke:async()=>{
    const graph=options.graph();
    const entities:SelectionCatalogContribution['entities']=graph.cards.map(c=>({id:c.id,kind:'assistant',geometryRevision:graph.revision,bounds:{x:c.x,y:c.y,width:ASSISTANT_CARD_WIDTH,height:ASSISTANT_CARD_HEIGHT}}));
    return {owner:context.pluginId,entities};
  }});
  context.capabilities.provide<{ids:string[]},EntityDeletePlan>({key:'entity.deletePlan@1',invoke:input=>options.deletePlan(new Set(input?.ids??[]))});
  context.capabilities.provide<EntityMoveRequest,EntityMovePlan>({key:'entity.movePlan@1',invoke:input=>{
    const graph=options.graph(), positions=input.positions.filter(p=>graph.cards.some(c=>c.id===p.id));
    if(!positions.length)return {ids:[],patches:[]};
    const cards=graph.cards.map(c=>{const p=positions.find(p=>p.id===c.id);return p?{...c,x:p.x,y:p.y}:c;});
    return {ids:positions.map(p=>p.id),...options.graphPlan('移动助手卡片',{...graph,cards})};
  }});
}

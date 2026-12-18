import type { CollaborationCard } from '../../protocols/ai-collaboration.ts';

/** Count connected objects, not the individual text members of one source group/assistant. */
export function primaryCollaborationInputs(card:CollaborationCard):string[]{
 return [...new Set(card.upstreamIds)];
}

export function collaborationSourceRelation(card:CollaborationCard,nodeId:string):'flow'|'insert' {
  return card.inputNodeIds.includes(nodeId)?'insert':'flow';
}

export function cleanCollaborationInsertion(card:CollaborationCard):CollaborationCard {
  return {...card,...card.sequence?{sequence:{...card.sequence,...card.sequence.inputs?{inputs:card.sequence.inputs.filter(item=>card.upstreamIds.includes(item.upstreamId))}:{}}}:{},...card.insertion?{insertion:{version:1 as const,nodeIds:card.insertion.nodeIds.filter(id=>card.inputNodeIds.includes(id)),upstreamIds:card.insertion.upstreamIds.filter(id=>card.upstreamIds.includes(id)),outputs:card.insertion.outputs.filter(item=>card.upstreamIds.includes(item.upstreamId))}}:{},...card.objectBindings?{objectBindings:{...card.objectBindings,insertionGroupIds:card.objectBindings.insertionGroupIds.filter(id=>card.objectBindings!.inputGroupIds.includes(id))}}:{}};
}

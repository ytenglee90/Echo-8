import {isRecord,type PluginDocumentData} from '../../core/contracts.ts';

/** AI data 8 -> 9. Connection records are migrated exclusively by their own plugin. */
export function migrateCollaborationLinksV2(data:PluginDocumentData):PluginDocumentData {
  const before=data.aiCollaboration??{},next:Record<string,unknown>={...before,connectionRules:{version:2}};
  const graph=before.graph,ids=new Set(isRecord(graph)&&graph.version===1&&Array.isArray(graph.cards)?graph.cards.filter(isRecord).map(card=>card.id):[]);
  const bindings=before.canvasBindings;
  if(isRecord(bindings)&&(bindings.version===1||bindings.version===2)&&isRecord(bindings.values))next.canvasBindings={...bindings,version:2,values:Object.fromEntries(Object.entries(bindings.values).map(([id,edge])=>[id,isRecord(edge)&&(ids.has(edge.from)||ids.has(edge.to))?{...edge,line:ids.has(edge.from)&&ids.has(edge.to)?'solid':'dashed'}:edge]))};
  for(const [key,value]of Object.entries(before))if(key.startsWith('run:')&&isRecord(value)&&value.version===1&&value.state==='running')next[key]={...value,paused:true};
  return {...data,aiCollaboration:next};
}

import {isRecord,type PluginDocumentData} from '../../core/contracts.ts';
import {assistantConnectionLineV2,isTitleConnection,normalizeAssistantConnectionV2,type ConnectionRecord} from '../../protocols/connections.ts';
import {logicalConnectionPaths} from './junctions.ts';

/** Connections data 15 -> 16. Never retype an ordinary path through a shared routing network. */
export function migrateAssistantLinkRulesV2(data:PluginDocumentData):PluginDocumentData {
  const saved=data.connections??{},result={...saved},records=Object.values(saved).filter((value):value is ConnectionRecord=>isRecord(value)&&isRecord(value.from)&&isRecord(value.to));
  const save=(old:ConnectionRecord,next:ConnectionRecord)=>{if(JSON.stringify(old)!==JSON.stringify(next))result[old.id]={...next,revision:old.revision+1};};
  for(const record of records){try{save(record,normalizeAssistantConnectionV2(record));}catch{/* Malformed legacy records remain available to the normal validation/recovery path. */}}
  const at=new Map<string,ConnectionRecord[]>();
  for(const record of records)for(const endpoint of [record.from,record.to])if(endpoint.kind==='junction'){const list=at.get(endpoint.nodeId)??[];list.push(record);at.set(endpoint.nodeId,list);}
  const visited=new Set<string>();
  for(const point of at.keys()){
    if(visited.has(point))continue;const queue=[point],component=new Map<string,ConnectionRecord>();
    for(let i=0;i<queue.length;i++){const id=queue[i]!;if(visited.has(id))continue;visited.add(id);for(const edge of at.get(id)??[]){component.set(edge.id,edge);for(const end of [edge.from,edge.to])if(end.kind==='junction'&&!visited.has(end.nodeId))queue.push(end.nodeId);}}
    const paths=logicalConnectionPaths([...component.values()]);
    if(!paths.some(({record})=>assistantConnectionLineV2(record.from,record.to)))continue;
    const lines=new Set(paths.map(({record})=>assistantConnectionLineV2(record.from,record.to)??(isTitleConnection(record)?'dashed':'solid')));
    if(lines.size!==1)continue; // A mixed network needs an explicit reconnect, preserving every existing edge.
    const dashed=lines.has('dashed');
    for(const record of component.values())if(isTitleConnection(record)!==dashed)save(record,{...record,titleRoute:dashed,
      from:!record.from.kind&&dashed?{...record.from,side:'title'}:record.from,to:!record.to.kind&&dashed?{...record.to,side:'title'}:record.to});
  }
  return {...data,connections:result};
}

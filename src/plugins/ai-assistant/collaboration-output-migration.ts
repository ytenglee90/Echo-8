import {isRecord,type PluginDocumentData} from '../../core/contracts.ts';

/** AI data 9 -> 10. Keep old results/candidates, but never publish an old group-container attempt. */
export function migrateCollaborationGroupOutputs(data:PluginDocumentData):PluginDocumentData {
  const before=data.aiCollaboration??{},next={...before};
  for(const [key,value]of Object.entries(before)){
    if(!key.startsWith('run:')||!isRecord(value)||value.version!==1||value.state!=='running'||!isRecord(value.graph)||value.graph.version!==1||!Array.isArray(value.graph.cards)||!isRecord(value.tasks))continue;
    const cards=value.graph.cards.filter(isRecord),affected=new Set(cards.filter(card=>isRecord(card.objectBindings)&&typeof card.objectBindings.outputGroupId==='string').map(card=>card.id));
    if(!affected.size)continue;
    let more=true;while(more){more=false;for(const card of cards)if(!affected.has(card.id)&&Array.isArray(card.upstreamIds)&&card.upstreamIds.some(id=>affected.has(id))){affected.add(card.id);more=true;}}
    const reason='群组输出规则已更新，请重跑受影响任务后分别写入现有节点';
    next[key]={...value,paused:true,tasks:Object.fromEntries(Object.entries(value.tasks).map(([id,task])=>[id,affected.has(id)&&isRecord(task)?{...task,status:'failed',error:reason,stale:task.stale??{version:1,reason,sourceIds:[],at:0},...isRecord(task.delivery)?{delivery:{...task.delivery,held:true}}:{}}:task]))};
  }
  return {...data,aiCollaboration:next};
}

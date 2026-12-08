import {isRecord,type PluginDocumentData} from '../../core/contracts.ts';

/** AI data 13 -> 14: permission to loop is independent of an attached feedback line. */
export function migrateManualLoopConnections(data:PluginDocumentData):PluginDocumentData{
  const prior=data.aiCollaboration;if(!prior)return data;
  const graph=(value:unknown)=>!isRecord(value)||value.version!==1||!Array.isArray(value.cards)?value:{...value,cards:value.cards.map(card=>!isRecord(card)||Object.hasOwn(card,'loopEnabled')?card:{...card,loopEnabled:card.loop!==undefined})};
  return {...data,aiCollaboration:Object.fromEntries(Object.entries(prior).map(([key,value])=>[key,key==='graph'?graph(value):key.startsWith('run:')&&isRecord(value)&&value.version===1?{...value,graph:graph(value.graph)}:value]))};
}

/** Existing books have no loops. Preserve opaque extensions and never replay active work. */
export function migrateCollaborationLoops(data:PluginDocumentData):PluginDocumentData{
  const prior=data.aiCollaboration??{};
  return {...data,aiCollaboration:{...prior,loopRules:prior.loopRules??{version:1}}};
}

/** AI data 11 -> 12. Old prose remains archival; selected skills now own the decision. */
export function migrateSkillDrivenLoops(data:PluginDocumentData):PluginDocumentData{
  const prior=data.aiCollaboration??{};
  const migrateGraph=(value:unknown)=>{
    if(!isRecord(value)||value.version!==1||!Array.isArray(value.cards))return value;
    return {...value,cards:value.cards.map(card=>{
      if(!isRecord(card)||!isRecord(card.loop)||card.loop.version!==1||typeof card.loop.criteria!=='string')return card;
      const {criteria,...fields}=card.loop;
      return {...card,loop:{...fields,version:2,criteriaSource:'skills',previousDefinition:{version:1,criteria,...Object.hasOwn(fields,'previousDefinition')?{previousDefinition:fields.previousDefinition}:{}}}};
    })};
  };
  const next={...prior};
  if(prior.graph!==undefined)next.graph=migrateGraph(prior.graph);
  for(const [key,value]of Object.entries(prior)){
    if(!key.startsWith('run:')||!isRecord(value)||value.version!==1||!isRecord(value.graph)||value.graph.version!==1||!Array.isArray(value.graph.cards))continue;
    const cards=value.graph.cards.filter(isRecord),affected=new Set<unknown>();
    for(const controller of cards.filter(card=>isRecord(card.loop)&&card.loop.version===1)){
      const entry=(controller.loop as Record<string,unknown>).entryId,forward=new Set([entry]),backward=new Set([controller.id]);let more=true;
      while(more){more=false;for(const card of cards){const parents=Array.isArray(card.upstreamIds)?card.upstreamIds:[];if(!forward.has(card.id)&&parents.some(id=>forward.has(id))){forward.add(card.id);more=true;}if(backward.has(card.id))for(const parent of parents)if(!backward.has(parent)){backward.add(parent);more=true;}}}
      for(const id of forward)if(backward.has(id))affected.add(id);
    }
    let changed=true;while(changed){changed=false;for(const card of value.graph.cards.filter(isRecord))if(!affected.has(card.id)&&Array.isArray(card.upstreamIds)&&card.upstreamIds.some(id=>affected.has(id))){affected.add(card.id);changed=true;}}
    const reason='循环判断规则已改为使用助手技能，请先确认验收助手的技能，再重跑受影响任务';
    const hold=value.state==='running'&&affected.size>0&&isRecord(value.tasks);
    next[key]={...value,graph:migrateGraph(value.graph),...hold?{paused:true,tasks:Object.fromEntries(Object.entries(value.tasks as Record<string,unknown>).map(([id,task])=>[id,affected.has(id)&&isRecord(task)?{...task,status:'failed',error:reason,stale:task.stale??{version:1,reason,sourceIds:[],at:0},...isRecord(task.delivery)?{delivery:{...task.delivery,held:true}}:{}}:task]))}:{}};
  }
  const rules=prior.loopRules;
  next.loopRules=rules===undefined||isRecord(rules)&&rules.version===1?{...isRecord(rules)?rules:{},version:2}:rules;
  return {...data,aiCollaboration:next};
}

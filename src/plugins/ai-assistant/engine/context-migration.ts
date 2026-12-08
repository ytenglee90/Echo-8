import {isRecord,type PluginDocumentData} from '../../../core/contracts.ts';
/** New context semantics require explicit continuation; originals and unknown extensions survive. */
export function migrateAssistantContext(data:PluginDocumentData):PluginDocumentData{
  return {...data,aiCollaboration:Object.fromEntries(Object.entries(data.aiCollaboration??{}).map(([key,value])=>[key,key.startsWith('run:')&&isRecord(value)&&value.version===1&&value.state==='running'?{...value,paused:true}:value]))};
}

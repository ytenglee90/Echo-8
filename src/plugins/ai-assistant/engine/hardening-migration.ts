import {isRecord,type PluginDocumentData} from '../../../core/contracts.ts';
import {isAssistantEnginePlan} from '../../../protocols/assistant-card-engine.ts';

/** Preserve old projections verbatim when their resource contract cannot run on the new host. */
export function migrateEngineHardening(data:PluginDocumentData):PluginDocumentData{
  const records={...data.aiCollaboration};
  for(const [key,value]of Object.entries(records))if(key.startsWith('run:')&&isRecord(value)&&value.version===1){
    const next={...value};
    if(value.state==='running')next.paused=true;
    if(isRecord(value.engine)&&value.engine.version===1&&!isAssistantEnginePlan(value.engine)){next.legacyEngine=value.engine;delete next.engine;}
    records[key]=next;
  }
  return {...data,aiCollaboration:records};
}

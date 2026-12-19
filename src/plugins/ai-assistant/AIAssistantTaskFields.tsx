'use client';
import type { ViewClient } from '../../core/contracts.ts';
import type { AIAssistantTaskSettings } from '../../protocols/ai-agent.ts';
import type { CollaborationGraph } from '../../protocols/ai-collaboration.ts';
import { AICollaborationLoopFields } from './AICollaborationLoopFields.tsx';

/** Task instructions belong to chat; actual bindings belong to ordinary canvas connections. */
export function AIAssistantTaskFields({client,task,onChange,graph,cardId}:{client:ViewClient;task:AIAssistantTaskSettings;onChange:(task:AIAssistantTaskSettings)=>void;graph?:CollaborationGraph;cardId?:string}) {
  return <section className="ai-assistant-task-fields">
    {graph&&cardId&&<AICollaborationLoopFields client={client} task={task} graph={graph} cardId={cardId} onChange={onChange}/>}
  </section>;
}

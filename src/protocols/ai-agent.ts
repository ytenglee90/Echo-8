import { isRecord } from '../core/contracts.ts';
import type { AISkillDescriptor } from './ai-skills.ts';
import type { CollaborationCard, CollaborationState } from './ai-collaboration.ts';
import type {AssistantConnectionContractV1} from './assistant-connection-contract.ts';

export const AI_AGENT_MODES = ['auto', 'fast', 'standard', 'deep'] as const;
export type AIAgentMode = typeof AI_AGENT_MODES[number];
export interface AIAgentOptions { version: 1; mode: AIAgentMode; skillIds: string[] }
export interface AIAgentOptionsView extends AIAgentOptions { assistantId: string; skills: AISkillDescriptor[]; name?:string; sessionId?:string; sessionRevision?:number; collaboration?:CollaborationState; section?:'skills'|'process'|'memory' }
export interface AIToolsAccess { version: 1; enabled: boolean; revision: number }
export interface AIAutomationUpdate {sessionId:string;enabled:boolean;expectedAccessRevision:number;expectedGraphRevision:number}
export interface AIAutomationResult {version:1;access:AIToolsAccess;graphRevision:number}
export type AIAssistantTaskSettings = Omit<CollaborationCard,'id'|'sessionId'|'name'|'x'|'y'|'agentOptions'|'providerId'|'memorySourceIds'|'color'>;
export interface AIAssistantSettingsUpdate {version:2;assistantId:string;name:string;mode:AIAgentMode;skillIds:string[];expectedSessionRevision:number;expectedGraphRevision:number;concurrency:number;task?:AIAssistantTaskSettings;downstreamIds:string[]}
export interface AIAssistantCanvasObject {id:string;kind:'text'|'text-box'|'assistant'|'group';title:string}
export interface AIAssistantObjectPage {objects:AIAssistantCanvasObject[];selected:AIAssistantCanvasObject[];total:number;nextOffset?:number}
export interface AIAssistantConnectionItem extends AIAssistantCanvasObject {relation:'flow'|'insert'}
export interface AIAssistantConnectionPage {items:AIAssistantConnectionItem[];total:number}
export interface AIAssistantConnections {version:1;inputs:AIAssistantConnectionPage;outputs:AIAssistantConnectionPage;primaryTotal?:number;referenceTotal?:number;displayTotal?:number;downstreamTotal?:number;legacyMixedRouting?:boolean;contract?:AssistantConnectionContractV1;returnTo?:{version:1;id:string;title:string;maxRounds:number;criteriaSource:'skills';roundSource?:{version:1;nodeId:string}}}
export function isAIAgentMode(value: unknown): value is AIAgentMode { return AI_AGENT_MODES.includes(value as AIAgentMode); }
export function isAIAgentOptions(value: unknown): value is AIAgentOptions {
  return isRecord(value) && value.version === 1 && isAIAgentMode(value.mode) && Array.isArray(value.skillIds) && value.skillIds.length <= 3 &&
    new Set(value.skillIds).size === value.skillIds.length && value.skillIds.every(id => typeof id === 'string' && /^[a-zA-Z0-9._/-]{1,100}$/u.test(id));
}
declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.agent.toolsAccess.update@1': CommandContract<{sessionId:string;enabled:boolean;expectedRevision:number},AIToolsAccess>;
    'ai.agent.toolsAccess.update@2': CommandContract<AIAutomationUpdate,AIAutomationResult>;
    'ai.agent.toolsAccess.applyHandoff@1': CommandContract<{token:string}>;
    'ai.agent.toolsAccess.ensureScope@1': CommandContract<undefined,string>;
    'ai.agent.toolsAccess.restore@1': CommandContract<{id:string}>;
    'ai.agent.toolsAccess.persist@1': CommandContract<undefined,{saved:boolean}>;
    'ai.assistant.rename@1': CommandContract<{assistantId:string;name:string}>;
    'ai.agent.options.open@1': CommandContract<{ assistantId: string; section?:'skills'|'process'|'memory' }>;
    'ai.agent.options.close@1': CommandContract;
    'ai.agent.options.update@1': CommandContract<AIAgentOptions & { assistantId: string }>;
    'ai.agent.options.update@2': CommandContract<AIAssistantSettingsUpdate>;
    'ai.agent.options.applyWorkspace@1': CommandContract<{assistantId:string;sessionId:string;expectedSessionRevision:number;mode:AIAgentMode;skillIds:string[]}>;
  }
}
declare module './messages.ts' {
  interface ApplicationQueryMap {
    'ai.agent.toolsAccess@1': MessageContract<{sessionId:string},AIToolsAccess>;
    'ai.agent.options@1': MessageContract<undefined, AIAgentOptionsView | undefined>;
    'ai.agent.objects@1': MessageContract<{query:string;offset?:number;ids:string[]},AIAssistantObjectPage>;
    'ai.agent.connections@1': MessageContract<{assistantId:string;inputOffset?:number;outputOffset?:number},AIAssistantConnections>;
  }
}

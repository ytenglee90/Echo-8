import type { FloatingPanelRect } from './floating.ts';
import type { AIContextMode } from './ai.ts';
import type { AIAgentOptions } from './ai-agent.ts';

export type AIAssistantView = 'chat' | 'memory' | 'prompt' | 'provider';
export interface AIAssistantInstanceState {
  automationEnabled?: boolean;
  skillNames?: string[];
  agentOptions?: AIAgentOptions;
  id: string;
  sessionId: string;
  rect: FloatingPanelRect;
  composerHeight: number;
  view: AIAssistantView;
  minimized?: boolean;
  draft?: string;
  providerProfileId?: string;
  webSearchEnabled?: boolean;
  promptTemplateId?: string;
  memorySourceIds?: string[];
  contextMode?: AIContextMode;
  autoMemoryCandidates?: boolean;
  createdAt: number;
}

export interface AssistantCreated { assistantId: string; sessionId: string }
export interface AssistantCanvasAttachment extends AssistantCreated { cardId: string }

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.assistant.openNew': CommandContract<undefined, AssistantCreated>;
    /** Owner-internal first phase; callers use the complete openNew command. */
    'ai.assistant.initialize@1': CommandContract<undefined, AIAssistantInstanceState>;
    'ai.collaboration.addCurrent@1': CommandContract<undefined, AssistantCanvasAttachment>;
  }
}

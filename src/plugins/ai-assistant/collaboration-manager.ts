import type { AIAgentOptions } from '../../protocols/ai-agent.ts';
import type { AIPreparedContext } from '../../protocols/ai.ts';
import { canvasRequestDisposition } from '../../services/ai-task-route.ts';
import { isStandaloneConversation } from './context-intent.ts';
import { NATURAL_QUOTED_NAME } from '../../services/natural-canvas-rules.ts';
import { classifyAITurn, type AITurnRoute } from './turn-route.ts';

export const isCollaborationManager = (options?: AIAgentOptions, automationEnabled?:boolean) => automationEnabled ?? options?.skillIds.includes('collaboration-manager') === true;
/** Explicit native actions belong to the user's command path, even with workflow tools enabled. */
export function collaborationConversation(options:AIAgentOptions|undefined,enabled:boolean,prompt:string,providerId?:string):boolean{
 const route=classifyAITurn(prompt);return providerId!=='local-commands'&&!route.local&&!route.native&&isCollaborationManager(options,enabled);
}

/** Manager chat is an orchestration conversation, not a request to write a bound prose node. */
export function collaborationManagerRoute(prompt: string): AITurnRoute {
  const original = classifyAITurn(prompt);
  return { ...classifyAITurn('讨论与协调协作任务', 'general', 'general'), disposition: original.disposition,
    history: original.history, excludesHistory: original.excludesHistory, readCanvas: false };
}

export function assertManagerStartScope(prepared: AIPreparedContext): void {
  assertManagerWriteScope(prepared);
  const text = prepared.prompt.replace(new RegExp(NATURAL_QUOTED_NAME,'gu'),'□');
  if (/(?:先|暂时|暂)?(?:不(?:要|用)?|别|禁止)(?:自动)?(?:启动|开始|运行|执行)/u.test(text)) throw new Error('用户本轮要求先配置、不运行，不能启动协作');
}

export function assertManagerWriteScope(prepared: AIPreparedContext): void {
  if (canvasRequestDisposition(prepared.prompt) !== 'normal' || isStandaloneConversation(prepared.prompt)) {
    throw new Error('本轮为讨论或只读，不能建立或修改协作；可读取配置和进度');
  }
}

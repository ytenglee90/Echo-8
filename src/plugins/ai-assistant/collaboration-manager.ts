import type { AIAgentOptions } from '../../protocols/ai-agent.ts';
import type { AIPreparedContext } from '../../protocols/ai.ts';
import { canvasRequestDisposition } from '../../services/ai-task-route.ts';
import { isStandaloneConversation } from './context-intent.ts';
import { NATURAL_QUOTED_NAME } from '../../services/natural-canvas-rules.ts';
import { classifyAITurn, type AITurnRoute } from './turn-route.ts';

export const isCollaborationManager = (options?: AIAgentOptions, automationEnabled?:boolean) => automationEnabled ?? options?.skillIds.includes('collaboration-manager') === true;
export function isWorkflowManagementRequest(prompt:string):boolean {
  return /(?:搭建|建立|创建|配置|设计|修改|调整|启动|运行|暂停|停止|继续|取消|检查|查看|重试|自动).{0,24}(?:流程|自动化|协作|助手卡)|(?:流程|自动化|协作).{0,24}(?:搭建|建立|创建|配置|启动|运行|暂停|停止|继续|取消|进度|状态)/u.test(prompt);
}
export function isShortWorkflowControl(prompt:string):boolean {
  return /^(?:请|立即|现在|直接)?(?:启动|开始|运行|执行|继续|恢复|暂停|停止|取消|重试)(?:一下|吧)?[。！!\s]*$/u.test(prompt.trim());
}
/** Coordinator messages must reach their skill before worker execution validation. */
export function isWorkflowCoordinatorConversation(options:AIAgentOptions|undefined,prompt:string):boolean {
  const route=classifyAITurn(prompt);
  return isCollaborationManager(options)&&!route.local&&!route.native;
}

/** A request for an operation is completed by owner receipts, never by generated assurances. */
export function workflowReceiptRequirements(prompt:string):string[] {
  if(canvasRequestDisposition(prompt)!=='normal'||isStandaloneConversation(prompt)||/^(?:先)?只(?:讨论|说明|解释|回答)/u.test(prompt.trim()))return [];
  const text=prompt.replace(new RegExp(NATURAL_QUOTED_NAME,'gu'),'□');
  if(!isWorkflowManagementRequest(text)&&!isShortWorkflowControl(text))return [];
  const required:string[]=[];
  if(/搭建|建立|创建|配置|设计|修改|调整/u.test(text))required.push('plan');
  if(!/(?:不(?:要|用)?|别|禁止)(?:自动)?(?:启动|开始|运行|执行)/u.test(text)){
    if(/启动|开始|运行|执行/u.test(text))required.push('control:start');
    else if(/继续|恢复/u.test(text))required.push('control:resume');
    else if(/暂停/u.test(text))required.push('control:pause');
    else if(/取消|停止/u.test(text))required.push('control:cancel');
    else if(/重试/u.test(text))required.push('control:retry');
  }
  if(!required.length&&/检查|查看|进度|状态/u.test(text))required.push('read');
  return required;
}
/** Explicit native actions belong to the user's command path, even with workflow tools enabled. */
export function collaborationConversation(options:AIAgentOptions|undefined,enabled:boolean,prompt:string,providerId?:string):boolean{
 const route=classifyAITurn(prompt);return providerId!=='local-commands'&&!route.local&&!route.native&&(enabled||isCollaborationManager(options));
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

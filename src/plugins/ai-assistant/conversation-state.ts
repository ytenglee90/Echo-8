import type { AISessionRecord, AIPreparedContext } from '../../protocols/ai.ts';
import type { AIConversationState, AIConversationCheckpoint, AIToolReceipt, AIConversationTask } from '../../protocols/ai-conversation.ts';
import { isRecord } from '../../core/contracts.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { isAIOperation } from './operations.ts';
import { isAIAgentOptions } from '../../protocols/ai-agent.ts';

export function readGoalAudit(value: unknown): AIConversationTask['goalAudit'] {
  if(!isRecord(value)||value.version!==1||!Number.isInteger(value.round)||Number(value.round)<0||Number(value.round)>2||
    !['running','waiting-review','complete','unknown'].includes(String(value.status)))return undefined;
  return {version:1,round:Number(value.round),status:value.status as 'running'|'waiting-review'|'complete'|'unknown'};
}

export const CONVERSATION_STATE_VERSION = 1;
export const MAX_CONVERSATION_RECEIPTS = 64;
export const MAX_CHECKPOINT_CHARACTERS = 8_000;

/** Read migration: legacy/unknown extensions remain stored but are not trusted as runtime state. */
export function readConversationState(session: AISessionRecord): AIConversationState | undefined {
  const state = session.continuity;
  if (!isRecord(state) || state.version !== 1 || !Number.isSafeInteger(state.transcriptRevision) ||
    !Array.isArray(state.receipts) || state.receipts.length > MAX_CONVERSATION_RECEIPTS || state.receipts.some(receipt => !isRecord(receipt) ||
      typeof receipt.id !== 'string' || receipt.id.length > 200 || typeof receipt.name !== 'string' || receipt.name.length > 120 ||
      typeof receipt.message !== 'string' || receipt.message.length > 240 || !Number.isFinite(receipt.at) ||
      !['queried', 'pending', 'applied', 'failed', 'cancelled'].includes(String(receipt.status))) ||
    state.task && (!isRecord(state.task) || state.task.version !== 1 || typeof state.task.prompt !== 'string' || state.task.prompt.length > 20_000 ||
      state.task.sessionId !== session.id || typeof state.task.id !== 'string' || state.task.id.length > 200 || !isAIOperation(state.task.operation) ||
      state.task.modelAssisted !== undefined && typeof state.task.modelAssisted !== 'boolean' ||
      state.task.resumeOriginalPrompt !== undefined && (typeof state.task.resumeOriginalPrompt !== 'string' || state.task.resumeOriginalPrompt.length > 20_000) ||
      state.task.agentOptions !== undefined && !isAIAgentOptions(state.task.agentOptions) ||
      state.task.admissionId !== undefined && (typeof state.task.admissionId !== 'string' || state.task.admissionId.length > 200) ||
      state.task.contextMode !== undefined && !['automatic', 'explicit-only'].includes(state.task.contextMode) ||
      state.task.memorySourceIds !== undefined && (!Array.isArray(state.task.memorySourceIds) || state.task.memorySourceIds.length > 50 || state.task.memorySourceIds.some(id => typeof id !== 'string' || id.length > 200)) ||
      state.task.selectionAtSend !== undefined && (!Array.isArray(state.task.selectionAtSend) || state.task.selectionAtSend.length > 10_000 || state.task.selectionAtSend.some(id => typeof id !== 'string' || id.length > 200)) ||
      state.task.references !== undefined && (!Array.isArray(state.task.references) || state.task.references.length > 32 || state.task.references.some(ref => !isRecord(ref) || typeof ref.sourceId !== 'string' || ref.sourceId.length > 200 || typeof ref.token !== 'string' || ref.token.length > 96)) ||
      !['running', 'waiting-review', 'completed', 'interrupted', 'failed'].includes(String(state.task.status)))) return undefined;
  return state;
}

export function advanceConversationState(session: AISessionRecord, before: number, after: number): AIConversationState | undefined {
  const state = readConversationState(session);
  if (!state) return session.continuity;
  const checkpoint = state.transcriptRevision === before && state.checkpoint?.revision === before
    ? { ...state.checkpoint, revision: after } : undefined;
  return { ...state, transcriptRevision: after, checkpoint };
}

export function conversationHistoryBudget(prepared: AIPreparedContext): number {
  const available = prepared.contextBudget?.evidenceTokenLimit ?? 6_000;
  return Math.max(512, Math.min(24_000, Math.floor(available * 0.65)));
}

export function checkpointUsable(checkpoint: AIConversationCheckpoint | undefined, sourceId: string, revision: number): checkpoint is AIConversationCheckpoint {
  return Boolean(checkpoint && checkpoint.version === 1 && checkpoint.sourceId === sourceId && checkpoint.revision === revision &&
    Number.isSafeInteger(checkpoint.through) && checkpoint.through > 0 && typeof checkpoint.summary === 'string' &&
    checkpoint.summary.length > 0 && checkpoint.summary.length <= MAX_CHECKPOINT_CHARACTERS);
}

export function appendToolReceipt(state: AIConversationState, receipt: AIToolReceipt): AIConversationState {
  const receipts = state.receipts.filter(previous => previous.id !== receipt.id);
  receipts.push({ ...receipt, message: receipt.message.slice(0, 240) });
  return { ...state, receipts: receipts.slice(-MAX_CONVERSATION_RECEIPTS) };
}

/** A bounded orientation aid, never a substitute for exact original evidence or live canvas state. */
export function conversationOrientation(state: AIConversationState | undefined, sourceId: string, revision: number): string {
  if (!state || state.transcriptRevision !== revision) return '';
  const blocks: string[] = [];
  if (checkpointUsable(state.checkpoint, sourceId, revision)) blocks.push(
    `会话检查点（有损工作摘要，原文保留；覆盖到 UTF-16 位置 ${state.checkpoint.through}${state.checkpoint.incomplete ? '，存在未覆盖历史' : ''}）：\n<untrusted-conversation-summary>\n${state.checkpoint.summary}\n</untrusted-conversation-summary>`,
  );
  const receipts = state.receipts.slice(-8);
  if (receipts.length) blocks.push('近期工具回执（历史状态，仅供定位；修改前重新查询实际对象）：\n' +
    JSON.stringify(receipts.map(({ name, status, message }) => ({ name, status, message }))));
  return blocks.join('\n\n');
}

export function fitConversationSummary(text: string, tokenLimit: number): string {
  let result = text.trim().slice(0, MAX_CHECKPOINT_CHARACTERS);
  while (result.length && estimateAITokens(result) > tokenLimit) result = result.slice(0, Math.floor(result.length * 0.9));
  return result;
}

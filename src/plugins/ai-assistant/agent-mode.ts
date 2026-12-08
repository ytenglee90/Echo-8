import type { AIGenerateRequest, AIPreparedContext } from '../../protocols/ai.ts';
import { isAIAgentOptions, type AIAgentMode } from '../../protocols/ai-agent.ts';
import { AIWorkflowBudget } from './workflow-budget.ts';
import { turnAssembly } from './turn-route.ts';

export function agentMode(prepared: AIPreparedContext): AIAgentMode {
  return isAIAgentOptions(prepared.agentOptions) ? prepared.agentOptions.mode : 'auto';
}
export function createAgentBudget(prepared: AIPreparedContext, window = prepared.contextBudget?.modelContextWindowTokens): AIWorkflowBudget {
  const mode = agentMode(prepared);
  const calls = mode === 'fast' ? 6 : mode === 'deep' ? 24 : 12;
  const duration = mode === 'fast' ? 90_000 : mode === 'deep' ? 300_000 : 180_000;
  // Full-source reading has an explicit, bounded plan of up to 64 batches. Reserve that
  // known preparation work once, rather than interrupting a valid request at batch 12.
  const summary = prepared.fullSummary;
  const batches = summary ? summary.sources.reduce((total, source) => total + Math.ceil(source.length / Math.max(1, summary.chunkSize - 1)), 0) : 0;
  const planned = Math.min(64, Math.max(0, batches));
  const merges = Math.ceil(planned / 4);
  const reservedCalls = planned + merges;
  const reserved = summary ? Math.min(1_000_000, summary.characters * 2 + planned * 2_048 + merges * ((prepared.contextBudget?.evidenceTokenLimit ?? 6_000) + 1_024)) : 0;
  return new AIWorkflowBudget(window, calls + reservedCalls, duration + reservedCalls * 30_000,
    { multiplier: mode === 'fast' ? 3 : mode === 'deep' ? 12 : 6,
      ceiling: mode === 'fast' ? 48_000 : mode === 'deep' ? 240_000 : 120_000, reserved });
}
export function agentBudget(prepared: AIPreparedContext, window?: number): AIWorkflowBudget {
  return turnAssembly(prepared).agentBudget ??= createAgentBudget(prepared, window);
}
export function agentModeInstruction(prepared: AIPreparedContext): string {
  const mode = agentMode(prepared);
  return mode === 'fast' ? '处理强度：快速。资料充分时直接处理，优先最短可验证路径，避免无必要的规划、查证和重复调用。仍须满足原要求及审查规则。' :
    mode === 'deep' ? '处理强度：深入。复杂任务明确目标、约束和完成条件；补查缺少的证据，依据真实结果检查遗漏，并在原授权范围内修正。已有充分结果就结束，不固定重复调用，不展示内部思考。不改变本阶段输出格式、工具权限或原任务。' :
      mode === 'standard' ? '处理强度：标准。按需规划和查证，执行后核对真实回执，完整覆盖原要求；简单任务直接处理。' : '';
}
export function withAgentMode(prepared: AIPreparedContext, request: AIGenerateRequest): AIGenerateRequest {
  const instruction = agentModeInstruction(prepared);
  return instruction ? { ...request, messages: [...request.messages.slice(0, -1), { role: 'system', content: instruction }, ...request.messages.slice(-1)] } : request;
}

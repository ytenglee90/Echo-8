import { createId, type PluginContext } from '../../core/contracts.ts';
import type { AIChatToolCall, AIGenerateRequest, AIGenerateResult, AIPreparedContext, AIToolDefinition, AIProviderCatalog } from '../../protocols/ai.ts';
import { runAIAgent } from './agent-runtime.ts';
import type { AIWorkflowBudget } from './workflow-budget.ts';
import type { AgentReceipt } from './agent-utility-tools.ts';
import { executeLoadSkill, executeReadSkillResource, prepareAgentSkills } from './agent-skills.ts';
import { turnAssembly } from './turn-route.ts';
import { agentHandoff } from './agent-run-state.ts';
import { agentToolFailure } from './agent-failures.ts';
import {executeSkillScript} from './skill-scripts.ts';

export function workflowTool(name: string, description: string, parameters: Record<string, unknown>): AIToolDefinition {
  return { type: 'function', function: { name, description, parameters } };
}

export function jsonWorkflowValue(response: AIGenerateResult): unknown {
  return JSON.parse(response.text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu, '$1'));
}

export async function nativeWorkflowTools(context: PluginContext, prepared: AIPreparedContext, signal: AbortSignal): Promise<boolean> {
  try {
    const catalog = await context.capabilities.request<AIProviderCatalog>('ai.provider.catalog@1', undefined, signal);
    const provider = catalog.options.find(item => item.id === (prepared.providerProfileId ?? catalog.activeId));
    return Boolean(provider?.toolCallingSupported || provider?.canvasToolCallingSupported);
  } catch { signal.throwIfAborted(); return false; }
}

/** A scoped tool stage uses the main Agent driver, not a second model/repair loop.
 * Legacy text/JSON replies are normalized at the transport edge into the same validated tool.
 * Completion means the handler accepted the value; only the owner can report a durable write.
 */
export async function runWorkflowTool<T>(context: PluginContext, prepared: AIPreparedContext, initial: AIGenerateRequest,
  generate: (request: AIGenerateRequest) => Promise<AIGenerateResult>, signal: AbortSignal, options: {
    tool: AIToolDefinition;
    native?: boolean;
    first?: AIGenerateResult;
    budget?: AIWorkflowBudget;
    managedGeneration?: boolean;
    reportStatus?: boolean;
    allowIncompleteText?: boolean;
    skills?: boolean;
    corrections?: number;
    legacy(response: AIGenerateResult): unknown;
    execute(value: unknown, response: AIGenerateResult, request: AIGenerateRequest): Promise<T> | T;
    receipt?: AgentReceipt;
  }): Promise<{ value: T; response: AIGenerateResult; request: AIGenerateRequest }> {
  let request: AIGenerateRequest = { ...initial, tools: options.native ? [options.tool] : undefined };
  request.messages = request.messages.map((message, index) => index === 0 && message.role === 'system'
    ? { ...message, content: message.content + '\n本阶段通过 ' + options.tool.function.name + ' 工具提交结果；原生工具优先，也可使用 agent_tool 信封。原格式的文本或 JSON 仅作兼容输入，应用执行相同校验。' + agentHandoff(prepared) } : message);
  if (options.skills) request = await prepareAgentSkills(context, prepared, request, options.native === true, signal);
  const allowed = new Set([options.tool.function.name, ...(options.skills && turnAssembly(prepared).skills ? ['load_skill','read_skill_resource','run_skill_script'] : [])]);
  let corrections = 0;
  const scriptResults=new Set<string>();
  let legacyError: unknown;
  return runAIAgent(context, prepared, request, generate, signal, {
    first: options.first, budget: options.budget, managedGeneration: options.managedGeneration, reportStatus: options.reportStatus,
    taskTools: false,
    decide: async (response, calls) => {
      legacyError = undefined;
      if (response.finishReason === 'length' && (!options.allowIncompleteText || calls?.length)) throw new Error('模型结果未完整返回，本阶段工具尚未提交');
      if (calls?.length) {
        if (calls.length !== 1 || !allowed.has(calls[0]!.name)) throw new Error('本阶段工具调用未获授权或包含多个提交');
        return { calls };
      }
      let value: unknown;
      try { value = options.legacy(response); } catch (error) { legacyError = error; value = {}; }
      return { calls: [{ id: createId('workflow-call'), name: options.tool.function.name, arguments: JSON.stringify(value) }] };
    },
    execute: async (calls, response, active) => {
      const call: AIChatToolCall = calls[0]!;
      if (call.name === 'run_skill_script') {
        const read=await executeSkillScript(context,prepared,call,signal,false);
        await options.receipt?.(call.name,'queried','技能脚本已计算；状态候选尚未保存');
        const progress=!scriptResults.has(read.content);scriptResults.add(read.content);
        return {messages:[read],progress};
      }
      if (call.name === 'load_skill' || call.name === 'read_skill_resource') {
        const read = await (call.name === 'load_skill' ? executeLoadSkill : executeReadSkillResource)(context, prepared, call, signal);
        await options.receipt?.(call.name, 'queried', '已按当前目录修订读取技能资料');
        return { messages: [read], progress: !JSON.parse(read.content).unchanged };
      }
      if (call.arguments.length > 128_000) throw new Error('本阶段工具参数超过预算');
      try {
        if (legacyError) throw legacyError;
        const value = await options.execute(JSON.parse(call.arguments), response, active);
        signal.throwIfAborted();
        await options.receipt?.(call.name, 'queried', '阶段工具已通过校验；写入状态以所有者实际回执为准');
        return { messages: [], progress: true, terminal: { value, response: { ...response, toolCalls: undefined }, request: active } };
      } catch (error) {
        signal.throwIfAborted();
        if (corrections++ >= (options.corrections ?? 0)) throw error;
        await options.receipt?.(call.name, 'failed', '阶段工具校验未通过，尚未执行后续操作');
        return { messages: [{ role: 'tool' as const, toolCallId: call.id, content: JSON.stringify(agentToolFailure(error,call.name)) }], progress: false };
      }
    },
  });
}

/** Deterministic user actions enter the same tool executor without paying for model routing. */
export async function runLocalAgentTool<T>(context: PluginContext, prepared: AIPreparedContext, name: string,
  signal: AbortSignal, execute: () => Promise<T>, receipt?: AgentReceipt): Promise<T> {
  const result = await runWorkflowTool(context, prepared, { temperature: 0, maxOutputTokens: 0,
    messages: [{ role: 'user', content: prepared.prompt }] }, async () => { throw new Error('确定性工具不应调用模型'); }, signal, {
    tool: workflowTool(name, '执行本轮已绑定的本地用户操作；保留所有者的权限与事务边界。', { type: 'object', additionalProperties: false }),
    first: { text: '', provider: 'local', model: '本地工具', toolCalls: [{ id: createId('local-call'), name, arguments: '{}' }] },
    managedGeneration: true, legacy: () => ({}), execute, receipt,
  });
  return result.value;
}

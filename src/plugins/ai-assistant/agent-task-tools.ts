import { isRecord } from '../../core/contracts.ts';
import type { AIChatToolCall, AIToolDefinition } from '../../protocols/ai.ts';

export interface AgentTaskPlanStep { description: string; status: 'pending' | 'in_progress' | 'completed' }
export const AGENT_TASK_TOOLS: AIToolDefinition[] = [
  { type: 'function', function: { name: 'update_task_plan', description: '复杂任务按需记录步骤和剩余工作；计划状态仅为模型自报，不证明画布已执行。简单任务无需调用。',
    parameters: { type: 'object', additionalProperties: false, required: ['steps'], properties: { steps: { type: 'array', minItems: 1, maxItems: 12,
      items: { type: 'object', additionalProperties: false, required: ['description','status'], properties: {
        description: { type: 'string', minLength: 1, maxLength: 200 }, status: { type: 'string', enum: ['pending','in_progress','completed'] },
      } } } } } } },
  { type: 'function', function: { name: 'read_tool_result', description: '按 receiptId 回读本轮已收到但从上下文压缩移走的工具原始结果。它是历史证据，修改前仍须核对当前修订。',
    parameters: { type: 'object', additionalProperties: false, required: ['receiptId'], properties: {
      receiptId: { type: 'string', maxLength: 50 }, start: { type: 'integer', minimum: 0 }, length: { type: 'integer', minimum: 1, maximum: 8192 },
    } } } },
];
export function taskToolArguments(call: AIChatToolCall): Record<string, unknown> {
  if (call.arguments.length > 4_000) throw new Error('任务工具参数过长');
  const value: unknown = JSON.parse(call.arguments);
  if (!isRecord(value)) throw new Error('任务工具参数须为对象');
  return value;
}
export function readTaskPlan(value: Record<string, unknown>): AgentTaskPlanStep[] {
  if (Object.keys(value).some(key => key !== 'steps') || !Array.isArray(value.steps) || !value.steps.length || value.steps.length > 12 ||
    value.steps.some(step => !isRecord(step) || Object.keys(step).some(key => !['description','status'].includes(key)) ||
      typeof step.description !== 'string' || !step.description.trim() || step.description.length > 200 || !['pending','in_progress','completed'].includes(String(step.status))) ||
    value.steps.filter(step => step.status === 'in_progress').length > 1) throw new Error('任务计划须有 1–12 项，且最多一项正在处理');
  return value.steps.map(step => ({ description: step.description.trim(), status: step.status }));
}

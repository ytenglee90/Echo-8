import { createId } from '../../core/contracts.ts';
import type { AIPreparedContext } from '../../protocols/ai.ts';
import { turnAssembly } from './turn-route.ts';
import type { AgentTaskPlanStep } from './agent-task-tools.ts';

export interface AIAgentRunState {
  id: string;
  sequence: number;
  omitted: number;
  plan?: AgentTaskPlanStep[];
  contextCompactions?: number;
  tools: Array<{ sequence: number; callId: string; name: string; status: 'running' | 'accepted' | 'failed' | 'cancelled' }>;
}
export function agentRunState(prepared: AIPreparedContext): AIAgentRunState {
  return turnAssembly(prepared).agentRun ??= { id: createId('agent-run'), sequence: 0, omitted: 0, tools: [] };
}
export function beginAgentTool(run: AIAgentRunState, callId: string, name: string) {
  const row: AIAgentRunState['tools'][number] = { sequence: ++run.sequence, callId, name, status: 'running' };
  run.tools.push(row);
  if (run.tools.length > 128) { run.tools.shift(); run.omitted++; }
  return row;
}
/** Safe task-local handoff metadata. Accepted tool input never implies that a canvas write was applied. */
export function agentHandoff(prepared: AIPreparedContext): string {
  const run = agentRunState(prepared);
  if (!run.tools.length) return '';
  return '\n本任务实际工具记录（accepted 仅表示工具处理器接受结果；文档完成以所有者回执为准）：' + JSON.stringify({
    version: 1, runId: run.id, omitted: run.omitted + Math.max(0, run.tools.length - 16),
    ...(run.plan ? { modelReportedPlan: run.plan, planIsNotOwnerVerification: true } : {}),
    tools: run.tools.slice(-16).map(({ sequence, name, status }) => ({ sequence, name, status })),
  });
}

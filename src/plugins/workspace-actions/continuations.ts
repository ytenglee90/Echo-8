import { isRecord, type PluginContext } from '../../core/contracts.ts';
import type { LocalAction } from './actions.ts';
import type { WorkspaceStepReceipt } from '../../protocols/workspace-actions.ts';
import { cancelWorkspaceQuery, settleWorkspaceQuery } from './query-tasks.ts';

export async function settleAction(context: PluginContext, action: LocalAction, result: unknown):
Promise<Omit<WorkspaceStepReceipt, 'id' | 'action'> | undefined> {
  if (action.continuation !== 'workspace-query') return action.settle?.(context, result);
  if (!isRecord(result) || typeof result.workspaceTaskId !== 'string') return { status: 'failed', message: '本地查询回执已失效' };
  const task = await settleWorkspaceQuery(context, result.workspaceTaskId);
  if (task?.state === 'running') return undefined;
  return { status: task?.state === 'completed' ? 'completed' : 'failed', result: task?.result,
    message: task?.message ?? (task ? undefined : '本地查询结果已过期') };
}

export async function cancelAction(context: PluginContext, action: LocalAction, result: unknown): Promise<string | undefined> {
  if (action.continuation === 'workspace-query' && isRecord(result) && typeof result.workspaceTaskId === 'string') {
    cancelWorkspaceQuery(context, result.workspaceTaskId);
    return '已取消本次本地查询';
  }
  return action.cancel?.(context, result);
}

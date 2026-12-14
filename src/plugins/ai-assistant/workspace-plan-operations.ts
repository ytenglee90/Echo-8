import type { PluginContext } from '../../core/contracts.ts';
import type { WorkspacePlan, WorkspacePlanReceipt, WorkspacePlanResume } from '../../protocols/workspace-actions.ts';

/** Stop only the admitted plan; completed effects remain owned by their original transactions. */
async function withCancellation(context: PluginContext, id: string, signal: AbortSignal,
  execute: () => Promise<WorkspacePlanReceipt>): Promise<WorkspacePlanReceipt> {
  signal.throwIfAborted();
  const cancel = () => {
    try { context.commands.defer('workspace.plan.cancel@1', { id }); } catch (error) {
      context.diagnostics.warn('取消本次工作区计划未完成，保留原回执', error);
    }
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const receipt = await execute();
    signal.throwIfAborted();
    return receipt;
  } finally { signal.removeEventListener('abort', cancel); }
}

export function runWorkspacePlan(context: PluginContext, plan: WorkspacePlan, signal: AbortSignal): Promise<WorkspacePlanReceipt> {
  return withCancellation(context, plan.id, signal, () => context.commands.dispatch('workspace.plan.run@1', plan));
}

export function resumeWorkspacePlan(context: PluginContext, input: WorkspacePlanResume, signal: AbortSignal): Promise<WorkspacePlanReceipt> {
  return withCancellation(context, input.id, signal, () => context.commands.dispatch('workspace.plan.resume@1', input));
}

import { isRecord, type PluginContext } from '../../core/contracts.ts';
import type { LocalFileTaskResult, FileOpenOperation } from '../../protocols/files.ts';
import type { SearchOperationReceipt } from '../../protocols/search.ts';
import type { EditorOpenOperation } from '../../protocols/editor.ts';
import type { WorkspaceStepReceipt } from '../../protocols/workspace-actions.ts';

type Completion = Omit<WorkspaceStepReceipt, 'id' | 'action'>;

export async function settleEditorOpen(context: PluginContext, result: unknown): Promise<Completion | undefined> {
  if (!isRecord(result) || typeof result.operationId !== 'string') return { status: 'failed', message: '编辑器确认回执已失效' };
  const operation = await context.queries.ask<EditorOpenOperation | undefined>('editor.openResult@1', { operationId: result.operationId });
  if (operation?.state === 'waiting') return undefined;
  if (operation?.state !== 'opened') return { status: 'failed', message: '本次编辑器打开已取消、被替换或失效', result: operation };
  if (result.immersive === true) {
    await context.commands.invoke('editor.enterImmersive', { id: operation.targetId });
    const state = await context.queries.ask<{ immersivePane?: string }>('editor.state');
    if (state.immersivePane !== operation.targetId) return { status: 'failed', message: '未能进入已确认窗格的沉浸模式' };
  }
  return { status: 'completed', result: { ...operation, ...(result.immersive === true ? { immersive: true } : {}) } };
}

export async function cancelEditorOpen(context: PluginContext, result: unknown): Promise<string | undefined> {
  if (!isRecord(result) || typeof result.operationId !== 'string') return undefined;
  const response = await context.commands.invoke('editor.cancelOpen@1', { operationId: result.operationId });
  return response.requested ? '已取消本次编辑器替换请求' : '本次编辑器请求已结束，未关闭其他窗格';
}

export async function settleFileOpen(context: PluginContext, result: unknown): Promise<Completion | undefined> {
  if (!isRecord(result) || typeof result.operationId !== 'string') return { status: 'failed', message: '书籍选择回执已失效' };
  const operation = await context.queries.ask<FileOpenOperation | undefined>('file.openResult@1', { operationId: result.operationId });
  if (operation && ['waiting', 'opening'].includes(operation.state)) return undefined;
  return { status: operation?.state === 'opened' ? 'completed' : 'failed', result: operation,
    message: operation?.message ?? (operation?.state === 'opened' ? undefined : '本次书籍选择已取消、被替换或失效') };
}

export async function cancelFileOpen(context: PluginContext, result: unknown): Promise<string | undefined> {
  if (!isRecord(result) || typeof result.operationId !== 'string') return undefined;
  const response = await context.commands.invoke('file.cancelOpen@1', { operationId: result.operationId });
  return response.requested ? '已取消本次书籍选择' : '本次书籍选择已结束，未取消其他打开请求';
}

export async function settleFileOperation(context: PluginContext, result: unknown): Promise<Completion | undefined> {
  if (!isRecord(result) || typeof result.taskId !== 'string') return undefined;
  const task = await context.capabilities.request<LocalFileTaskResult | undefined>('file.operationResult@1', { taskId: result.taskId });
  if (task?.state === 'running') return undefined;
  return { status: task?.state === 'ready' ? 'completed' : 'failed', result: task,
    message: task?.message ?? (task ? undefined : '文件任务结果已过期，请核对实际文件') };
}

export async function cancelFileOperation(context: PluginContext, result: unknown): Promise<string | undefined> {
  if (!isRecord(result) || typeof result.taskId !== 'string') return undefined;
  const requested = await context.commands.invoke('file.cancelOperation@1', { taskId: result.taskId });
  return requested.requested ? '已请求取消本地文件任务；已完成的写入不会撤回' : '文件任务已结束，请按实际文件结果核对';
}

export async function settleSearchOperation(context: PluginContext, result: unknown): Promise<Completion | undefined> {
  if (!isRecord(result) || typeof result.taskId !== 'string' || typeof result.requestId !== 'string') {
    return { status: 'failed', message: '查找任务缺少所属回执' };
  }
  const receipt = await context.queries.ask<SearchOperationReceipt | undefined>('search.operationResult@1', {
    taskId: result.taskId, requestId: result.requestId,
  });
  if (receipt?.state === 'running') return undefined;
  return { status: receipt?.state === 'ready' ? 'completed' : 'failed', result: receipt,
    message: receipt?.state === 'ready' ? undefined : '本次查找已取消、失效或失败，请重新查找' };
}

export async function cancelSearchOperation(context: PluginContext, result: unknown): Promise<string | undefined> {
  if (!isRecord(result) || typeof result.taskId !== 'string' || typeof result.requestId !== 'string') return undefined;
  const requested = await context.commands.invoke('search.cancelOperation@1', { taskId: result.taskId, requestId: result.requestId });
  return requested.requested ? '已取消本次查找' : '本次查找已经结束或被替换，未取消其他查找';
}

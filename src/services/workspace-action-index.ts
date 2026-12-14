import type { WorkspaceActionDescriptor } from '../protocols/workspace-actions.ts';

export function workspaceActionNames(action: Pick<WorkspaceActionDescriptor, 'id' | 'aliases'>): string[] {
  return [action.id, ...(action.aliases ?? [])];
}

/** Canonical rows and compatible execution names share the same descriptor. */
export function indexWorkspaceActions<T extends Pick<WorkspaceActionDescriptor, 'id' | 'aliases'>>(actions: readonly T[]): Map<string, T> {
  const byId = new Map<string, T>();
  for (const action of actions) for (const id of workspaceActionNames(action)) {
    if (byId.has(id)) throw new Error('动作名称重复：' + id);
    byId.set(id, action);
  }
  return byId;
}

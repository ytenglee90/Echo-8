import type { WorkspaceActionDescriptor } from '../protocols/workspace-actions.ts';

/** One discoverable name maps to one current action implementation. */
export function indexWorkspaceActions<T extends Pick<WorkspaceActionDescriptor, 'id'>>(actions: readonly T[]): Map<string, T> {
  const byId = new Map<string, T>();
  for (const action of actions) {
    const id = action.id;
    if (byId.has(id)) throw new Error('动作名称重复：' + id);
    byId.set(id, action);
  }
  return byId;
}

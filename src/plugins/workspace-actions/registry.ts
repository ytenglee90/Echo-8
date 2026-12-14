import type { RegisteredAction } from '../../core/contracts.ts';
import { indexWorkspaceActions } from '../../services/workspace-action-index.ts';
import type { LocalAction } from './actions.ts';

/** Only identical, payload-free owner commands can collapse automatically. */
export function mergeRegisteredActions(local: readonly LocalAction[], registered: readonly LocalAction[]): LocalAction[] {
  const merged = local.map(action => ({ ...action, descriptor: { ...action.descriptor } }));
  for (const action of registered) {
    const command = action.commands.length === 1 ? action.commands[0] : undefined;
    const canonical = action.descriptor.inputSchema?.type === 'null' && action.descriptor.resultMode === 'returned'
      ? merged.find(candidate => candidate.descriptor.owner === action.descriptor.owner &&
        candidate.descriptor.effect === action.descriptor.effect && candidate.directCommand?.type === command &&
        candidate.directCommand?.input === 'none') : undefined;
    if (canonical) canonical.descriptor.aliases = [...(canonical.descriptor.aliases ?? []), action.descriptor.id];
    else merged.push(action);
  }
  indexWorkspaceActions(merged.map(action => action.descriptor));
  return merged;
}

export function indexLocalActions(actions: readonly LocalAction[]): Map<string, LocalAction> {
  const descriptors = indexWorkspaceActions(actions.map(action => action.descriptor));
  const implementations = new Map(actions.map(action => [action.descriptor.id, action]));
  return new Map([...descriptors].map(([id, descriptor]) => [id, implementations.get(descriptor.id)!]));
}

export function registeredCommand(action: RegisteredAction): string {
  return action.localTool?.version === 2 ? action.localTool.command : action.command;
}

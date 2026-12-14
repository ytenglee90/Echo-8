import type { ActionContribution, PluginContext, ShortcutContribution } from '../core/contracts.ts';
import type { KnownCommandType } from '../protocols/commands.ts';

interface Operation extends Omit<ShortcutContribution, 'command'> {
  command: KnownCommandType;
  action?: Omit<ActionContribution, 'command' | 'label' | 'category'>;
  category: string;
}

/** Owner-local declarations shared by manifests, the palette and the keyboard registry. */
export function defineOperations(operations: readonly Operation[]) {
  return {
    actions: operations.flatMap(operation => operation.action ? [operation.action.id] : []),
    shortcuts: operations.map(operation => operation.id),
    register(context: PluginContext): void {
      for (const { action, ...shortcut } of operations) {
        context.ui.shortcut(shortcut);
        if (action) context.ui.action({
          ...action, command: shortcut.command, label: shortcut.label, category: shortcut.category,
        });
      }
    },
  };
}

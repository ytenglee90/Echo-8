import { isRecord } from '../../../core/contracts.ts';
import type { WorkspacePlanStep } from '../../../protocols/workspace-actions.ts';
import { canvasTitleAliases } from '../../../services/canvas-titles.ts';

/** Preserve explicit local operands as well as action names during semantic decomposition. */
export function preservesKnownWorkspaceActions(known: WorkspacePlanStep[], proposed: WorkspacePlanStep[]): boolean {
  const used = new Set<number>();
  const contains = (actual: unknown, expected: unknown): boolean => {
    if (typeof actual === 'string' && typeof expected === 'string') return actual.normalize('NFKC') === expected.normalize('NFKC');
    if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((value, i) => contains(actual[i], value));
    if (isRecord(expected)) {
      if (!isRecord(actual)) return false;
      if (typeof expected.title === 'string' && typeof actual.title === 'string' && typeof actual.id === 'string' && Object.keys(expected).length === 1) {
        return canvasTitleAliases(actual.title).some(alias => canvasTitleAliases(expected.title as string).includes(alias));
      }
      return Object.entries(expected).every(([key, value]) => contains(actual[key], value));
    }
    return actual === expected;
  };
  return known.every(step => {
    const index = proposed.findIndex((candidate, i) => !used.has(i) && candidate.action === step.action &&
      contains(candidate.arguments ?? {}, step.arguments ?? {}) &&
      contains(Reflect.get(candidate, 'selection'), Reflect.get(step, 'selection')));
    if (index < 0) return false;
    used.add(index);
    return true;
  });
}

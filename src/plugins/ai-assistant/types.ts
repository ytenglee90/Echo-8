






import type { AIAssistantInstanceState,AIAssistantView } from '../../protocols/assistant-operations.ts';

export type { AIAssistantInstanceState,AIAssistantView };

export const AI_COMPOSER_HEIGHT_MIN = 76;
export const AI_COMPOSER_HEIGHT_DEFAULT = 76;
export const AI_COMPOSER_HEIGHT_MAX = 1_000;
export const AI_GENERATION_ACTION_TTL_MS = 24 * 60 * 60_000;













export function normalizeAIComposerHeight(value: unknown, panelHeight: number): number {
  const availableMaximum = Math.max(
    AI_COMPOSER_HEIGHT_MIN,
    Math.min(AI_COMPOSER_HEIGHT_MAX, Math.round(panelHeight) - 190),
  );
  const candidate = typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : AI_COMPOSER_HEIGHT_DEFAULT;
  return Math.max(AI_COMPOSER_HEIGHT_MIN, Math.min(availableMaximum, candidate));
}

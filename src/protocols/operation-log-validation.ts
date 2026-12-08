import {
  OPERATION_PHASES,
  type CommandOperationLogV1,
  type OperationDetail,
  type OperationPhase,
  type OperationStagePolicyV1,
  type OperationStageUpdateV2,
  type OperationStatus,
} from './operation-log.ts';

const STAGE_STATES = new Set(['waiting', 'running', 'pending', 'completed', 'applied', 'failed', 'timed-out', 'cancelled', 'dismissed', 'expired']);
const DETAIL_ENUMS = {
  task: ['conversation', 'body-generation', 'semantic-plan', 'query'],
  step: ['route', 'targets', 'read', 'model', 'validate', 'review', 'commit', 'verify', 'done'],
  queryMode: ['state', 'selection', 'recent', 'search', 'all', 'relations'],
  route: ['local', 'model', 'conversation'],
  intent: ['create', 'content', 'connect', 'arrange', 'move', 'color', 'presentation', 'group', 'find', 'other'],
  scope: ['canvas', 'selection', 'named', 'conversation'],
  reason: ['local-rule', 'model-plan', 'needs-target', 'ambiguous-target', 'empty-targets', 'review-existing', 'review-preference', 'ready-direct', 'invalid-plan', 'stale-target', 'plugin-unavailable', 'scope-limit', 'commit-failed', 'model-http-error', 'model-timeout', 'verified', 'verification-mismatch', 'verification-unavailable', 'no-change', 'cancelled', 'expired', 'applied'],
} as const;
const ACTIONS = ['create-node', 'update-node', 'create-group', 'update-group', 'create-connection', 'update-connection', 'delete'];
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const isOperationLogCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z\d][a-z\d:@._-]{0,199}$/iu.test(value);

export function isCommandOperationLog(value: unknown): value is CommandOperationLogV1 {
  return object(value) && value.version === 1 &&
    Object.keys(value).every(key => ['version', 'running', 'completed'].includes(key)) &&
    (value.running === undefined || typeof value.running === 'boolean') &&
    (value.completed === undefined || typeof value.completed === 'boolean');
}

export function isOperationStagePolicy(value: unknown): value is OperationStagePolicyV1 {
  return object(value) && value.version === 1 &&
    Object.keys(value).every(key => ['version', 'phases'].includes(key)) &&
    Array.isArray(value.phases) && value.phases.length > 0 &&
    value.phases.length <= OPERATION_PHASES.length && new Set(value.phases).size === value.phases.length &&
    value.phases.every(phase => OPERATION_PHASES.includes(phase as OperationPhase));
}

/** Closed wire schema: raw prompts, text, errors and unknown fields never enter diagnostics. */
export function readOperationStageUpdate(value: unknown): OperationStageUpdateV2 | undefined {
  if (!object(value) || !isOperationLogCode(value.id) ||
    !OPERATION_PHASES.includes(value.phase as OperationPhase) || !STAGE_STATES.has(value.state as string)) return;
  const detail = safeDetail(value.detail);
  return {
    id: value.id, phase: value.phase as OperationPhase, state: value.state as OperationStatus,
    ...(isOperationLogCode(value.relatedId) ? { relatedId: value.relatedId } : {}),
    ...(finite(value.elapsedMs) ? { elapsedMs: value.elapsedMs } : {}),
    ...(finite(value.expiresAt) ? { expiresAt: value.expiresAt } : {}),
    ...(finite(value.count) ? { count: value.count } : {}),
    ...(detail ? { detail } : {}),
  };
}

function safeDetail(value: unknown): OperationDetail | undefined {
  if (!object(value)) return undefined;
  const detail: Record<string, unknown> = {};
  if (Array.isArray(value.actionIds)) detail.actionIds = value.actionIds.filter(isOperationLogCode).slice(0, 24);
  for (const [key, values] of Object.entries(DETAIL_ENUMS)) {
    if ((values as readonly unknown[]).includes(value[key])) detail[key] = value[key];
  }
  for (const key of ['matched', 'candidates', 'checked', 'mismatchCount', 'readCharacters', 'outputCharacters', 'sourceCount']) {
    if (finite(value[key]) && Number.isSafeInteger(value[key]) && value[key] <= 1_000_000) detail[key] = value[key];
  }
  if (finite(value.httpStatus) && Number.isSafeInteger(value.httpStatus) && value.httpStatus >= 100 && value.httpStatus <= 599) detail.httpStatus = value.httpStatus;
  if (Array.isArray(value.actions)) detail.actions = value.actions.slice(0, 7).flatMap(item =>
    object(item) && ACTIONS.includes(item.type as string) && finite(item.count) && Number.isSafeInteger(item.count) && item.count <= 512
      ? [{ type: item.type, count: item.count }] : []);
  return Object.keys(detail).length ? detail as OperationDetail : undefined;
}

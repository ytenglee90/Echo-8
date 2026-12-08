import type { OperationLogEntry, OperationLogEntryV2, OperationLogSnapshot, OperationLogSnapshotV2, OperationStagePolicyV1, OperationStatus } from '../protocols/operation-log.ts';
import { isOperationLogCode as safeCode, isOperationStagePolicy, readOperationStageUpdate } from '../protocols/operation-log-validation.ts';
import { isAbortError } from '../services/abort.ts';

const HISTORY_LIMIT = 240;
const OPEN_STAGE_LIMIT = 120;
const TERMINAL = new Set<OperationStatus>(['completed', 'applied', 'failed', 'timed-out', 'cancelled', 'dismissed', 'expired']);

/** Session-only metadata. No message bodies, labels, errors, or patch values are retained here. */
export class OperationLog {
  private readonly active = new Map<string, OperationLogEntryV2>();
  private readonly history = new Map<string, OperationLogEntryV2>();
  private sequence = 0;
  private readonly stageOwners = new Map<string, { owner: string }>();
  private readonly changed: () => void;

  constructor(changed: () => void) { this.changed = changed; }

  registerStages(owner: string, policy: OperationStagePolicyV1): () => void {
    if (!safeCode(owner) || !isOperationStagePolicy(policy)) throw new Error('Invalid operation stage policy');
    for (const phase of policy.phases) {
      if (this.stageOwners.has(phase)) throw new Error('Operation stage already registered: ' + phase);
    }
    const registration = { owner };
    let active = true;
    const phases = [...policy.phases];
    for (const phase of phases) this.stageOwners.set(phase, registration);
    return () => {
      if (!active) return;
      active = false;
      for (const phase of phases) {
        if (this.stageOwners.get(phase) === registration) this.stageOwners.delete(phase);
      }
      this.cancelStages(owner);
    };
  }

  record(entry: OperationLogEntry): void {
    if (!safeCode(entry.code) || !safeCode(entry.owner) || !safeCode(entry.id) ||
      (entry.relatedId !== undefined && !safeCode(entry.relatedId))) return;
    const finished = entry.finishedAt !== undefined;
    const target = finished ? this.history : this.active;
    if (finished) this.active.delete(entry.id);
    else this.history.delete(entry.id);
    target.delete(entry.id);
    target.set(entry.id, entry);
    if (finished && target.size > HISTORY_LIMIT) target.delete(target.keys().next().value!);
    this.changed();
  }

  forget(id: string): void {
    if (this.active.delete(id)) this.changed();
  }

  cancelStages(owner?: string): void {
    const now = Date.now();
    for (const entry of [...this.active.values()]) {
      if (entry.kind !== 'stage' || (owner !== undefined && entry.owner !== owner)) continue;
      const status = entry.status === 'pending' ? 'expired' : 'cancelled';
      this.record({ ...entry, status, updatedAt: now, finishedAt: now });
    }
  }

  stage(owner: string, update: unknown): void {
    const parsed = readOperationStageUpdate(update);
    if (!parsed || this.stageOwners.get(parsed.phase)?.owner !== owner) return;
    const { id, phase, state, relatedId, elapsedMs, expiresAt, count, detail } = parsed;
    const key = `stage:${owner}:${phase}:${id}`;
    const existing = this.active.get(key) ?? this.history.get(key);
    if (existing?.finishedAt !== undefined && !(['failed', 'timed-out'].includes(existing.status) && ['running', 'completed', 'applied', 'dismissed', 'expired'].includes(state))) return;
    const now = Date.now();
    const steps = [...existing?.steps ?? [], { at: now, status: state, ...(detail ? { detail } : {}) }].slice(-24);
    this.record({
      id: key, kind: 'stage', owner, code: phase, status: state,
      createdAt: existing?.createdAt ?? now, updatedAt: now,
      ...(safeCode(relatedId) ? { relatedId } : existing?.relatedId ? { relatedId: existing.relatedId } : {}),
      ...(elapsedMs !== undefined ? { elapsedMs } : existing?.elapsedMs !== undefined ? { elapsedMs: existing.elapsedMs } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : existing?.expiresAt !== undefined ? { expiresAt: existing.expiresAt } : {}),
      ...(count !== undefined ? { count } : existing?.count !== undefined ? { count: existing.count } : {}),
      ...((detail || existing?.detail) ? { detail: { ...existing?.detail, ...detail }, steps } : {}),
      ...(TERMINAL.has(state) ? { finishedAt: now } : {}),
    } as OperationLogEntryV2);
    let openStages = 0;
    for (const [activeKey, entry] of [...this.active].reverse()) {
      if (entry.kind === 'stage' && ++openStages > OPEN_STAGE_LIMIT) this.active.delete(activeKey);
    }
  }

  transaction(owner: string, code: string, createdAt: number, startedAt?: number): void {
    const now = Date.now();
    this.record({ id: `transaction:${++this.sequence}`, kind: 'transaction', owner, code, status: 'applied',
      createdAt, startedAt, updatedAt: now, finishedAt: now,
      ...(startedAt !== undefined ? { queueMs: Math.max(0, startedAt - createdAt) } : {}) });
  }

  snapshot(): OperationLogSnapshot {
    const result = this.snapshotDetailed();
    return { ...result, entries: result.entries.map(entry => {
      const copy = { ...entry };
      delete copy.detail;
      delete copy.steps;
      return copy;
    }) };
  }

  snapshotDetailed(): OperationLogSnapshotV2 {
    const now = Date.now();
    return { generatedAt: now, entries: [...this.active.values(), ...this.history.values()].map(entry => (
      (entry.status === 'pending' || entry.status === 'waiting') && entry.expiresAt !== undefined && entry.expiresAt <= now
        ? { ...structuredClone(entry), status: 'expired' as const, finishedAt: entry.expiresAt, updatedAt: entry.expiresAt }
        : structuredClone(entry)
    )).sort((a, b) => Number(a.finishedAt !== undefined) - Number(b.finishedAt !== undefined) || b.updatedAt - a.updatedAt) };
  }
}

export function operationFailure(error: unknown): 'failed' | 'timed-out' | 'cancelled' {
  if (error instanceof Error && (error.name === 'TimeoutError' || /(?:\btimed? out\b|超时)/iu.test(error.message))) return 'timed-out';
  if (isAbortError(error)) return 'cancelled';
  return 'failed';
}

import { createId, isRecord } from '../core/contracts.ts';
import type { OperationReference } from '../protocols/operations.ts';

export function isOperationReference(input: unknown): input is OperationReference {
  return isRecord(input) && Object.keys(input).length === 1 && typeof input.operationId === 'string' &&
    input.operationId.length > 0 && input.operationId.length <= 200;
}

/** Bounded ephemeral metadata; each feature owns transitions and all actual effects. */
export class CallerOperations<T extends OperationReference> {
  private readonly entries = new Map<string, { owner: string; value: T }>();
  create(owner: string, value: Omit<T, 'operationId'>): T {
    const receipt = { ...value, operationId: createId('operation') } as T;
    this.entries.set(receipt.operationId, { owner, value: receipt });
    while (this.entries.size > 64) this.entries.delete(this.entries.keys().next().value!);
    return receipt;
  }
  owned(id: string, owner: string): T | undefined {
    const entry = this.entries.get(id);
    return entry?.owner === owner ? entry.value : undefined;
  }
  get(id: string | undefined): T | undefined { return id ? this.entries.get(id)?.value : undefined; }
  values(): T[] { return [...this.entries.values()].map(entry => entry.value); }
  clear(): void { this.entries.clear(); }
}

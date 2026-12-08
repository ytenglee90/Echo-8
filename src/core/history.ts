import type { PatchOperation } from './contracts.ts';
import { assertNotAborted, yieldToMainThread } from '../services/async-control.ts';
import { canMergePatchEntries, composePatchPairs } from './patch-composition.ts';
import {cloneHistoryValue,isPlainHistoryValue} from './history-values.ts';

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  forward: PatchOperation[];
  inverse: PatchOperation[];
  mergeKey?: string;
  mergeWindowMs?: number;
}

export interface HistorySnapshot {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
}

export interface HistoryExportOptions {
  /** Preserve immutable patch values that persistence immediately externalizes. */
  preserveImmutableNamespaces?: ReadonlySet<string>;
  /** Private checkpoint clone only: preserve equal private subtree aliases, never live references. */
  shareValues?:boolean;
}

export class HistoryService {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly limit: number;
  private latestValues=new Map<string,unknown>();

  constructor(limit = 2000) {
    this.limit = Math.max(1000, limit);
  }

  record(entry: HistoryEntry): void {
    if(!isPlainHistoryValue(entry)){
      // Preserve opaque structured-clone graphs and their cross-patch aliases.
      const copied=structuredClone(entry);this.latestValues.clear();this.recordCloned(copied);return;
    }
    const memo=new WeakMap<object,unknown>();
    const clonePatches=(patches:PatchOperation[])=>patches.map(patch=>{
      const {value,...header}=patch,target=patch.domain+'\u0000'+patch.namespace+'\u0000'+patch.key;
      const copied:PatchOperation=structuredClone(header);
      if(Object.hasOwn(patch,'value'))copied.value=cloneHistoryValue(value,this.latestValues.get(target),memo,true);
      this.latestValues.delete(target);this.latestValues.set(target,copied.value);
      if(this.latestValues.size>512)this.latestValues.delete(this.latestValues.keys().next().value!);
      return copied;
    });
    const {forward,inverse,...header}=entry;
    const cloned:HistoryEntry={...structuredClone(header),inverse:clonePatches(inverse),forward:clonePatches(forward)};
    this.recordCloned(cloned);
  }

  private recordCloned(entry:HistoryEntry):void{
    const previous = this.undoStack.at(-1);
    const canMerge = previous && canMergePatchEntries(previous, entry);

    if (canMerge && previous) {
      const compacted = composePatchPairs(
        previous.forward,
        previous.inverse,
        entry.forward,
        entry.inverse,
      );
      this.undoStack[this.undoStack.length - 1] = {
        ...previous, ...compacted, timestamp: entry.timestamp, label: entry.label,
      };
    } else {
      this.undoStack.push(entry);
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }
    this.redoStack = [];
  }

  peekUndo(): HistoryEntry | undefined {
    return this.undoStack.at(-1);
  }

  /** Roll back stack changes without copying the retained text/history payloads. */
  atomic<T>(operation: () => T): T {
    const undo = this.undoStack.slice();
    const redo = this.redoStack.slice();
    const latestValues=new Map(this.latestValues);
    try {
      return operation();
    } catch (error) {
      this.undoStack = undo;
      this.redoStack = redo;
      this.latestValues=latestValues;
      throw error;
    }
  }

  peekRedo(): HistoryEntry | undefined {
    return this.redoStack.at(-1);
  }

  markUndone(): void {
    const entry = this.undoStack.pop();
    if (entry) this.redoStack.push(entry);
  }

  markRedone(): void {
    const entry = this.redoStack.pop();
    if (entry) this.undoStack.push(entry);
  }

  getState(): { undoCount: number; redoCount: number; nextUndo?: string; nextRedo?: string } {
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      nextUndo: this.undoStack.at(-1)?.label,
      nextRedo: this.redoStack.at(-1)?.label,
    };
  }

  export(): HistorySnapshot {
    return structuredClone({ undo: this.undoStack, redo: this.redoStack });
  }

  async exportAsync(signal?: AbortSignal, options: HistoryExportOptions = {}): Promise<HistorySnapshot> {
    const undo = captureEntries(this.undoStack);
    const redo = captureEntries(this.redoStack);
    const values=new WeakMap<object,unknown>();
    const [clonedUndo, clonedRedo] = await Promise.all([
      cloneCapturedEntries(undo, signal, options,values),
      cloneCapturedEntries(redo, signal, options,values),
    ]);
    return { undo: clonedUndo, redo: clonedRedo };
  }

  import(snapshot?: HistorySnapshot): void {
    validateHistorySnapshot(snapshot);
    this.undoStack = structuredClone(snapshot?.undo ?? []).slice(-this.limit);
    this.redoStack = structuredClone(snapshot?.redo ?? []).slice(-this.limit);
    this.latestValues.clear();
  }
}

interface CapturedHistoryEntry extends Omit<HistoryEntry, 'forward' | 'inverse'> {
  forward: PatchOperation[];
  inverse: PatchOperation[];
}

function captureEntries(entries: HistoryEntry[]): CapturedHistoryEntry[] {
  return entries.map((entry) => ({
    id: entry.id,
    label: entry.label,
    timestamp: entry.timestamp,
    forward: [...entry.forward],
    inverse: [...entry.inverse],
    mergeKey: entry.mergeKey,
    mergeWindowMs: entry.mergeWindowMs,
  }));
}

async function cloneCapturedEntries(
  entries: CapturedHistoryEntry[],
  signal?: AbortSignal,
  options: HistoryExportOptions = {},
  values=new WeakMap<object,unknown>(),
): Promise<HistoryEntry[]> {
  const result: HistoryEntry[] = [];
  let sliceStarted = now();
  let patchesInSlice = 0;
  for (const entry of entries) {
    const cloned: HistoryEntry = {
      id: entry.id,
      label: entry.label,
      timestamp: entry.timestamp,
      forward: [],
      inverse: [],
      mergeKey: entry.mergeKey,
      mergeWindowMs: entry.mergeWindowMs,
    };
    for (const source of [entry.forward, entry.inverse]) {
      const destination = source === entry.forward ? cloned.forward : cloned.inverse;
      for (const patch of source) {
        assertNotAborted(signal);
        destination.push(
          patch.op === 'set' && options.preserveImmutableNamespaces?.has(patch.namespace)
            ? { ...patch }
            : options.shareValues?{...patch,...Object.hasOwn(patch,'value')?{value:cloneHistoryValue(patch.value,undefined,values)}:{}}:structuredClone(patch),
        );
        patchesInSlice += 1;
        if (patchesInSlice >= 128 || now() - sliceStarted >= 8) {
          await yieldToMainThread();
          sliceStarted = now();
          patchesInSlice = 0;
        }
      }
    }
    result.push(cloned);
  }
  return result;
}

function now(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

export function validateHistorySnapshot(snapshot?: HistorySnapshot): void {
  if (snapshot === undefined) return;
  if (!snapshot || !Array.isArray(snapshot.undo) || !Array.isArray(snapshot.redo)) {
    throw new Error('Invalid history snapshot');
  }
  for (const entry of [...snapshot.undo, ...snapshot.redo]) {
    if (!entry || typeof entry.id !== 'string' || typeof entry.label !== 'string' ||
      !Number.isFinite(entry.timestamp) || !Array.isArray(entry.forward) || !Array.isArray(entry.inverse)) {
      throw new Error('Invalid history entry');
    }
  }
}

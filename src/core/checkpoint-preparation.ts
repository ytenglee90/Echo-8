import { ownValue,setOwn } from '../services/records.ts';
import { isRecord,type PatchOperation,type PluginDefinition } from './contracts.ts';
import type { PersistedApplication } from './persistence.ts';

const RECORD_REFERENCE = '__echo8RecordRefV1';
export type CheckpointRecordPolicy = NonNullable<PluginDefinition['checkpointRecords']>[number];
interface RecordGroup { namespace: string; recordIds: string[]; activeRecordIds: string[] }
export interface ExternalizedApplication {
  persistenceStorageVersion: 3;
  application: PersistedApplication;
  recordGroups: RecordGroup[];
}
export interface ExternalizedCheckpoint {
  stored: ExternalizedApplication;
  chunks: Map<string, unknown>;
}

export function checkpointRecordPolicies(definitions: readonly PluginDefinition[]): CheckpointRecordPolicy[] {
  const namespaces = new Set<string>();
  return definitions.flatMap(definition => (definition.checkpointRecords ?? []).map(policy => {
    const { manifest } = definition;
    if (policy.version !== 1 || !manifest.namespaces.includes(policy.namespace) ||
      (manifest.namespaceDomains[policy.namespace] ?? 'document') !== 'document' || namespaces.has(policy.namespace)) {
      throw new Error('Invalid or duplicate immutable checkpoint record policy: ' + manifest.id);
    }
    namespaces.add(policy.namespace);
    return { ...policy };
  }));
}

export function checkpointRecordKey(namespace: string, key: string): string {
  return JSON.stringify([namespace, key]);
}

export function externalizeCheckpointRecords(application: PersistedApplication, policies: readonly CheckpointRecordPolicy[]): ExternalizedCheckpoint {
  const chunks = new Map<string, unknown>();
  const groups = new Map(policies.map(policy => [policy.namespace, {
    namespace: policy.namespace, recordIds: new Set<string>(), activeRecordIds: [] as string[],
  }]));
  const namespaces = { ...application.store.document.namespaces };
  for (const group of groups.values()) {
    for (const [key, value] of Object.entries(ownValue(namespaces, group.namespace) ?? {})) {
      chunks.set(checkpointRecordKey(group.namespace, key), value);
      group.recordIds.add(key);
      group.activeRecordIds.push(key);
    }
    setOwn(namespaces, group.namespace, {});
  }
  const project = (patches: PatchOperation[]) => patches.map(patch => {
    const group = patch.domain === 'document' && patch.op === 'set' ? groups.get(patch.namespace) : undefined;
    if (!group) return patch;
    const key = checkpointRecordKey(patch.namespace, patch.key);
    chunks.set(key, patch.value);
    group.recordIds.add(patch.key);
    return { ...patch, value: { [RECORD_REFERENCE]: key } };
  });
  return {
    stored: {
      persistenceStorageVersion: 3,
      application: {
        ...application,
        store: { ...application.store, document: { ...application.store.document, namespaces } },
        history: {
          undo: application.history.undo.map(entry => ({ ...entry, forward: project(entry.forward), inverse: project(entry.inverse) })),
          redo: application.history.redo.map(entry => ({ ...entry, forward: project(entry.forward), inverse: project(entry.inverse) })),
        },
      },
      recordGroups: [...groups.values()].map(group => ({ ...group, recordIds: [...group.recordIds] })),
    },
    chunks,
  };
}

export function validateExternalizedApplication(value: unknown): asserts value is ExternalizedApplication {
  if (!isRecord(value) || !isPersistedApplication(value.application)) throw new Error('Background checkpoint structure is invalid');
  if (value.persistenceStorageVersion !== 3 || !Array.isArray(value.recordGroups)) throw new Error('Unsupported local checkpoint storage version');
  const namespaces = new Set<string>();
  for (const group of value.recordGroups) {
    const ids: unknown = isRecord(group) ? group.recordIds : undefined;
    if (!isRecord(group) || typeof group.namespace !== 'string' || !group.namespace || namespaces.has(group.namespace) ||
      !stringList(ids) || !stringList(group.activeRecordIds) ||
      group.activeRecordIds.some(id => !ids.includes(id))) throw new Error('Invalid checkpoint record group');
    namespaces.add(group.namespace);
  }
}

export function checkpointRecordIds(stored: ExternalizedApplication): string[] {
  return stored.recordGroups.flatMap(group => group.recordIds.map(key => checkpointRecordKey(group.namespace, key)));
}

export function validateExternalizedCheckpoint(value: unknown): asserts value is ExternalizedCheckpoint {
  if (!isRecord(value) || !(value.chunks instanceof Map)) throw new Error('Background checkpoint preparation returned invalid data');
  validateExternalizedApplication(value.stored);
  if (value.stored.persistenceStorageVersion !== 3) throw new Error('Checkpoint writer must use the current storage version');
  const declared = new Set(checkpointRecordIds(value.stored));
  for (const key of declared) if (!value.chunks.has(key)) throw new Error('Background checkpoint preparation omitted record ' + key);
  for (const key of value.chunks.keys()) if (!declared.has(key)) throw new Error('Background checkpoint preparation returned an undeclared record');
}

export function hydrateCheckpointRecords(stored: ExternalizedApplication, chunks: ReadonlyMap<string, unknown>): PersistedApplication {
  validateExternalizedApplication(stored);
  const groups = stored.recordGroups;
  const namespaces = { ...stored.application.store.document.namespaces };
  const read = (key: string) => {
    if (!chunks.has(key)) throw new Error('Local checkpoint record is missing: ' + key);
    return chunks.get(key);
  };
  for (const group of groups) {
    const records: Record<string, unknown> = {};
    for (const key of group.activeRecordIds) setOwn(records, key, read(checkpointRecordKey(group.namespace, key)));
    setOwn(namespaces, group.namespace, records);
  }
  const declared = new Set(checkpointRecordIds(stored));
  const groupNames = new Set(groups.map(group => group.namespace));
  const hydrate = (patches: PatchOperation[]) => patches.map(patch => {
    if (patch.domain !== 'document' || patch.op !== 'set' || !groupNames.has(patch.namespace)) return patch;
    const key = checkpointPatchReference(patch.value);
    if (key === undefined) return patch;
    const expected = checkpointRecordKey(patch.namespace, patch.key);
    if (key !== expected || !declared.has(key)) throw new Error('Invalid local history record reference');
    return { ...patch, value: read(key) };
  });
  return {
    ...stored.application,
    store: { ...stored.application.store, document: { ...stored.application.store.document, namespaces } },
    history: {
      undo: stored.application.history.undo.map(entry => ({ ...entry, forward: hydrate(entry.forward), inverse: hydrate(entry.inverse) })),
      redo: stored.application.history.redo.map(entry => ({ ...entry, forward: hydrate(entry.forward), inverse: hydrate(entry.inverse) })),
    },
  };
}

export function checkpointPatchReference(value: unknown): string | undefined {
  return isRecord(value) && Object.hasOwn(value, RECORD_REFERENCE) && typeof value[RECORD_REFERENCE] === 'string' ? value[RECORD_REFERENCE] : undefined;
}

function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string') && new Set(value).size === value.length;
}
function isPersistedApplication(value: unknown): value is PersistedApplication {
  return isRecord(value) && value.formatVersion === 1 && Number.isFinite(value.savedAt) && isRecord(value.store) && isRecord(value.history);
}

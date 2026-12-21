import {
AUTOSAVE_DISABLED_INTERVAL_MS,
AUTOSAVE_INTERVAL_OPTIONS,
AUTOSAVE_REALTIME_INTERVAL_MS,
DEFAULT_AUTOSAVE_INTERVAL_MS,
type PersistenceSnapshot,
type ProjectPluginDescriptor,
type RecoveryPointSummary,
} from '../protocols/files.ts';
import type { LocalCleanupResult,LocalStorageUsage } from '../protocols/local-storage.ts';
import { isPersistencePreferences,type PersistencePreferences } from '../protocols/persistence-preferences.ts';
import type { PersonalTextAssetRecord } from '../protocols/personal-assets.ts';
import {
isRecoveryRetentionLimit,
type RecoveryCatalog,
type RecoveryCatalogRequest,
type RecoveryDeleteRequest,
type RecoveryMaintenanceResult,
} from '../protocols/recovery-management.ts';
import type { TransactionCommitRecord } from '../protocols/state.ts';
import {
assertNotAborted as throwIfAborted,
yieldToMainThread,
} from '../services/async-control.ts';
import { CheckpointPerformanceMonitor } from './checkpoint-performance.ts';
import {
checkpointPatchReference,
checkpointRecordIds,
checkpointRecordKey,
externalizeCheckpointRecords,
hydrateCheckpointRecords,

validateExternalizedCheckpoint,
validateExternalizedApplication,
type CheckpointRecordPolicy,
type ExternalizedCheckpoint,
type ExternalizedApplication,
} from './checkpoint-preparation.ts';
import type { PatchOperation,StoreSnapshot,TaskHandle } from './contracts.ts';
import { DiagnosticsService } from './diagnostics.ts';
import { HistoryService,type HistorySnapshot } from './history.ts';
import { openIndexedDBPersistenceStore } from './indexeddb-persistence-store.ts';
import { LocalBufferService } from './local-buffers.ts';
import { canMergePatchEntries,composePatchPairs } from './patch-composition.ts';
import { assertPersistenceStore,type PersistenceKey,type PersistenceStoreFactory,type PersistenceStoreName,type PersistenceStoreV1,type PersistenceWrite } from './persistence-store.ts';
import { PERSISTENCE_PREPARE_CHECKPOINT_JOB } from './persistence-worker-jobs.ts';
import { StateStore } from './store.ts';
import { TaskScheduler } from './task-scheduler.ts';
import { WorkerService,WorkerUnavailableError } from './worker-service.ts';
import type { WorkspacePersistencePolicy } from './workspace-persistence.ts';

export { externalizeCheckpointRecords,hydrateCheckpointRecords } from './checkpoint-preparation.ts';

export interface PersistedApplication {
  formatVersion: 1;
  savedAt: number;
  store: StoreSnapshot;
  history: HistorySnapshot;
  projectPlugins?: ProjectPluginDescriptor[];
  /** Local journal ordering, independent of wall-clock adjustments. Absent in legacy checkpoints. */
  journalPosition?: { version: 1; through: number };
}
interface StoredJournalRecord extends TransactionCommitRecord { persistenceSequence?: number }

interface RecoveryPointRecord {
  summary: RecoveryPointSummary;
  snapshot: ExternalizedApplication;
  backedUp?: boolean;
}

export type PersistenceStatus = PersistenceSnapshot;
type PersistenceStatusInput = Omit<PersistenceStatus, 'autosaveIntervalMs'> & {
  autosaveIntervalMs?: number;
};

export type PersistenceLaunchPolicy = 'restore-session' | 'fresh-session' | 'memory-only';
export interface AutomaticCheckpointEvent {
  savedAt: number;
  documentRevision: number;
}

export interface AutomaticSaveRequestEvent {
  requestedAt: number;
  documentRevision: number;
}

const RECOVERY_CHECKPOINT_INTERVAL_MS = 60_000;
const AUTOSAVE_INTERVAL_META_KEY = 'autosave-interval-ms';
const PERSONAL_PREFERENCE_PREFIX = 'preference:';
const PERSONAL_ASSET_PREFIX = 'asset:';
const MAX_PERSONAL_TEXT_ASSET_LENGTH = 16 * 1024 * 1024;
const RECOVERY_LIMIT = 8;
const RECOVERY_RETENTION_META_KEY = 'recovery-retention-limit-v1';
const CHECKPOINT_MAIN_THREAD_WARNING_MS = 50;

export class PersistenceService {
  readonly localBuffers: LocalBufferService;
  private readonly store: StateStore;
  private readonly history: HistoryService;
  private readonly diagnostics: DiagnosticsService;
  private readonly tasks: TaskScheduler;
  private readonly workers?: WorkerService;
  private database?: PersistenceStoreV1;
  private restoresSession = false;
  private journalFlushTail:Promise<void> = Promise.resolve();
  private journalAccepted = 0;
  private journalDurable = 0;
  private journalTimer?: ReturnType<typeof setTimeout>;
  private autosaveTimer?: ReturnType<typeof setTimeout>;
  private checkpointTimer?: ReturnType<typeof setTimeout>;
  private checkpointTask?: TaskHandle<void>;
  private ioTail: Promise<void> = Promise.resolve();
  private recoveryRetentionLimit: number | null = null;
  private pendingRecords: StoredJournalRecord[] = [];
  private projectPlugins: ProjectPluginDescriptor[] = [];
  private readonly memoryPreferences = new Map<string, unknown>();
  private readonly memoryPersonalAssets = new Map<string, PersonalTextAssetRecord>();
  private readonly persistedContentChunkIds = new Set<string>();
  private autosaveIntervalMs = DEFAULT_AUTOSAVE_INTERVAL_MS;
  private autosaveDirty = false;
  private status: PersistenceStatus = {
    state: 'idle',
    journalEntries: 0,
    recoveryPoints: 0,
    autosaveIntervalMs: DEFAULT_AUTOSAVE_INTERVAL_MS,
  };
  private readonly listeners = new Set<() => void>();
  private readonly onAutomaticCheckpoint?: (event: AutomaticCheckpointEvent) => void;
  private readonly onAutomaticSaveRequest?: (event: AutomaticSaveRequestEvent) => void;
  private readonly workspacePersistence: WorkspacePersistencePolicy;
  private readonly storeFactory: PersistenceStoreFactory;
  private readonly recordPolicies: readonly CheckpointRecordPolicy[];

  constructor(
    store: StateStore,
    history: HistoryService,
    diagnostics: DiagnosticsService,
    tasks: TaskScheduler,
    onAutomaticCheckpoint?: (event: AutomaticCheckpointEvent) => void,
    onAutomaticSaveRequest?: (event: AutomaticSaveRequestEvent) => void,
    workers?: WorkerService,
    workspacePersistence?: WorkspacePersistencePolicy,
    storeFactory: PersistenceStoreFactory = openIndexedDBPersistenceStore,
    recordPolicies: readonly CheckpointRecordPolicy[] = [],
  ) {
    this.localBuffers = new LocalBufferService(() => this.database, operation => this.queueIO(operation));
    this.store = store;
    this.history = history;
    this.diagnostics = diagnostics;
    this.tasks = tasks;
    this.workers = workers;
    this.onAutomaticCheckpoint = onAutomaticCheckpoint;
    this.onAutomaticSaveRequest = onAutomaticSaveRequest;
    this.workspacePersistence = workspacePersistence ?? {
      isSessionOnly: () => false,
      scrubStore: () => false,
      scrubRecord: (record) => record,
    };
    this.storeFactory = storeFactory;
    this.recordPolicies = recordPolicies;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshot(): PersistenceStatus {
    return structuredClone(this.status);
  }

  getProjectPlugins(): ProjectPluginDescriptor[] {
    return structuredClone(this.projectPlugins);
  }

  setProjectPlugins(plugins: ProjectPluginDescriptor[]): void {
    this.projectPlugins = structuredClone(plugins);
  }

  async open(policy: PersistenceLaunchPolicy = 'restore-session'): Promise<PersistedApplication | undefined> {
    this.restoresSession = policy === 'restore-session';
    if (policy === 'memory-only') {
      this.setStatus({ state: 'memory-only', journalEntries: 0, recoveryPoints: 0 });
      if (policy === 'memory-only') {
        this.diagnostics.record('warn', 'core.persistence', 'Started without opening browser recovery storage');
      }
      return undefined;
    }
    this.database = await this.storeFactory();
    if (!this.database) { this.setStatus({state: 'memory-only', journalEntries: 0, recoveryPoints: 0}); return; }
    assertPersistenceStore(this.database);
    this.persistedContentChunkIds.clear();
    for (const key of await readAllKeys(this.database, 'contentChunks')) {
      if (typeof key === 'string') this.persistedContentChunkIds.add(key);
    }
    const storedInterval = await readValue<number>(this.database, 'meta', AUTOSAVE_INTERVAL_META_KEY);
    if (isAutosaveInterval(storedInterval)) this.autosaveIntervalMs = storedInterval;
    const storedRetention = await readValue<unknown>(this.database, 'meta', RECOVERY_RETENTION_META_KEY);
    this.recoveryRetentionLimit = isRecoveryRetentionLimit(storedRetention) ? storedRetention : null;
    if (policy === 'fresh-session') {
      await clearPreviousSession(this.database);
      this.persistedContentChunkIds.clear();
      this.pendingRecords = [];
      this.journalDurable = this.journalAccepted;
      this.projectPlugins = [];
      const baseline = await this.buildPersistedApplication();
      await writeCheckpoint(
        this.database,
        externalizeCheckpointRecords(baseline, this.recordPolicies),
        this.persistedContentChunkIds,
      );
      this.setStatus({
        state: 'idle',
        checkpointAt: baseline.savedAt,
        journalEntries: 0,
        recoveryPoints: 0,
      });
      this.diagnostics.record('info', 'core.persistence', 'Previous local session data was discarded');
      return undefined;
    }
    const storedSnapshot = await readValue<ExternalizedApplication>(this.database, 'snapshots', 'latest');
    const snapshot = storedSnapshot
      ? await hydrateStoredApplication(this.database, storedSnapshot)
      : undefined;
    const journal = await readAll<StoredJournalRecord>(this.database, 'journal');
    const recoveryPoints = (await readAll<RecoveryPointRecord>(this.database, 'recovery')).length;
    if (!snapshot) {
      const baseline = await this.buildPersistedApplication();
      await writeCheckpoint(
        this.database,
        externalizeCheckpointRecords(baseline, this.recordPolicies),
        this.persistedContentChunkIds,
      );
      this.setStatus({ state: 'idle', checkpointAt: baseline.savedAt, journalEntries: 0, recoveryPoints });
      return undefined;
    }
    validateJournalMetadata(snapshot, journal);
    const through = snapshot.journalPosition?.through ?? 0;
    const outstanding = journal.filter(record => record.persistenceSequence !== undefined
      ? record.persistenceSequence > through : record.timestamp > snapshot.savedAt);
    this.journalAccepted = Math.max(through, ...journal.map(record => record.persistenceSequence ?? 0));
    this.journalDurable = this.journalAccepted;
    const recovered = replayApplication(snapshot, outstanding);
    this.workspacePersistence.scrubStore(recovered.store);
    this.projectPlugins = structuredClone(recovered.projectPlugins ?? []);
    this.setStatus({
      state: 'saved',
      lastSavedAt: outstanding.length > 0
        ? Math.max(snapshot.savedAt, ...outstanding.map((item) => item.timestamp))
        : snapshot.savedAt,
      checkpointAt: snapshot.savedAt,
      journalEntries: outstanding.length,
      recoveryPoints,
    });
    this.scheduleCheckpointDeadline();
    return recovered;
  }

  /**
   * Explicit startup-recovery escape hatch. This is intentionally destructive
   * and is only called after the recovery UI receives a second confirmation.
   * Personal preferences and associated text assets are retained.
   */
  async discardLocalSession(): Promise<void> {
    await this.ioTail;
    if (this.journalTimer) clearTimeout(this.journalTimer);
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    if (this.checkpointTimer) clearTimeout(this.checkpointTimer);
    this.journalTimer = undefined;
    this.autosaveTimer = undefined;
    this.checkpointTimer = undefined;
    this.checkpointTask?.cancel();
    this.checkpointTask = undefined;

    const database = this.database ?? await this.storeFactory();
    if (!database) return;
    assertPersistenceStore(database);
    await clearPreviousSession(database);
    await database.close();
    if (database === this.database) this.database = undefined;
    this.pendingRecords = [];
    this.journalDurable = this.journalAccepted;
    this.projectPlugins = [];
    this.persistedContentChunkIds.clear();
    this.autosaveDirty = false;
    this.setStatus({ state: 'memory-only', journalEntries: 0, recoveryPoints: 0 });
    this.diagnostics.record('warn', 'core.persistence', 'Local recovery session was explicitly discarded');
  }

  /** Hosts stop producers first. Failed journal acknowledgement keeps the store open for retry. */
  async close(): Promise<void> {
    this.clearAutomaticSaveRequest();
    this.clearCheckpointDeadline();
    if (this.journalTimer) clearTimeout(this.journalTimer);
    this.journalTimer = undefined;
    const checkpoint = this.checkpointTask;
    checkpoint?.cancel();
    if (checkpoint) {
      try { await checkpoint.result; }
      catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) throw error; }
    }
    await this.barrier();
    await this.ioTail;
    await this.database?.close();
    this.database = undefined;
    this.persistedContentChunkIds.clear();
    this.setStatus({ ...this.status, state: 'memory-only' });
  }

  enqueue(record: TransactionCommitRecord): void {
    const next: StoredJournalRecord | undefined = this.workspacePersistence.scrubRecord(structuredClone(record));
    if (!next) return;
    this.journalAccepted++;
    next.persistenceSequence = this.journalAccepted;
    // Session-only hosts have no journal writer. Store/history own the live
    // document; retaining an unwritable second copy of every commit leaks memory.
    // An available but failing database still keeps every pending record below.
    if (this.database) {
      const previous = this.pendingRecords.at(-1);
      const merged = previous ? mergePendingJournalRecords(previous, next) : undefined;
      if (merged) {
        this.pendingRecords[this.pendingRecords.length - 1] = { ...merged, persistenceSequence: next.persistenceSequence };
      } else {
        this.pendingRecords.push(next);
      }
    }
    if (next.forward.some((patch) => patch.domain === 'document')) {
      this.autosaveDirty = true;
      this.scheduleAutomaticSaveRequest();
    }
    this.setStatus({ ...this.status, state: this.database ? 'pending' : 'memory-only', error: undefined });
    if (!this.database) return;
    if (this.journalTimer) clearTimeout(this.journalTimer);
    this.journalTimer = setTimeout(() => void this.flush(), 320);
  }

  /** Wait for all records admitted before this call, including an already active flush. */
  async barrier(): Promise<{version:1;mode:'journal'|'session';revision:number;restoresSession:boolean}> {
    const target=this.journalAccepted;
    if(!this.database)return {version:1,mode:'session',revision:target,restoresSession:false};
    while(this.journalDurable<target){
      await this.flushJournal(false);
      await this.ioTail;
      if(this.status.state==='error')throw new Error(this.status.error??'Recovery journal failed');
      if(this.journalDurable<target&&this.pendingRecords.length===0)throw new Error('Recovery journal acknowledgement is incomplete');
    }
    return {version:1,mode:'journal',revision:target,restoresSession:this.restoresSession};
  }

  async flush(): Promise<void> {
    await this.flushJournal(true);
  }

  async checkpoint(): Promise<void> {
    this.clearCheckpointDeadline();
    await this.flushJournal(false);
    if (!this.database) return;
    if (this.checkpointTask) {
      this.checkpointTask.cancel();
      try {
        await this.checkpointTask.result;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
      }
      this.checkpointTask = undefined;
    }
    await this.writeCheckpointNow(this.database);
  }

  private flushJournal(allowAutomaticCheckpoint:boolean):Promise<void> {
    const next=this.journalFlushTail.then(()=>this.flushJournalBatch(allowAutomaticCheckpoint));
    this.journalFlushTail=next.catch(()=>undefined);return next;
  }

  private async flushJournalBatch(allowAutomaticCheckpoint: boolean): Promise<void> {
    if (!this.database || this.pendingRecords.length === 0) return;
    if (this.journalTimer) clearTimeout(this.journalTimer);
    this.journalTimer = undefined;
    const records = this.pendingRecords;
    const through = this.journalAccepted;
    this.pendingRecords = [];
    this.setStatus({ ...this.status, state: 'saving', error: undefined });
    try {
      await this.queueIO(() => writeJournal(this.database!, records));
      this.journalDurable = Math.max(this.journalDurable, through);
      const savedAt = Date.now();
      const journalEntries = this.status.journalEntries + records.length;
      this.setStatus({ ...this.status, state: 'saved', lastSavedAt: savedAt, journalEntries, error: undefined });
      if (allowAutomaticCheckpoint && isAutosaveCheckpointDue(
        this.status.checkpointAt,
        savedAt,
        RECOVERY_CHECKPOINT_INTERVAL_MS,
      )) {
        // A queued checkpoint may need the slots held by callers of barrier().
        // The journal is already durable; never pin its lane to that queued task.
        void this.scheduleCheckpoint().catch((error) => {
          this.diagnostics.record('error', 'core.persistence', 'Automatic recovery checkpoint failed', error);
        });
      } else if (allowAutomaticCheckpoint) {
        this.scheduleCheckpointDeadline();
      }
    } catch (error) {
      this.pendingRecords.unshift(...records);
      const message = error instanceof Error ? error.message : String(error);
      this.setStatus({ ...this.status, state: 'error', error: message });
      this.diagnostics.record('error', 'core.persistence', 'Autosave journal failed', error);
    }
  }

  async createRecoveryPoint(label: string): Promise<RecoveryPointSummary> {
    await this.flushJournal(false);
    const snapshot = await this.buildPersistedApplication();
    const summary: RecoveryPointSummary = {
      id: `recovery:${snapshot.savedAt}:${Math.random().toString(36).slice(2)}`,
      label: label.trim().slice(0, 80) || '手动恢复点',
      createdAt: snapshot.savedAt,
      documentRevision: snapshot.store.document.revision,
      recordCount: Object.values(snapshot.store.document.namespaces)
        .reduce((total, namespace) => total + Object.keys(namespace).length, 0),
    };
    if (this.database) {
      const prepared = await this.prepareCheckpoint(snapshot);
      validateExternalizedCheckpoint(prepared.checkpoint);
      const recoveryPoints = await this.queueIO(async () => {
        await writeRecoveryPoint(
          this.database!,
          summary,
          prepared.checkpoint,
          this.persistedContentChunkIds,
        );
        await pruneRecovery(this.database!, RECOVERY_LIMIT, this.recoveryRetentionLimit);
        await collectContentChunkGarbage(this.database!, this.persistedContentChunkIds, this.recordPolicies);
        return countRecoveryRecords(this.database!);
      });
      this.setStatus({ ...this.status, recoveryPoints });
    }
    return summary;
  }

  async listRecoveryPoints(): Promise<RecoveryPointSummary[]> {
    if (!this.database) return [];
    await this.ioTail;
    return (await readAll<RecoveryPointRecord>(this.database, 'recovery'))
      .map((record) => record.summary)
      .sort((left, right) => right.createdAt - left.createdAt);
  }

  async recoveryCatalog(request: RecoveryCatalogRequest = {}): Promise<RecoveryCatalog> {
    await this.ioTail;
    const listedAt = Date.now();
    if (!this.database) return { points: [], totalCount: 0, listedAt, retentionLimit: null };
    const page = await readRecoveryCatalog(this.database, request.before);
    return { ...page, listedAt, retentionLimit: this.recoveryRetentionLimit };
  }

  async deleteRecoveryPoints(request: RecoveryDeleteRequest): Promise<RecoveryMaintenanceResult> {
    if (!this.database) throw new Error('当前浏览器不支持本地恢复副本管理');
    // Persist the current document and undo history before releasing any old copy.
    await this.checkpoint();
    const database = this.database;
    const removedPoints = await this.queueIO(async () => {
      const removed = await removeRecoveryRecords(database, request);
      await collectContentChunkGarbage(database, this.persistedContentChunkIds, this.recordPolicies);
      return removed;
    });
    return this.recoveryMaintenanceResult(removedPoints);
  }

  async setRecoveryRetention(limit: number | null): Promise<RecoveryMaintenanceResult> {
    return this.updateRecoveryPreferences(limit);
  }

  persistencePreferences(): PersistencePreferences {
    return { schemaVersion: 1, autosaveIntervalMs: this.autosaveIntervalMs, recoveryRetentionLimit: this.recoveryRetentionLimit };
  }

  async applyPersistencePreferences(preferences: PersistencePreferences): Promise<PersistencePreferences> {
    if (!isPersistencePreferences(preferences)) throw new Error('个人保存设置格式无效');
    if (preferences.recoveryRetentionLimit === this.recoveryRetentionLimit) {
      await this.setAutosaveInterval(preferences.autosaveIntervalMs);
      return this.persistencePreferences();
    }
    await this.updateRecoveryPreferences(preferences.recoveryRetentionLimit, preferences.autosaveIntervalMs);
    this.autosaveIntervalMs = preferences.autosaveIntervalMs;
    this.setStatus({ ...this.status });
    this.clearAutomaticSaveRequest();
    this.scheduleAutomaticSaveRequest();
    return this.persistencePreferences();
  }

  private async updateRecoveryPreferences(limit: number | null, intervalMs?: number): Promise<RecoveryMaintenanceResult> {
    if (!this.database) throw new Error('当前浏览器不支持本地恢复副本管理');
    await this.checkpoint();
    const database = this.database;
    const removedPoints = await this.queueIO(async () => {
      const summaries = await readRecoverySummaries(database);
      const expired = limit === null ? [] : summaries.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id)).slice(limit);
      // The preference and immediate deletion either commit together or both remain unchanged.
      await database.write([
        {store: 'meta', type: 'put', key: RECOVERY_RETENTION_META_KEY, value: limit},
        ...(intervalMs === undefined ? [] : [{store: 'meta' as const, type: 'put' as const, key: AUTOSAVE_INTERVAL_META_KEY, value: intervalMs}]),
        ...expired.map(summary => ({store: 'recovery' as const, type: 'delete' as const, key: summary.id})),
      ]);
      this.recoveryRetentionLimit = limit;
      try { await collectContentChunkGarbage(database, this.persistedContentChunkIds, this.recordPolicies); }
      catch (error) { this.diagnostics.record('warn', 'core.persistence', 'Recovery preference saved; unused chunk cleanup will retry later', error); }
      return expired.length;
    });
    return this.recoveryMaintenanceResult(removedPoints);
  }

  private async recoveryMaintenanceResult(removedPoints: number): Promise<RecoveryMaintenanceResult> {
    const usage = await this.localStorageUsage();
    const remainingPoints = usage.categories.find((category) => category.id === 'recovery')?.records ?? 0;
    this.setStatus({ ...this.status, recoveryPoints: remainingPoints });
    return { removedPoints, remainingPoints, usage };
  }

  async localStorageUsage(): Promise<LocalStorageUsage> {
    await this.ioTail;
    const labels: Record<string,string> = { snapshots:'当前本地书籍与撤销历史',journal:'未合并编辑记录',recovery:'恢复副本',contentChunks:'书籍正文及恢复引用',personalAssets:'个人资源与待上传标记',meta:'个人设置与文件授权' };
    const categories: LocalStorageUsage['categories'] = [];
    if(this.database)for(const [id,label] of Object.entries(labels)){
      const summary=await measureStore(this.database,id);
      categories.push({id,label,...summary});
    }
    let estimate: StorageEstimate|undefined;
    try{estimate=await globalThis.navigator?.storage?.estimate();}catch{/* Estimates are best effort. */}
    return {measuredAt:Date.now(),categories,originUsedBytes:estimate?.usage,originQuotaBytes:estimate?.quota,
      lastCleanupAt:this.database?await readValue<number>(this.database,'meta','last-safe-cleanup'):undefined};
  }

  async confirmBackup(documentRevision:number):Promise<{confirmed:boolean}>{
    if(documentRevision!==this.store.getDomainRevision('document')||!this.database)return {confirmed:false};
    const latest=await readValue<ExternalizedApplication>(this.database,'snapshots','latest');
    if(!latest)return {confirmed:false};
    const fingerprint=storedDocumentFingerprint(latest);
    await this.queueIO(async()=>{
      const records=await readAll<RecoveryPointRecord>(this.database!,'recovery');
      for(const record of records)if(latest.application.store.document.revision===documentRevision&&storedDocumentFingerprint(record.snapshot)===fingerprint){
        await writeValue(this.database!,'recovery',record.summary.id,{...record,backedUp:true});
      }
      await writeValue(this.database!,'meta','last-confirmed-backup',{documentRevision,confirmedAt:Date.now()});
    });
    return {confirmed:true};
  }

  async cleanupLocalStorage(includeBackedUpRecovery=false):Promise<LocalCleanupResult>{
    // Flush only the journal: cleanup must not replace the user's recovery point.
    await this.flushJournal(false);
    let removedRecords=0;
    if(this.database)await this.queueIO(async()=>{
      const records=(await readAll<RecoveryPointRecord>(this.database!,'recovery')).sort((a,b)=>b.summary.createdAt-a.summary.createdAt);
      const seen=new Set<string>();
      for(const record of records){
        const key=storedDocumentFingerprint(record.snapshot);
        if(includeBackedUpRecovery&&record.backedUp&&seen.has(key)){
          await deleteValue(this.database!,'recovery',record.summary.id);removedRecords++;
        }else seen.add(key);
      }
      const before=this.persistedContentChunkIds.size;
      await collectContentChunkGarbage(this.database!,this.persistedContentChunkIds,this.recordPolicies);
      removedRecords+=before-this.persistedContentChunkIds.size;
      await writeValue(this.database!,'meta','last-safe-cleanup',Date.now());
    });
    return {removedRecords,usage:await this.localStorageUsage()};
  }

  async readRecoveryPoint(id: string): Promise<PersistedApplication> {
    if (!this.database) throw new Error('当前浏览器不支持本地恢复点');
    await this.ioTail;
    const record = await readValue<RecoveryPointRecord>(this.database, 'recovery', id);
    if (!record) throw new Error('恢复点已经不存在');
    const application = await hydrateStoredApplication(this.database, record.snapshot);
    this.workspacePersistence.scrubStore(application.store);
    return application;
  }

  async setAutosaveInterval(intervalMs: number): Promise<PersistenceStatus> {
    if (!isAutosaveInterval(intervalMs)) throw new Error('不支持的自动保存间隔');
    if (this.database) await writeValue(this.database, 'meta', AUTOSAVE_INTERVAL_META_KEY, intervalMs);
    this.autosaveIntervalMs = intervalMs;
    this.setStatus({ ...this.status });
    this.clearAutomaticSaveRequest();
    this.scheduleAutomaticSaveRequest();
    return this.snapshot();
  }

  async readPersonalPreference<TValue = unknown>(key: string): Promise<TValue | undefined> {
    const storageKey = personalPreferenceKey(key);
    if (!this.database) {
      const value = this.memoryPreferences.get(storageKey);
      return value === undefined ? undefined : structuredClone(value) as TValue;
    }
    await this.ioTail;
    const value = await readValue<TValue>(this.database, 'meta', storageKey);
    return value === undefined ? undefined : structuredClone(value);
  }

  async writePersonalPreference(key: string, value: unknown): Promise<void> {
    const storageKey = personalPreferenceKey(key);
    const cloned = validatePersonalPreferenceValue(value);
    this.memoryPreferences.set(storageKey, cloned);
    if (this.database) {
      await this.queueIO(() => writeValue(this.database!, 'meta', storageKey, cloned));
    }
  }

  async readPersonalTextAsset(key: string): Promise<PersonalTextAssetRecord | undefined> {
    const storageKey = personalAssetKey(key);
    if (!this.database) {
      const value = this.memoryPersonalAssets.get(storageKey);
      return value ? { ...value } : undefined;
    }
    await this.ioTail;
    const value = await readValue<unknown>(this.database, 'personalAssets', storageKey);
    return isPersonalTextAssetRecord(value) ? { ...value } : undefined;
  }

  async writePersonalTextAsset(key: string, value: PersonalTextAssetRecord): Promise<void> {
    const storageKey = personalAssetKey(key);
    const validated = validatePersonalTextAsset(value);
    this.memoryPersonalAssets.set(storageKey, validated);
    if (this.database) {
      await this.queueIO(() => writeValue(this.database!, 'personalAssets', storageKey, validated));
    }
  }

  private async scheduleCheckpoint(): Promise<void> {
    if (!this.database) return;
    if (this.checkpointTask) return this.checkpointTask.result;
    this.clearCheckpointDeadline();
    const database = this.database;
    const task = this.tasks.schedule<void>('core.persistence', {
      category: 'persistence-checkpoint',
      label: '正在更新本机恢复副本',
      priority: 30,
      timeoutMs: 5 * 60_000,
      noticeAfterMs: 0,
      estimatedCost: Math.max(1, this.store.summary()
        .reduce((total, domain) => total + domain.recordCount, 0)),
      run: async (signal, report) => {
        report(0.05);
        await yieldToMainThread();
        await this.writeCheckpointNow(database, signal, report);
        const snapshot = this.snapshot();
        this.onAutomaticCheckpoint?.({
          savedAt: snapshot.checkpointAt ?? Date.now(),
          documentRevision: this.store.getDomainRevision('document'),
        });
      },
    });
    this.checkpointTask = task;
    try {
      await task.result;
    } finally {
      if (this.checkpointTask === task) this.checkpointTask = undefined;
    }
  }

  private writeCheckpointNow(
    database: PersistenceStoreV1,
    signal?: AbortSignal,
    report: (progress: number) => void = () => undefined,
  ): Promise<void> {
    // Acquire the journal lane only when the checkpoint actually starts. Keep
    // snapshot capture and journal clearing together, so newer journal writes
    // cannot be erased by an older snapshot.
    const next = this.journalFlushTail.then(() => this.writeCheckpointSnapshot(database, signal, report));
    this.journalFlushTail = next.catch(() => undefined);
    return next;
  }

  private async writeCheckpointSnapshot(
    database: PersistenceStoreV1,
    signal?: AbortSignal,
    report: (progress: number) => void = () => undefined,
  ): Promise<void> {
    const monitor = new CheckpointPerformanceMonitor();
    const prepareStarted = performanceNow();
    let usedWorker = false;
    let performanceSnapshot;
    if (signal) throwIfAborted(signal);
    try {
      const persisted = await this.buildPersistedApplication(signal);
      report(0.25);
      this.setStatus({ ...this.status, state: 'saving', error: undefined });
      const synchronousPhaseStarted = performanceNow();
      const prepared = await this.prepareCheckpoint(persisted, signal);
      usedWorker = prepared.usedWorker;
      if (!usedWorker) monitor.recordSynchronousPhase(performanceNow() - synchronousPhaseStarted);
      const externalized = prepared.checkpoint;
      validateExternalizedCheckpoint(externalized);
      report(0.55);
      const recoveryPoints = await this.queueIO(async () => {
        await writeCheckpoint(database, externalized, this.persistedContentChunkIds, signal);
        await pruneRecovery(database, RECOVERY_LIMIT, this.recoveryRetentionLimit);
        await collectContentChunkGarbage(database, this.persistedContentChunkIds, this.recordPolicies);
        return countRecoveryRecords(database);
      });
      performanceSnapshot = monitor.finish(performanceNow() - prepareStarted, usedWorker);
      report(1);
      this.setStatus({
        ...this.status,
        state: 'saved',
        lastSavedAt: persisted.savedAt,
        checkpointAt: persisted.savedAt,
        journalEntries: 0,
        recoveryPoints,
        checkpointPerformance: performanceSnapshot,
        error: undefined,
      });
      if (performanceSnapshot.longestMainThreadBlockMs >= CHECKPOINT_MAIN_THREAD_WARNING_MS) {
        this.diagnostics.record('warn', 'core.persistence', 'Checkpoint caused a long main-thread block', {
          durationMs: performanceSnapshot.durationMs,
          prepareMs: performanceSnapshot.prepareMs,
          longestMainThreadBlockMs: performanceSnapshot.longestMainThreadBlockMs,
          usedWorker: performanceSnapshot.usedWorker,
        });
      }
      this.clearCheckpointDeadline();
    } catch (error) {
      performanceSnapshot ??= monitor.finish(performanceNow() - prepareStarted, usedWorker);
      const message = error instanceof Error ? error.message : String(error);
      this.setStatus({ ...this.status, state: 'error', checkpointPerformance: performanceSnapshot, error: message });
      this.diagnostics.record('error', 'core.persistence', 'Checkpoint failed', error);
      throw error;
    }
  }

  private async prepareCheckpoint(
    persisted: PersistedApplication,
    signal?: AbortSignal,
  ): Promise<{ checkpoint: ExternalizedCheckpoint; usedWorker: boolean }> {
    // Externalize immutable chunk values before crossing the worker boundary.
    // The worker receives only the structural snapshot, so message cloning
    // never duplicates every large正文 string on the way in and out.
    const externalized = externalizeCheckpointRecords(persisted, this.recordPolicies);
    if (!this.workers?.isAvailable()) {
      return { checkpoint: externalized, usedWorker: false };
    }
    try {
      const stored = await this.workers.run<ExternalizedApplication>(
        'core.persistence',
        PERSISTENCE_PREPARE_CHECKPOINT_JOB,
        externalized.stored,
        signal,
      );
      const checkpoint = { stored, chunks: externalized.chunks };
      validateExternalizedCheckpoint(checkpoint);
      return { checkpoint, usedWorker: true };
    } catch (error) {
      if (error instanceof WorkerUnavailableError) {
        return { checkpoint: externalized, usedWorker: false };
      }
      throw error;
    }
  }

  private queueIO<TResult>(operation: () => Promise<TResult>): Promise<TResult> {
    const result = this.ioTail.then(operation, operation);
    this.ioTail = result.then(() => undefined, () => undefined);
    return result;
  }

  private async buildPersistedApplication(signal?: AbortSignal): Promise<PersistedApplication> {
    const savedAt = Date.now();
    const through = this.journalAccepted;
    const preserved = new Set(this.recordPolicies.map(policy => policy.namespace));
    const storePromise = this.store.snapshotAsync(signal, { preserveImmutableNamespaces: preserved });
    const historyPromise = this.history.exportAsync(signal, { preserveImmutableNamespaces: preserved,shareValues:true });
    const [store, history] = await Promise.all([storePromise, historyPromise]);
    // snapshotAsync/exportAsync already return private deep clones. Scrub them
    // in place so a checkpoint does not clone every large immutable chunk and
    // historical patch for a second time before worker preparation.
    this.workspacePersistence.scrubStore(store);
    return {
      formatVersion: 1,
      savedAt,
        journalPosition: { version: 1, through },
      store,
      history,
      projectPlugins: structuredClone(this.projectPlugins),
    };
  }

  private setStatus(status: PersistenceStatusInput): void {
    this.status = { ...status, autosaveIntervalMs: this.autosaveIntervalMs };
    for (const listener of this.listeners) listener();
  }

  private scheduleCheckpointDeadline(): void {
    this.clearCheckpointDeadline();
    if (!this.database || this.status.journalEntries <= 0) return;
    const checkpointAt = this.status.checkpointAt ?? Date.now();
    const delay = Math.max(0, checkpointAt + RECOVERY_CHECKPOINT_INTERVAL_MS - Date.now());
    this.checkpointTimer = setTimeout(() => {
      this.checkpointTimer = undefined;
      void this.scheduleCheckpoint().catch((error) => {
        this.diagnostics.record('error', 'core.persistence', 'Scheduled autosave checkpoint failed', error);
      });
    }, delay);
  }

  private clearCheckpointDeadline(): void {
    if (!this.checkpointTimer) return;
    clearTimeout(this.checkpointTimer);
    this.checkpointTimer = undefined;
  }

  private scheduleAutomaticSaveRequest(): void {
    if (!this.autosaveDirty || this.autosaveIntervalMs === AUTOSAVE_DISABLED_INTERVAL_MS) return;
    if (this.autosaveTimer) {
      if (this.autosaveIntervalMs !== AUTOSAVE_REALTIME_INTERVAL_MS) return;
      clearTimeout(this.autosaveTimer);
    }
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = undefined;
      if (!this.autosaveDirty || this.autosaveIntervalMs === AUTOSAVE_DISABLED_INTERVAL_MS) return;
      this.autosaveDirty = false;
      this.onAutomaticSaveRequest?.({
        requestedAt: Date.now(),
        documentRevision: this.store.getDomainRevision('document'),
      });
    }, this.autosaveIntervalMs);
    (this.autosaveTimer as ReturnType<typeof setTimeout> & { unref?: () => void }).unref?.();
  }

  private clearAutomaticSaveRequest(): void {
    if (!this.autosaveTimer) return;
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = undefined;
  }
}

export function mergePendingJournalRecords(
  previous: TransactionCommitRecord,
  next: TransactionCommitRecord,
): TransactionCommitRecord | undefined {
  if (previous.historyAction !== 'record' || next.historyAction !== 'record' ||
    !canMergePatchEntries(previous, next)) return undefined;
  const compacted = composePatchPairs(
    previous.forward,
    previous.inverse,
    next.forward,
    next.inverse,
  );
  return {
    ...previous,
    label: next.label,
    timestamp: next.timestamp,
    forward: compacted.forward,
    inverse: compacted.inverse,
  };
}

function isAutosaveInterval(value: unknown): value is number {
  return typeof value === 'number' && AUTOSAVE_INTERVAL_OPTIONS.includes(
    value as (typeof AUTOSAVE_INTERVAL_OPTIONS)[number],
  );
}

export function isAutosaveCheckpointDue(
  checkpointAt: number | undefined,
  now: number,
  intervalMs: number,
): boolean {
  return checkpointAt === undefined || now - checkpointAt >= intervalMs;
}

function personalPreferenceKey(key: string): string {
  const normalized = key.trim();
  if (!/^[a-z0-9][a-z0-9._:@/-]{0,127}$/iu.test(normalized)) {
    throw new Error('个人偏好键不正确');
  }
  return `${PERSONAL_PREFERENCE_PREFIX}${normalized}`;
}

function personalAssetKey(key: string): string {
  const normalized = key.trim();
  if (!/^[a-z0-9][a-z0-9._:@/-]{0,127}$/iu.test(normalized)) {
    throw new Error('个人资源键不正确');
  }
  return `${PERSONAL_ASSET_PREFIX}${normalized}`;
}

function isPersonalTextAssetRecord(value: unknown): value is PersonalTextAssetRecord {
  return typeof value === 'object' && value !== null &&
    (value as { schemaVersion?: unknown }).schemaVersion === 1 &&
    typeof (value as { text?: unknown }).text === 'string' &&
    (value as { text: string }).text.length <= MAX_PERSONAL_TEXT_ASSET_LENGTH &&
    ((value as { fileName?: unknown }).fileName === undefined ||
      typeof (value as { fileName?: unknown }).fileName === 'string') &&
    typeof (value as { updatedAt?: unknown }).updatedAt === 'number' &&
    Number.isFinite((value as { updatedAt: number }).updatedAt);
}

function validatePersonalTextAsset(value: PersonalTextAssetRecord): PersonalTextAssetRecord {
  if (!isPersonalTextAssetRecord(value)) {
    throw new Error('个人文本资源不正确或超过 16 MiB 安全上限');
  }
  if (value.fileName && value.fileName.length > 240) throw new Error('个人文本资源文件名过长');
  return { ...value };
}

function validatePersonalPreferenceValue(value: unknown): unknown {
  if (value === undefined) throw new Error('个人偏好值不能是 undefined');
  const cloned = structuredClone(value);
  const serialized = JSON.stringify(cloned);
  if (serialized === undefined || serialized.length > 256 * 1024) {
    throw new Error('个人偏好数据超过 256 KB 上限');
  }
  return cloned;
}

function performanceNow(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

export function replayApplication(
  baseline: PersistedApplication,
  records: TransactionCommitRecord[],
): PersistedApplication {
  validateJournalMetadata(baseline, records);
  const cleanBaseline = baseline;
  const cleanRecords: readonly StoredJournalRecord[] = records;
  const store = structuredClone(cleanBaseline.store);
  const history = new HistoryService(2400);
  history.import(cleanBaseline.history);
  let savedAt = cleanBaseline.savedAt;
  for (const record of [...cleanRecords].sort(
    (left, right) => left.persistenceSequence !== undefined && right.persistenceSequence !== undefined
      ? left.persistenceSequence - right.persistenceSequence
      : left.persistenceSequence !== undefined ? 1 : right.persistenceSequence !== undefined ? -1
      : left.timestamp - right.timestamp || left.id.localeCompare(right.id),
  )) {
    applySnapshotPatches(store, record.forward);
    if (record.historyAction === 'record') {
      history.record({
        id: record.id,
        label: record.label,
        timestamp: record.timestamp,
        forward: record.forward,
        inverse: record.inverse,
        mergeKey: record.mergeKey,
        mergeWindowMs: record.mergeWindowMs,
      });
    } else if (record.historyAction === 'undo') history.markUndone();
    else if (record.historyAction === 'redo') history.markRedone();
    savedAt = Math.max(savedAt, record.timestamp);
  }
  return { ...structuredClone(cleanBaseline), savedAt, store, history: history.export() };
}

function validateJournalMetadata(baseline: PersistedApplication, records: readonly StoredJournalRecord[]): void {
  const position = baseline.journalPosition;
  if (position !== undefined && (position?.version !== 1 || !Number.isSafeInteger(position.through) || position.through < 0)) {
    throw new Error('Unsupported local journal position');
  }
  const seen = new Set<number>();
  for (const record of records) if (record.persistenceSequence !== undefined) {
    if (!Number.isSafeInteger(record.persistenceSequence) || record.persistenceSequence < 1 || seen.has(record.persistenceSequence)) {
      throw new Error('Invalid local journal sequence');
    }
    seen.add(record.persistenceSequence);
  }
}

async function hydrateStoredApplication(
  database: PersistenceStoreV1,
  stored: ExternalizedApplication,
): Promise<PersistedApplication> {
  validateExternalizedApplication(stored);
  const chunks = new Map<string, unknown>();
  for (const key of checkpointRecordIds(stored)) {
    const value = await database.read('contentChunks', key);
    if (value !== undefined) chunks.set(key, value);
  }
  return hydrateCheckpointRecords(stored, chunks);
}

function applySnapshotPatches(snapshot: StoreSnapshot, patches: PatchOperation[]): void {
  const touched = new Set<'document' | 'workspace'>();
  for (const patch of patches) {
    const domain = snapshot[patch.domain];
    const namespace = domain.namespaces[patch.namespace] ?? {};
    domain.namespaces[patch.namespace] = namespace;
    if (patch.op === 'set') namespace[patch.key] = structuredClone(patch.value);
    else delete namespace[patch.key];
    touched.add(patch.domain);
  }
  for (const domain of touched) snapshot[domain].revision += 1;
}

function readValue<T>(database: PersistenceStoreV1, storeName: PersistenceStoreName, key: PersistenceKey): Promise<T | undefined> { return database.read<T>(storeName, key); }

function readAll<T>(database: PersistenceStoreV1, storeName: PersistenceStoreName): Promise<T[]> { return database.all<T>(storeName); }

function readAllKeys(database: PersistenceStoreV1, storeName: PersistenceStoreName): Promise<PersistenceKey[]> { return database.keys(storeName); }

function writeValue(database: PersistenceStoreV1, storeName: PersistenceStoreName, key: PersistenceKey, value: unknown): Promise<void> {
  return database.write([{store: storeName, type: 'put', key, value}]);
}

function writeJournal(database: PersistenceStoreV1, records: TransactionCommitRecord[]): Promise<void> {
  return database.write(records.map(value => ({store: 'journal', type: 'put', key: value.id, value})));
}

async function writeCheckpoint(database: PersistenceStoreV1, checkpoint: ExternalizedCheckpoint, persistedChunkIds: Set<string>, signal?: AbortSignal): Promise<void> {
  const fresh = [...checkpoint.chunks].filter(([id]) => !persistedChunkIds.has(id));
  await database.write([
    ...fresh.map(([key, value]): PersistenceWrite => ({store: 'contentChunks', type: 'put', key, value})),
    {store: 'snapshots', type: 'put', key: 'latest', value: checkpoint.stored},
    {store: 'journal', type: 'clear'},
  ], signal);
  for (const [id] of fresh) persistedChunkIds.add(id);
}

function clearPreviousSession(database: PersistenceStoreV1): Promise<void> {
  return database.write((['snapshots','journal','recovery','contentChunks'] as const).map(store => ({store, type: 'clear'})));
}

async function writeRecoveryPoint(database: PersistenceStoreV1, summary: RecoveryPointSummary, checkpoint: ExternalizedCheckpoint, persistedChunkIds: Set<string>): Promise<void> {
  const fresh = [...checkpoint.chunks].filter(([id]) => !persistedChunkIds.has(id));
  await database.write([
    ...fresh.map(([key, value]): PersistenceWrite => ({store: 'contentChunks', type: 'put', key, value})),
    {store: 'recovery', type: 'put', key: summary.id, value: {summary, snapshot: checkpoint.stored} satisfies RecoveryPointRecord},
  ]);
  for (const [id] of fresh) persistedChunkIds.add(id);
}

async function collectContentChunkGarbage(
  database: PersistenceStoreV1,
  persistedChunkIds: Set<string>,
  policies: readonly CheckpointRecordPolicy[],
): Promise<void> {
  const [latest, recovery, journal] = await Promise.all([
    readValue<ExternalizedApplication>(database, 'snapshots', 'latest'),
    readAll<RecoveryPointRecord>(database, 'recovery'),
    readAll<TransactionCommitRecord>(database,'journal'),
  ]);
  const retained = new Set<string>();
  if (latest) {
    validateExternalizedApplication(latest);
    for (const id of checkpointRecordIds(latest)) retained.add(id);
  }
  for (const record of recovery) {
    validateExternalizedApplication(record.snapshot);
    for (const id of checkpointRecordIds(record.snapshot)) retained.add(id);
  }
  const namespaces = new Set(policies.map(policy => policy.namespace));
  for (const stored of [latest, ...recovery.map(record => record.snapshot)]) {
    if (stored) {
      for (const group of stored.recordGroups) namespaces.add(group.namespace);
    }
  }
  for (const record of journal) for (const patch of [...record.forward, ...record.inverse]) {
    if (patch.domain !== 'document' || patch.op !== 'set' || !namespaces.has(patch.namespace)) continue;
    retained.add(checkpointRecordKey(patch.namespace, patch.key));
    const reference = checkpointPatchReference(patch.value);
    if (reference !== undefined) retained.add(reference);
  }
  const expired = [...persistedChunkIds].filter((id) => !retained.has(id));
  if (expired.length === 0) return;
  await database.write(expired.map(key => ({store: 'contentChunks', type: 'delete', key})));
  for (const id of expired) persistedChunkIds.delete(id);
}

async function pruneRecovery(database: PersistenceStoreV1, limit: number, retentionLimit: number | null): Promise<number> {
  if (retentionLimit !== null) {
    const summaries = await readRecoverySummaries(database);
    const ids = summaries.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
      .slice(retentionLimit).map((summary) => summary.id);
    return ids.length ? removeRecoveryRecords(database, { ids }) : 0;
  }
  const records = (await readAll<RecoveryPointRecord>(database, 'recovery'))
    .sort((left, right) => right.summary.createdAt - left.summary.createdAt);
  // Unique drafts and manually named recovery points are never aged out by
  // count alone. Only already-backed-up, exact duplicate documents qualify.
  const seen=new Set<string>();
  const expired = records.filter((record,index)=>{
    const key=storedDocumentFingerprint(record.snapshot);
    const eligible=index>=limit&&record.backedUp&&seen.has(key);
    seen.add(key);return eligible;
  });
  if (expired.length === 0) return 0;
  await database.write(expired.map(record => ({store: 'recovery', type: 'delete', key: record.summary.id})));
  return expired.length;
}

function countRecoveryRecords(database: PersistenceStoreV1): Promise<number> { return database.count('recovery'); }

/** Iterate one stored copy at a time; never hydrate or accumulate historical正文. */
async function readRecoverySummaries(database: PersistenceStoreV1): Promise<RecoveryPointSummary[]> {
  const summaries: RecoveryPointSummary[] = [];
  await database.scan<RecoveryPointRecord>('recovery', record => { summaries.push(record.summary); });
  return summaries;
}

async function readRecoveryCatalog(database: PersistenceStoreV1, before?: string): Promise<Pick<RecoveryCatalog, 'points' | 'nextCursor' | 'totalCount'>> {
  const points: RecoveryCatalog['points'] = [];
  let nextCursor: string | undefined;
  const totalCount = await database.count('recovery');
  await database.scan<RecoveryPointRecord>('recovery', record => {
    if (points.length === 30) { nextCursor = points.at(-1)!.id; return false; }
    points.push({...record.summary, storedBytes: new TextEncoder().encode(JSON.stringify(record)).length});
  }, {before, reverse: true});
  return {points, nextCursor, totalCount};
}

function removeRecoveryRecords(database: PersistenceStoreV1, selection: RecoveryDeleteRequest): Promise<number> {
  const ids = selection.ids === undefined ? undefined : new Set(selection.ids);
  return database.removeWhere<RecoveryPointRecord>('recovery', (record, key) => ids ? ids.has(String(key)) : record.summary.createdAt <= selection.through!);
}

function storedDocumentFingerprint(value:ExternalizedApplication):string{
  validateExternalizedApplication(value);
  return JSON.stringify([value.application.store.document,
    value.recordGroups.flatMap(group => group.activeRecordIds.map(key => checkpointRecordKey(group.namespace, key))).sort()]);
}

function deleteValue(database: PersistenceStoreV1, store: PersistenceStoreName, key: PersistenceKey): Promise<void> { return database.write([{store, type: 'delete', key}]); }

async function measureStore(database: PersistenceStoreV1, name: string): Promise<{bytes:number;records:number}> {
  let bytes=0,records=0;
  await database.scan(name as PersistenceStoreName, value => {
    records++;
    try { bytes+=new TextEncoder().encode(JSON.stringify(value)??'').length; } catch { /* Opaque native grants have no portable byte size. */ }
  });
  return {bytes,records};
}

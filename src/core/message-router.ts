import {
  createId,
  type CommandRegistration,
  type MessageEnvelope,
  type QueryRegistration,
} from './contracts.ts';
import { DiagnosticsService } from './diagnostics.ts';
import { TransactionManager } from './transaction-manager.ts';
import { OPERATION_LOG_STAGE, OPERATION_LOG_STAGE_V2, type OperationStagePolicyV1 } from '../protocols/operation-log.ts';
import { isCommandOperationLog } from '../protocols/operation-log-validation.ts';
import { operationFailure, type OperationLog } from './operation-log.ts';
import type { TransactionCommitRecord } from '../protocols/state.ts';

interface OwnedCommand extends CommandRegistration {
  owner: string;
}

interface OwnedQuery extends QueryRegistration {
  owner: string;
}

interface OwnedListener {
  owner: string;
  listener: (envelope: MessageEnvelope) => void | Promise<void>;
  active: boolean;
}

interface MessageParent {
  id: string;
  correlationId: string;
  depth: number;
}

const MAX_MESSAGE_DEPTH = 48;
const MAX_PENDING_COMMANDS = 2048;

export class MessageRouter {
  private readonly commands = new Map<string, OwnedCommand>();
  private readonly queries = new Map<string, OwnedQuery>();
  private readonly events = new Map<string, Set<OwnedListener>>();
  private readonly signals = new Map<string, Set<OwnedListener>>();
  private readonly pendingSignals = new Map<string, MessageEnvelope>();
  private readonly eventTails = new Map<string, Promise<void>>();
  private commandTail: Promise<unknown> = Promise.resolve();
  private pendingCommands = 0;
  private readonly executingCommandIds = new Map<string, number>();
  private readonly lineage = new Map<string, MessageEnvelope>();
  private readonly commandListeners = new Set<() => void>();
  private commandVersion = 0;
  private signalScheduled = false;
  private admission: (owner: string) => boolean = (owner) => owner.startsWith('core');
  private readonly transactions: TransactionManager;
  private readonly diagnostics: DiagnosticsService;
  private readonly operationLog?: OperationLog;

  constructor(transactions: TransactionManager, diagnostics: DiagnosticsService, operationLog?: OperationLog) {
    this.transactions = transactions;
    this.diagnostics = diagnostics;
    this.operationLog = operationLog;
    this.transactions.setEventPublisher((type, payload, source, causationId) =>
      this.publishEvent(type, payload, source, causationId),
    );
  }

  setAdmissionChecker(checker: (owner: string) => boolean): void {
    this.admission = checker;
  }

  setPatchAuthorizer(authorize: Parameters<TransactionManager['setPatchAuthorizer']>[0]): void {
    this.transactions.setPatchAuthorizer(authorize);
  }

  registerCommand<TPayload = unknown, TResult = unknown>(
    owner: string,
    registration: CommandRegistration<TPayload, TResult>,
  ): () => void {
    if (this.commands.has(registration.type)) throw new Error(`Command already registered: ${registration.type}`);
    if(registration.prepare&&(registration.prepare.version!==1||typeof registration.prepare.run!=='function'))throw new Error('Invalid command preparation policy');
    if (registration.operationLog !== undefined && !isCommandOperationLog(registration.operationLog)) {
      throw new Error(`Invalid command operation log policy: ${registration.type}`);
    }
    const owned = {
      ...registration, owner,
      operationLog: registration.operationLog ? { ...registration.operationLog } : undefined,
    } as OwnedCommand;
    this.commands.set(registration.type, owned);
    this.bumpCommands();
    return () => {
      if (this.commands.get(registration.type) !== owned) return;
      this.commands.delete(registration.type);
      this.bumpCommands();
    };
  }

  isCommandAvailable(type: string): boolean {
    const registration = this.commands.get(type);
    return Boolean(registration && this.admission(registration.owner));
  }

  registerOperationStages(owner: string, policy: OperationStagePolicyV1): () => void {
    return this.operationLog?.registerStages(owner, policy) ?? (() => undefined);
  }

  /** Read-only inventory: never exposes handlers or submitted payloads. */
  messageCatalog() {
    return {
      commands: [...this.commands].map(([type, entry]) => ({ type, owner: entry.owner, available: this.admission(entry.owner) })),
      queries: [...this.queries].map(([type, entry]) => ({ type, owner: entry.owner, available: this.admission(entry.owner) })),
    };
  }

  validateCommandPayload(type: string, payload: unknown, owner?: string): boolean {
    const entry = this.commands.get(type);
    if (!entry || owner !== undefined && entry.owner !== owner || !this.admission(entry.owner)) return false;
    try { return entry.validate ? entry.validate(payload) : true; } catch { return false; }
  }

  subscribeCommands(listener: () => void): () => void {
    this.commandListeners.add(listener);
    return () => this.commandListeners.delete(listener);
  }

  getCommandVersion = (): number => this.commandVersion;

  registerQuery<TPayload = unknown, TResult = unknown>(
    owner: string,
    registration: QueryRegistration<TPayload, TResult>,
  ): () => void {
    if (this.queries.has(registration.type)) throw new Error(`Query already registered: ${registration.type}`);
    const owned = { ...registration, owner } as OwnedQuery;
    this.queries.set(registration.type, owned);
    return () => {
      if (this.queries.get(registration.type) === owned) this.queries.delete(registration.type);
    };
  }

  subscribeEvent(
    owner: string,
    type: string,
    listener: OwnedListener['listener'],
  ): () => void {
    const listeners = this.events.get(type) ?? new Set<OwnedListener>();
    const owned = { owner, listener, active: true };
    listeners.add(owned);
    this.events.set(type, listeners);
    return () => {
      owned.active = false;
      listeners.delete(owned);
      if (listeners.size === 0) this.events.delete(type);
    };
  }

  subscribeSignal(
    owner: string,
    type: string,
    listener: OwnedListener['listener'],
  ): () => void {
    const listeners = this.signals.get(type) ?? new Set<OwnedListener>();
    const owned = { owner, listener, active: true };
    listeners.add(owned);
    this.signals.set(type, listeners);
    return () => {
      owned.active = false;
      listeners.delete(owned);
      if (listeners.size === 0) this.signals.delete(type);
    };
  }

  dispatch<TResult = unknown>(
    type: string,
    payload: unknown,
    sourcePlugin: string,
    parent?: MessageParent,
  ): Promise<TResult> {
    if (parent && this.executingCommandIds.has(parent.id)) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(
        `Nested command dispatch would block the serial queue at ${type}; use the explicit compound-command channel`,
      );
    }
    if (parent && parent.depth + 1 > MAX_MESSAGE_DEPTH) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Message propagation depth exceeded at ${type}`);
    }
    if (this.pendingCommands >= MAX_PENDING_COMMANDS) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Command queue limit exceeded at ${type}`);
    }
    const envelope = this.envelope(type, payload, sourcePlugin, 50, parent);
    return this.enqueueCommand<TResult>(envelope);
  }

  /** Runs a declared child command in the same serialized command turn. */
  invoke<TResult = unknown>(
    type: string,
    payload: unknown,
    sourcePlugin: string,
    parent?: MessageParent,
  ): Promise<TResult> {
    if(this.commands.get(type)?.prepare)throw new Error('Prepared commands must be dispatched outside the active serial command: '+type);
    if (!parent || !this.executingCommandIds.has(parent.id)) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Compound command invocation is only available inside an active command: ${type}`);
    }
    if (parent.depth + 1 > MAX_MESSAGE_DEPTH) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Message propagation depth exceeded at ${type}`);
    }
    const envelope = this.envelope(type, payload, sourcePlugin, 50, parent);
    this.lineage.set(envelope.id, envelope);
    return this.executeCommand<TResult>(envelope).finally(() => this.lineage.delete(envelope.id));
  }

  /** Queues declared follow-up work, including owned background callbacks, without waiting. */
  defer(
    type: string,
    payload: unknown,
    sourcePlugin: string,
    parent?: MessageParent,
  ): void {
    if (parent && parent.depth + 1 > MAX_MESSAGE_DEPTH) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Message propagation depth exceeded at ${type}`);
    }
    if (this.pendingCommands >= MAX_PENDING_COMMANDS) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Command queue limit exceeded at ${type}`);
    }
    const envelope = this.envelope(type, payload, sourcePlugin, 50, parent);
    void this.enqueueCommand(envelope).catch((error) => {
      this.diagnostics.record('error', sourcePlugin, `Deferred command failed: ${type}`, error);
    });
  }

  private enqueueCommand<TResult = unknown>(envelope: MessageEnvelope,prepared?:unknown,commit=false,preparedOwner?:OwnedCommand): Promise<TResult> {
    // Preserve the existing event/continuation ordering for ordinary commands.
    if(commit||!this.commands.get(envelope.type)?.prepare){
      this.lineage.set(envelope.id,envelope);this.pendingCommands++;
      const run=()=>this.executeCommand<TResult>(envelope,prepared,preparedOwner),result=this.commandTail.then(run,run);
      this.commandTail=result.then(()=>undefined,()=>undefined);
      return result.finally(()=>{this.pendingCommands--;this.lineage.delete(envelope.id);});
    }
    this.lineage.set(envelope.id, envelope);
    this.pendingCommands += 1;
    const run=async()=>{
      const entry=this.commands.get(envelope.type);
      if(!commit&&entry?.prepare&&this.admission(entry.owner)){
        if(entry.validate&&!entry.validate(envelope.payload))throw new Error('Invalid command payload: '+envelope.type);
        return {kind:'prepare' as const,entry,work:entry.prepare.run(envelope.payload,envelope)};
      }
      return {kind:'result' as const,value:await this.executeCommand<TResult>(envelope,prepared)};
    };
    const phase=this.commandTail.then(run,run);
    this.commandTail=phase.then(()=>undefined,()=>undefined);
    const result=phase.then(async value=>{
      if(value.kind==='result')return value.value;
      const ready=await value.work;
      if(this.commands.get(envelope.type)!==value.entry||!this.admission(value.entry.owner))throw new Error('Command owner changed during preparation: '+envelope.type);
      return this.enqueueCommand<TResult>(envelope,ready,true,value.entry);
    });
    return result.finally(() => {
      this.pendingCommands -= 1;
      this.lineage.delete(envelope.id);
    });
  }

  async ask<TResult = unknown>(type: string, payload: unknown, sourcePlugin: string): Promise<TResult> {
    const registration = this.queries.get(type);
    if (!registration || !this.admission(registration.owner)) throw new Error(`Query unavailable: ${type}`);
    if (registration.validate && !registration.validate(payload)) throw new Error(`Invalid query payload: ${type}`);
    this.diagnostics.increment('queries');
    return (await registration.handle(payload, this.envelope(type, payload, sourcePlugin))) as TResult;
  }

  emitSignal(type: string, payload: unknown, sourcePlugin: string, parent?: MessageParent): void {
    if (type === OPERATION_LOG_STAGE || type === OPERATION_LOG_STAGE_V2) {
      if (this.admission(sourcePlugin)) this.operationLog?.stage(sourcePlugin, payload);
      return;
    }
    if (parent && parent.depth + 1 > MAX_MESSAGE_DEPTH) {
      this.diagnostics.increment('rejectedMessages');
      throw new Error(`Signal propagation depth exceeded at ${type}`);
    }
    const envelope = this.envelope(type, payload, sourcePlugin, 100, parent);
    this.pendingSignals.set(`${sourcePlugin}:${type}`, envelope);
    if (this.signalScheduled) return;
    this.signalScheduled = true;
    if (typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => void this.flushSignals());
    } else {
      queueMicrotask(() => void this.flushSignals());
    }
  }

  async publishEvent(
    type: string,
    payload: unknown,
    sourcePlugin: string,
    causationId?: string,
  ): Promise<void> {
    const parent = causationId ? this.lineage.get(causationId) : undefined;
    const envelope = {
      ...this.envelope(type, payload, sourcePlugin, 50, parent),
      causationId,
    };
    this.diagnostics.increment('events');
    if (type === 'document.replaced') this.operationLog?.cancelStages();
    if (type === 'plugin.lifecycle.changed') {
      const change = payload as { id: string; status: string };
      if (['paused', 'stopped', 'faulted', 'removed'].includes(change.status)) this.operationLog?.cancelStages(change.id);
    }
    if (type === 'transaction.committed' && parent && this.operationLog) {
      const record = (payload as { record?: TransactionCommitRecord }).record;
      if (record?.forward[0]?.domain === 'document' || sourcePlugin === 'core.persistence') {
        this.operationLog.transaction(this.commands.get(parent.type)?.owner ?? sourcePlugin,
          parent.type, parent.timestamp, this.executingCommandIds.get(parent.id));
      }
    }
    for (const owned of this.events.get(type) ?? []) {
      if (!this.admission(owned.owner)) continue;
      this.scheduleEventDelivery(owned, envelope);
    }
  }

  private scheduleEventDelivery(owned: OwnedListener, envelope: MessageEnvelope): void {
    const previous = this.eventTails.get(owned.owner) ?? Promise.resolve();
    const delivery = previous.then(async () => {
      if (!owned.active || !this.admission(owned.owner)) return;
      try {
        await owned.listener(envelope);
      } catch (error) {
        this.diagnostics.record('error', owned.owner, `Event handler failed: ${envelope.type}`, error);
      }
    });
    const settled = delivery.then(() => undefined, () => undefined);
    this.eventTails.set(owned.owner, settled);
    void settled.finally(() => {
      if (this.eventTails.get(owned.owner) === settled) this.eventTails.delete(owned.owner);
    });
  }

  private async executeCommand<TResult>(envelope: MessageEnvelope,prepared?:unknown,preparedOwner?:OwnedCommand): Promise<TResult> {
    const registration = this.commands.get(envelope.type);
    if(preparedOwner&&registration!==preparedOwner)throw new Error('Command owner changed during preparation: '+envelope.type);
    const startedAt = Date.now();
    const id = `command:${envelope.id}`;
    const logCommand = (status: 'running' | 'completed' | ReturnType<typeof operationFailure>) => {
      const now = Date.now();
      this.operationLog?.record({
        id, kind: 'command', owner: registration?.owner ?? envelope.sourcePlugin,
        code: envelope.type, status, createdAt: envelope.timestamp, startedAt,
        queueMs: Math.max(0, startedAt - envelope.timestamp), updatedAt: now,
        ...(status !== 'running' ? { finishedAt: now } : {}),
      });
    };
    if (!registration || !this.admission(registration.owner)) {
      const error = new Error(`Command unavailable: ${envelope.type}`);
      logCommand(operationFailure(error));
      throw error;
    }
    if (registration.validate && !registration.validate(envelope.payload)) {
      const error = new Error(`Invalid command payload: ${envelope.type}`);
      logCommand(operationFailure(error));
      throw error;
    }
    this.diagnostics.increment('commands');
    this.executingCommandIds.set(envelope.id, startedAt);
    if (registration.operationLog?.running) logCommand('running');
    try {
      const outcome = await registration.handle(envelope.payload, envelope,prepared);
      if (outcome.transaction) {
        await this.transactions.commit(outcome.transaction, envelope, registration.owner);
      }
      if (registration.operationLog?.completed) logCommand('completed');
      else this.operationLog?.forget(id);
      return outcome.result as TResult;
    } catch (error) {
      logCommand(operationFailure(error));
      this.diagnostics.record('error', registration.owner, `Command failed: ${envelope.type}`, error);
      throw error;
    } finally {
      this.executingCommandIds.delete(envelope.id);
    }
  }

  private async flushSignals(): Promise<void> {
    this.signalScheduled = false;
    const signals = [...this.pendingSignals.values()];
    this.pendingSignals.clear();
    this.diagnostics.increment('signals');
    for (const envelope of signals) {
      for (const owned of this.signals.get(envelope.type) ?? []) {
        if (!this.admission(owned.owner)) continue;
        try {
          await owned.listener(envelope);
        } catch (error) {
          this.diagnostics.record('error', owned.owner, `Signal handler failed: ${envelope.type}`, error);
        }
      }
    }
  }

  private bumpCommands(): void {
    this.commandVersion += 1;
    for (const listener of this.commandListeners) listener();
  }

  private envelope<T>(
    type: string,
    payload: T,
    sourcePlugin: string,
    priority = 50,
    parent?: MessageParent,
  ): MessageEnvelope<T> {
    const id = createId('message');
    return {
      id,
      type,
      schemaVersion: 1,
      sourcePlugin,
      causationId: parent?.id,
      correlationId: parent?.correlationId ?? id,
      timestamp: Date.now(),
      priority,
      depth: parent ? parent.depth + 1 : 0,
      payload,
    };
  }
}

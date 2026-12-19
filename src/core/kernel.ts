import type { TextAssetReadRequest,TextAssetReadResult } from '../protocols/assets.ts';
import {
AUTOSAVE_INTERVAL_OPTIONS,
PROJECT_KIND,
type CheckedProjectOpenPayload,
type DocumentReplaceGuardV1,
type DocumentRevisionSnapshot,
type PersistenceSnapshot,
type ProjectOpenPayload,
type ProjectPluginDescriptor,
type ProjectSource,
type RecoveryPointSummary,
type RecoveryPreview,
} from '../protocols/files.ts';
import {
isInteractionMode,
type InteractionBeginRequest,
type InteractionEndRequest,
} from '../protocols/interactions.ts';
import type { KnownCapabilityType,KnownQueryType } from '../protocols/messages.ts';
import { OPERATION_LOG_CHANGED,OPERATION_LOG_QUERY,OPERATION_LOG_QUERY_V2 } from '../protocols/operation-log.ts';
import { isPersistencePreferences,type PersistencePreferences } from '../protocols/persistence-preferences.ts';
import type {
PersonalTextAssetReadRequest,
PersonalTextAssetRecord,
PersonalTextAssetWriteRequest,
} from '../protocols/personal-assets.ts';
import type {
PersonalPreferenceReadRequest,
PersonalPreferenceWriteRequest,
} from '../protocols/preferences.ts';
import {
isRecoveryDeleteRequest,
isRecoveryRetentionLimit,
type RecoveryCatalogRequest,
type RecoveryDeleteRequest,
type RecoveryMaintenanceResult,
} from '../protocols/recovery-management.ts';
import type { RuntimeSnapshot } from '../protocols/runtime.ts';
import { PLUGIN_CATALOG_CHANGED } from '../protocols/ui.ts';
import { CapabilityRegistry } from './capability-registry.ts';
import { checkpointRecordPolicies } from './checkpoint-preparation.ts';
import {
isRecord,
type DomainSnapshot,
type PluginDefinition,
type PluginSnapshot,
type RegisteredAction,
type RegisteredShortcut,
type UIContribution,
type UISlot,
type ViewClient,
} from './contracts.ts';
import { DiagnosticsService } from './diagnostics.ts';
import { ExecutionLeases } from './execution-leases.ts';
import { HistoryService } from './history.ts';
import { InteractionStateMachine } from './interaction-machine.ts';
import { MessageRouter } from './message-router.ts';
import { NetworkAccessService } from './network-access.ts';
import { OperationLog } from './operation-log.ts';
import type { PersistenceStoreFactory } from './persistence-store.ts';
import { PersistenceService,type PersistenceLaunchPolicy } from './persistence.ts';
import { PluginManager } from './plugin-manager.ts';
import { ResourceRegistry } from './resource-registry.ts';
import { StateStore } from './store.ts';
import { TaskScheduler } from './task-scheduler.ts';
import { TransactionManager } from './transaction-manager.ts';
import { UIRuntime } from './ui-runtime.ts';
import { UISurfaceArbiter } from './ui-surface-arbiter.ts';
import { WorkerService,type ManagedWorkerFactory } from './worker-service.ts';
import { createWorkspacePersistencePolicy } from './workspace-persistence.ts';

export class ApplicationKernel {
  readonly diagnostics = new DiagnosticsService();
  readonly resources = new ResourceRegistry();
  readonly capabilities = new CapabilityRegistry();
  readonly history = new HistoryService(2400);
  // Network generation spends most of its lifetime awaiting remote bytes.
  // Four admission slots let two assistants and one save/checkpoint coexist;
  // the cost budget still prevents several heavy CPU jobs from competing.
  private readonly operationLog = new OperationLog(() => this.router.emitSignal(OPERATION_LOG_CHANGED, undefined, 'core.diagnostics'));
  readonly tasks = new TaskScheduler(4, 16, this.operationLog);
  readonly ui = new UIRuntime();
  readonly interactions = new InteractionStateMachine();
  readonly workers: WorkerService;
  readonly network = new NetworkAccessService();
  readonly store: StateStore;
  readonly transactions: TransactionManager;
  readonly router: MessageRouter;
  readonly persistence: PersistenceService;
  readonly plugins: PluginManager;
  readonly uiSurfaces: UISurfaceArbiter;
  private readonly executionLeases = new ExecutionLeases();
  private readonly definitions: PluginDefinition[];
  private readonly persistenceLaunchPolicy: PersistenceLaunchPolicy;
  private readonly writeToken = Symbol('kernel-store-write');
  private readonly viewClients = new Map<string, { activation: number; client: ViewClient }>();
  private startPromise?: Promise<void>;
  private startupRestored = false;

  /** Startup fact; later plugin metadata writes do not imply a restored book. */
  get restoredSessionAtStartup(): boolean { return this.startupRestored; }

  constructor(
    definitions: PluginDefinition[],
    options: {
      persistenceLaunchPolicy?: PersistenceLaunchPolicy;
      workerFactory?: ManagedWorkerFactory;
      persistenceStoreFactory?: PersistenceStoreFactory;
    } = {},
  ) {
    this.definitions = definitions;
    this.persistenceLaunchPolicy = options.persistenceLaunchPolicy ?? 'restore-session';
    this.store = new StateStore(this.writeToken, error =>
      this.diagnostics.record('error', 'core.store', 'State observer failed after commit', error));
    this.transactions = new TransactionManager(this.store, this.history, this.writeToken);
    this.router = new MessageRouter(this.transactions, this.diagnostics, this.operationLog);
    this.workers = new WorkerService(options.workerFactory);
    this.persistence = new PersistenceService(
      this.store,
      this.history,
      this.diagnostics,
      this.tasks,
      (event) => this.router.emitSignal(
        'system.persistence.automaticCheckpoint.completed',
        event,
        'core.persistence',
      ),
      (event) => this.router.emitSignal(
        'system.persistence.automaticSave.requested',
        event,
        'core.persistence',
      ),
      this.workers,
      createWorkspacePersistencePolicy(definitions.map((definition) => definition.manifest)),
      options.persistenceStoreFactory,
      checkpointRecordPolicies(definitions),
    );
    this.plugins = new PluginManager({
      resources: this.resources,
      router: this.router,
      capabilities: this.capabilities,
      store: this.store,
      ui: this.ui,
      tasks: this.tasks,
      workers: this.workers,
      network: this.network,
      diagnostics: this.diagnostics,
      localBuffers: this.persistence.localBuffers,
    });
    this.uiSurfaces = new UISurfaceArbiter(this.router, this.ui, this.diagnostics);
    this.uiSurfaces.start();
    this.capabilities.register('core.execution', {key:'execution.lease@1',invoke:async(input,signal)=>{
      if(!isRecord(input)||typeof input.key!=='string'||!input.key||input.key.length>450||!['acquire','check','release'].includes(String(input.action)))throw new Error('Invalid execution lease request');
      if(input.action==='acquire')return this.executionLeases.acquire(input.key,signal);
      if(typeof input.id!=='string'||!this.executionLeases.check(input.id,input.key))return false;
      if(input.action==='release')await this.executionLeases.release(input.id);return true;
    }});
    this.capabilities.register('core.execution',{key:'execution.capacity@1',invoke:()=>({version:1,taskSlots:this.tasks.capacity(),generationSlots:this.network.limits('generate').maxConcurrent,generationRequestsPerMinute:this.network.limits('generate').maxRequestsPerMinute,generationQueueLimit:64})});
    this.capabilities.register('core.persistence', {key:'persistence.barrier@1',invoke:async(input,signal)=>{
      if(input!==undefined)throw new Error('Persistence barrier is payload-free');
      signal?.throwIfAborted();const receipt=await this.persistence.barrier();signal?.throwIfAborted();return receipt;
    }});
    this.capabilities.register<TextAssetReadRequest, TextAssetReadResult>('core.assets', {
      key: 'assets.readText@1',
      invoke: async (input, signal) => {
        if (!isRecord(input) || typeof input.path !== 'string' ||
          !/^[a-z0-9][a-z0-9._-]{0,127}$/iu.test(input.path)) {
          throw new Error('Packaged text asset path is invalid');
        }
        const limit = typeof input.maxBytes === 'number'
          ? Math.max(1, Math.min(32 * 1024 * 1024, Math.trunc(input.maxBytes)))
          : 4 * 1024 * 1024;
        const assetUrl = new URL(input.path, globalThis.document?.baseURI);
        if (assetUrl.protocol === 'file:') {
          throw new Error(`Local text asset requires explicit association: ${input.path}`);
        }
        const response = await globalThis.fetch(assetUrl, { signal });
        if (!response.ok) throw new Error(`Packaged text asset failed: HTTP ${response.status}`);
        const text = await response.text();
        const bytes = new TextEncoder().encode(text).byteLength;
        if (bytes > limit) throw new Error(`Packaged text asset exceeds ${limit} bytes`);
        return { path: input.path, text, bytes };
      },
    });
    this.router.setAdmissionChecker(this.plugins.isAdmitted);
    this.plugins.subscribe(() => this.router.emitSignal(PLUGIN_CATALOG_CHANGED, { version: 1 }, 'core.plugins'));
    this.transactions.setPersistenceSink((record) => this.persistence.enqueue(record));
    this.transactions.setNamespaceOwnerResolver(this.plugins.resolveNamespaceOwner);
    this.transactions.setWriteAuthorizer(this.plugins.canWriteOwnStore);
    this.transactions.setDocumentReplacementGuard(async () => {
      const guards = await this.capabilities.requestAll<DocumentReplaceGuardV1>('document.replaceGuard@1');
      for (const guard of guards) {
        if (!guard || guard.version !== 1 || typeof guard.blocked !== 'boolean' ||
          guard.message !== undefined && typeof guard.message !== 'string') throw new Error('Invalid document replacement guard');
        if (guard.blocked) throw new Error(guard.message?.slice(0, 240) || '当前有尚未保存的输入');
      }
    });
    this.registerSystemMessages();
  }

  start(): Promise<void> {
    return this.startPromise ??= Promise.resolve().then(() => this.initialize());
  }

  private async initialize(): Promise<void> {
    const persisted = await this.persistence.open(this.persistenceLaunchPolicy);
    if (persisted) {
      this.store.hydrate(persisted.store, this.writeToken);
      this.history.import(persisted.history);
      this.startupRestored = true;
      this.diagnostics.record('info', 'core.persistence', 'Recovered the latest local snapshot');
    }
    for (const definition of this.definitions) this.plugins.register(definition);
    await this.plugins.startAutoPlugins();
    this.diagnostics.record('info', 'core.kernel', 'Application kernel is active');
  }

  async discardLocalRecovery(): Promise<void> {
    await this.persistence.discardLocalSession();
  }

  createViewClient(owner: string): ViewClient {
    const activation = this.plugins.activationGeneration(owner);
    const cached = this.viewClients.get(owner);
    if (cached?.activation === activation) return cached.client;
    const isAdmitted = () => this.plugins.isAdmitted(owner) && this.plugins.activationGeneration(owner) === activation;
    const assertAdmitted = () => {
      if (!isAdmitted()) throw new Error(`Plugin ${owner} admission is closed`);
    };
    const requestCapability = <TResult = unknown>(capability: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<TResult> => {
      if (!isAdmitted()) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
      if (!this.plugins.canRequestCapability(owner, capability) && !owner.startsWith('core')) {
        return Promise.reject(new Error(`${owner} did not declare capability ${capability}`));
      }
      return this.capabilities.request<TResult>(capability, input, signal);
    };
    const requestAllCapabilities = <TResult = unknown>(capability: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<TResult[]> => {
      if (!isAdmitted()) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
      if (!this.plugins.canRequestCapability(owner, capability) && !owner.startsWith('core')) {
        return Promise.reject(new Error(`${owner} did not declare capability ${capability}`));
      }
      return this.capabilities.requestAll<TResult>(capability, input, signal);
    };
    const dispatchDynamic = <TResult = unknown>(type: string, payload?: unknown): Promise<TResult> => {
      if (!isAdmitted()) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
      if (!this.plugins.canDispatch(owner, type) && !owner.startsWith('core')) {
        const error = new Error(`${owner} did not declare dispatched command ${type}`);
        this.reportViewActionFailure(owner, type, error);
        return Promise.reject(error);
      }
      try {
        return this.router.dispatch<TResult>(type, payload, owner).catch((error) => {
          this.reportViewActionFailure(owner, type, error);
          throw error;
        });
      } catch (error) {
        this.reportViewActionFailure(owner, type, error);
        return Promise.reject(error);
      }
    };
    const client: ViewClient = {
      owner,
      dispatch: dispatchDynamic as ViewClient['dispatch'],
      dispatchDynamic,
      isCommandAvailable: (type) =>
        isAdmitted() &&
        (owner.startsWith('core') || this.plugins.canDispatch(owner, type)) &&
        this.router.isCommandAvailable(type),
      subscribeCommands: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.router.subscribeCommands(listener);
        const untrack = this.resources.track(owner, 'listener', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getCommandVersion: this.router.getCommandVersion,
      ask: (type: KnownQueryType, payload?: unknown) => {
        if (!isAdmitted()) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
        if (!this.plugins.canAsk(owner, type) && !owner.startsWith('core')) {
          return Promise.reject(new Error(`${owner} did not declare consumed query ${type}`));
        }
        return this.router.ask(type, payload, owner);
      },
      request: requestCapability,
      requestDynamic: requestCapability,
      requestAll: requestAllCapabilities,

      requestSync: (capability, ...args) => {
        assertAdmitted();
        if (!this.plugins.canRequestCapability(owner, capability) && !owner.startsWith('core')) {
          throw new Error(`${owner} did not declare capability ${capability}`);
        }
        return this.capabilities.requestSync(capability, args[0]);
      },
      emit: (type, payload) => {
        if (!isAdmitted()) return;
        if (!this.plugins.canUseSignal(owner, type) && !owner.startsWith('core')) {
          throw new Error(`${owner} did not declare signal ${type}`);
        }
        this.router.emitSignal(type, payload, owner);
      },
      subscribeSignal: (type, listener) => {
        if (!isAdmitted()) return () => undefined;
        if (!this.plugins.canUseSignal(owner, type) && !owner.startsWith('core')) {
          throw new Error(`${owner} did not declare signal ${type}`);
        }
        const dispose = this.router.subscribeSignal(owner, type, listener as never);
        const untrack = this.resources.track(owner, 'signal', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      subscribeState: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.store.subscribe(listener);
        const untrack = this.resources.track(owner, 'listener', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getStateVersion: this.store.getVersion,
      getDocumentVersion: () => this.store.getDomainRevision('document'),
      getWorkspaceVersion: () => this.store.getDomainRevision('workspace'),
      getOwnStateVersion: (namespace) => {
        const documentOwner = this.plugins.resolveNamespaceOwner('document', namespace);
        if (documentOwner === owner) return this.store.getNamespaceRevision('document', namespace);
        const workspaceOwner = this.plugins.resolveNamespaceOwner('workspace', namespace);
        if (workspaceOwner === owner) return this.store.getNamespaceRevision('workspace', namespace);
        throw new Error(`${owner} cannot observe private namespace ${namespace}`);
      },
      subscribeCapabilities: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.capabilities.subscribe(listener);
        const untrack = this.resources.track(owner, 'listener', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getCapabilityVersion: this.capabilities.getVersion,
      subscribeClock: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.ui.subscribeClock(listener);
        const untrack = this.resources.track(owner, 'timer', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getClock: this.ui.getClock,
      subscribeUI: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.ui.subscribe(listener);
        const untrack = this.resources.track(owner, 'listener', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getUIVersion: this.ui.getVersion,
      getShortcutsForCommand: (command) => this.ui.listShortcuts().filter((shortcut) =>
        shortcut.owner === owner && shortcut.command === command),
      subscribeKeyboard: (listener) => {
        if (!isAdmitted()) return () => undefined;
        const dispose = this.ui.subscribeKeyboard(listener);
        const untrack = this.resources.track(owner, 'listener', dispose);
        return () => {
          dispose();
          untrack();
        };
      },
      getKeyboardVersion: this.ui.getKeyboardVersion,
      isKeyPressed: this.ui.isKeyPressed,
      isShortcutPressed: (id) => this.ui.isShortcutPressed(owner, id),
    };
    this.viewClients.set(owner, { activation, client });
    return client;
  }

  listUI(slot: UISlot): Array<UIContribution & { owner: string }> {
    return this.ui.list(slot);
  }

  listPlugins(): PluginSnapshot[] {
    return this.plugins.list();
  }

  private publishPersistencePreferences(): void {
    this.router.emitSignal('system.persistence.preferences.changed', this.persistence.persistencePreferences(), 'core.persistence');
  }

  private reportViewActionFailure(owner: string, type: string, error: unknown): void {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    const message = (error instanceof Error ? error.message : '操作没有完成').slice(0, 240);
    this.router.emitSignal('system.ui.action.failed', { owner, type, message }, 'core.ui');
  }

  private registerSystemMessages(): void {
    this.router.registerCommand('core.ui', {
      type: 'system.ui.escape',
      handle: () => {
        const surface = this.ui.closableSurfaces()[0];
        const fallback = surface ? undefined : this.ui.listShortcuts().find((shortcut) =>
          !shortcut.disabled && shortcut.chord === 'escape' && Boolean(shortcut.command));
        queueMicrotask(() => {
          const owner = surface?.owner ?? fallback?.owner;
          const command = surface?.closeCommand ?? fallback?.command;
          if (!owner || !command) return;
          void this.router.dispatch(command, undefined, owner).catch((error) => {
            this.diagnostics.record(
              'warn',
              owner,
              surface ? `Escape close failed: ${surface.id}` : `Escape fallback failed: ${command}`,
              error,
            );
          });
        });
        return { result: { requested: Boolean(surface ?? fallback), surfaces: surface ? 1 : 0 } };
      },
    });
    this.router.registerCommand('core.history', {
      type: 'history.undo', operationLog: { version: 1, running: true },
      handle: async (_payload, envelope) => ({ result: await this.transactions.undo(envelope.id) }),
    });
    this.router.registerCommand('core.history', {
      type: 'history.redo', operationLog: { version: 1, running: true },
      handle: async (_payload, envelope) => ({ result: await this.transactions.redo(envelope.id) }),
    });
    this.router.registerCommand('core.plugins', {
      type: 'plugin.start',
      validate: (payload): payload is { id: string } =>
        typeof payload === 'object' && payload !== null && typeof (payload as { id?: unknown }).id === 'string',
      handle: async (payload) => {
        await this.plugins.start((payload as { id: string }).id);
        return { result: true };
      },
    });
    this.router.registerCommand('core.plugins', {
      type: 'plugin.stop',
      validate: (payload): payload is { id: string } =>
        typeof payload === 'object' && payload !== null && typeof (payload as { id?: unknown }).id === 'string',
      handle: async (payload) => {
        await this.plugins.stop((payload as { id: string }).id);
        return { result: true };
      },
    });
    this.router.registerCommand('core.plugins', {
      type: 'plugin.pause',
      validate: (payload): payload is { id: string } =>
        typeof payload === 'object' && payload !== null && typeof (payload as { id?: unknown }).id === 'string',
      handle: async (payload) => {
        await this.plugins.pause((payload as { id: string }).id);
        return { result: true };
      },
    });
    this.router.registerCommand('core.plugins', {
      type: 'plugin.uninstall',
      validate: (payload): payload is { id: string } =>
        typeof payload === 'object' && payload !== null && typeof (payload as { id?: unknown }).id === 'string',
      handle: async (payload) => {
        await this.plugins.uninstall((payload as { id: string }).id);
        return { result: true };
      },
    });
    this.router.registerQuery('core.plugins', {
      type: 'system.plugins',
      handle: () => this.plugins.list(),
    });
    this.router.registerQuery<undefined, RegisteredAction[]>('core.actions', {
      type: 'system.actions',
      handle: () => this.ui.listActions(),
    });
    this.router.registerCommand<undefined, { opened: boolean }>('core.ui', {
      type: 'system.ui.openSettings@1',
      validate: (payload): payload is undefined => payload === undefined,
      handle: async (_payload, envelope) => {
        const page = this.ui.listSettingsPages()[0];
        if (!page) return { result: { opened: false } };
        await this.router.invoke(page.settings!.openCommand, undefined, page.owner, envelope);
        return { result: { opened: true } };
      },
    });
    this.router.registerCommand<undefined, { closed: boolean }>('core.ui', {
      type: 'system.ui.closeSettings@1',
      validate: (payload): payload is undefined => payload === undefined,
      handle: async (_payload, envelope) => {
        const surface = this.ui.topSurface(['right.primary']);
        const page = surface && this.ui.listSettingsPages().find(page => page.owner === surface.owner && page.id === surface.id);
        if (!page || !surface?.closeCommand) return { result: { closed: false } };
        await this.router.invoke(surface.closeCommand, undefined, surface.owner, envelope);
        return { result: { closed: true } };
      },
    });
    this.router.registerQuery<undefined, RegisteredShortcut[]>('core.shortcuts', {
      type: 'system.shortcuts',
      handle: () => this.ui.listShortcuts(),
    });
    this.router.registerCommand<{ owner: string; id: string }, { queued: true }>('core.actions', {
      type: 'system.action.execute',
      validate: (payload): payload is { owner: string; id: string } =>
        isRecord(payload) && Object.keys(payload).every(key => ['owner', 'id'].includes(key)) &&
        typeof payload.owner === 'string' && typeof payload.id === 'string',
      handle: (payload, envelope) => {
        const action = this.ui.getAction(payload.owner, payload.id);
        if (!action) throw new Error(`Action unavailable: ${payload.owner}:${payload.id}`);
        if (!this.plugins.canDispatch(action.owner, action.command) ||
          !this.router.validateCommandPayload(action.command, undefined)) {
          throw new Error(`Action command unavailable or requires parameters: ${action.command}`);
        }
        this.router.defer(action.command, undefined, action.owner, envelope);
        return { result: { queued: true } };
      },
    });
    const localActionCommand = (owner: string, id: string): string | undefined => {
      const action = this.ui.getAction(owner, id);
      if (!action?.localTool) return undefined;
      if (!this.plugins.canDispatch(owner, action.command)) return undefined;
      if (action.localTool.version === 1) return action.command;
      const command = action.localTool.command;
      return this.router.messageCatalog().commands.some(entry => entry.type === command && entry.owner === owner && entry.available)
        ? command : undefined;
    };
    this.router.registerCommand<{ owner: string; id: string; arguments?: unknown }, import('../protocols/workspace-actions.ts').ActionInvocationReceiptV2>('core.actions', {
      type: 'system.action.invoke@2',
      validate: (payload): payload is { owner: string; id: string; arguments?: unknown } =>
        isRecord(payload) && Object.keys(payload).every(key => ['owner', 'id', 'arguments'].includes(key)) &&
        typeof payload.owner === 'string' && typeof payload.id === 'string',
      handle: async (payload, envelope) => {
        const command = localActionCommand(payload.owner, payload.id);
        if (!command) throw new Error('动作尚未授权本地带参数调用');
        const result = await this.router.invoke(command, payload.arguments, payload.owner, envelope);
        return { result: { version: 2, owner: payload.owner, id: payload.id, value: result } };
      },
    });
    this.router.registerQuery('core.actions', {
      type: 'system.action.validate@1',
      validate: (payload): payload is { owner: string; id: string; arguments?: unknown } =>
        isRecord(payload) && Object.keys(payload).every(key => ['owner', 'id', 'arguments'].includes(key)) &&
        typeof payload.owner === 'string' && typeof payload.id === 'string',
      handle: payload => {
        const command = localActionCommand(payload.owner, payload.id);
        return { valid: Boolean(command && this.router.validateCommandPayload(command, payload.arguments)) };
      },
    });
    this.router.registerQuery('core.actions', {
      type: 'system.actionCatalog@1',
      handle: () => ({ version: 1, ...this.router.messageCatalog(), capabilities: this.capabilities.list() }),
    });
    this.router.registerQuery<{ owner: string; command: string; arguments?: unknown }, { valid: boolean }>('core.actions', {
      type: 'system.command.validate@1',
      validate: (payload): payload is { owner: string; command: string; arguments?: unknown } =>
        isRecord(payload) && Object.keys(payload).every(key => ['owner', 'command', 'arguments'].includes(key)) &&
        typeof payload.owner === 'string' && payload.owner.length > 0 && payload.owner.length <= 200 &&
        typeof payload.command === 'string' && payload.command.length > 0 && payload.command.length <= 200,
      handle: payload => ({ valid: this.router.validateCommandPayload(payload.command, payload.arguments, payload.owner) }),
    });
    this.router.registerQuery('core.history', {
      type: 'history.state',
      handle: () => this.history.getState(),
    });
    this.router.registerQuery('core.diagnostics', {
      type: 'system.diagnostics',
      handle: () => this.diagnostics.snapshot(),
    });
    this.router.registerQuery('core.diagnostics', {
      type: OPERATION_LOG_QUERY,
      handle: () => this.operationLog.snapshot(),
    });
      this.router.registerQuery('core.diagnostics', { type: OPERATION_LOG_QUERY_V2, handle: () => this.operationLog.snapshotDetailed() });
    this.router.registerQuery<undefined, RuntimeSnapshot>('core.diagnostics', {
      type: 'system.runtime',
      handle: () => ({
        generatedAt: Date.now(),
        plugins: this.plugins.list().map((plugin) => ({
          ...plugin,
          error: plugin.error ? '已记录插件错误' : undefined,
        })),
        store: this.store.summary(),
        history: this.history.getState(),
        persistence: this.persistence.snapshot(),
        tasks: this.tasks.snapshot(),
        resources: this.resources.summary(),
        interaction: this.interactions.current(),
        capabilities: this.capabilities.list(),
        actions: this.ui.listActions(),
        shortcuts: this.ui.listShortcuts(),
        surfaces: this.ui.surfaceSnapshot(),
        diagnostics: this.diagnostics.snapshot(),
        memory: readMemorySnapshot(),
      }),
    });
    this.router.registerQuery('core.persistence', {
      type: 'system.persistence',
      handle: () => this.persistence.snapshot(),
    });
    this.router.registerQuery<undefined, DocumentRevisionSnapshot>('core.persistence', {
      type: 'system.document.revision',
      handle: () => ({ revision: this.store.getDomainRevision('document'),identity:this.transactions.getDocumentIdentity() }),
    });
    this.router.registerQuery<PersonalPreferenceReadRequest, import('../protocols/preferences.ts').PersonalPreferenceReadReceipt>('core.preferences', {
      type: 'system.preferences.read@1',
      validate: isPersonalPreferenceReadRequest,
      handle: async (payload, envelope) => ({ version: 1, key: payload.key,
        value: await this.persistence.readPersonalPreference(`${envelope.sourcePlugin}:${payload.key}`) }),
    });
    this.router.registerCommand<PersonalPreferenceWriteRequest, { saved: true }>('core.preferences', {
      type: 'system.preferences.set',
      validate: isPersonalPreferenceWriteRequest,
      handle: async (payload, envelope) => {
        await this.persistence.writePersonalPreference(`${envelope.sourcePlugin}:${payload.key}`, payload.value);
        return { result: { saved: true } };
      },
    });
    this.router.registerQuery<PersonalTextAssetReadRequest, PersonalTextAssetRecord | undefined>('core.personal-assets', {
      type: 'system.personalAssets.get',
      validate: isPersonalTextAssetReadRequest,
      handle: (payload, envelope) => this.persistence.readPersonalTextAsset(
        `${envelope.sourcePlugin}:${payload.key}`,
      ),
    });
    this.router.registerCommand<PersonalTextAssetWriteRequest, { saved: true }>('core.personal-assets', {
      type: 'system.personalAssets.set',
      validate: isPersonalTextAssetWriteRequest,
      handle: async (payload, envelope) => {
        await this.persistence.writePersonalTextAsset(
          `${envelope.sourcePlugin}:${payload.key}`,
          payload.asset,
        );
        return { result: { saved: true } };
      },
    });
    this.router.registerCommand<{ intervalMs: number }, PersistenceSnapshot>('core.persistence', {
      type: 'system.persistence.setAutosaveInterval',
      validate: (payload): payload is { intervalMs: number } => isRecord(payload) &&
        typeof payload.intervalMs === 'number' &&
        AUTOSAVE_INTERVAL_OPTIONS.includes(
          payload.intervalMs as (typeof AUTOSAVE_INTERVAL_OPTIONS)[number],
        ),
      handle: async (payload) => {
        const result = await this.persistence.setAutosaveInterval(payload.intervalMs);
        this.router.emitSignal(
          'system.persistence.autosaveInterval.changed',
          { intervalMs: result.autosaveIntervalMs },
          'core.persistence',
        );
        this.publishPersistencePreferences();
        return { result };
      },
    });
    this.router.registerQuery<undefined, ProjectSource>('core.persistence', {
      type: 'system.project.source',
      handle: async () => {
        const identity = this.transactions.getDocumentIdentity();
        const store = await this.store.snapshotAsync();
        if (identity.epoch !== this.transactions.getDocumentIdentity().epoch) throw new Error('书籍在读取期间已被替换，请重试');
        return {
          document: store.document,
          identity,
          plugins: mergeProjectCatalog(this.persistence.getProjectPlugins(), this.plugins.projectCatalog()),
        };
      },
    });
    this.router.registerQuery<undefined, ProjectSource['plugins']>('core.persistence', {
      type: 'system.project.catalog',
      handle: () => mergeProjectCatalog(this.persistence.getProjectPlugins(), this.plugins.projectCatalog()),
    });
    this.router.registerQuery('core.persistence',{
      type:'system.storage.usage',handle:()=>this.persistence.localStorageUsage(),
    });
    this.router.registerCommand<{includeBackedUpRecovery?:boolean},import('../protocols/local-storage.ts').LocalCleanupResult>('core.persistence',{
      type:'system.storage.cleanup',
      validate:(payload):payload is {includeBackedUpRecovery?:boolean}=>payload===undefined||isRecord(payload)&&
        (payload.includeBackedUpRecovery===undefined||typeof payload.includeBackedUpRecovery==='boolean'),
      handle:async payload=>({result:await this.persistence.cleanupLocalStorage(payload?.includeBackedUpRecovery)}),
    });
    this.router.registerCommand<{documentRevision:number},{confirmed:boolean}>('core.persistence',{
      type:'system.persistence.confirmBackup',
      validate:(payload):payload is {documentRevision:number}=>isRecord(payload)&&Number.isSafeInteger(payload.documentRevision),
      handle:async payload=>({result:await this.persistence.confirmBackup(payload.documentRevision)}),
    });
    this.router.registerQuery<undefined, RecoveryPointSummary[]>('core.persistence', {
      type: 'system.recovery.list',
      handle: () => this.persistence.listRecoveryPoints(),
    });
    this.router.registerQuery<RecoveryCatalogRequest | undefined, import('../protocols/recovery-management.ts').RecoveryCatalog>('core.persistence', {
      type: 'system.recovery.catalog@1',
      validate: (payload): payload is RecoveryCatalogRequest | undefined => payload === undefined ||
        isRecord(payload) && (payload.before === undefined || typeof payload.before === 'string' && payload.before.length <= 200),
      handle: (payload) => this.persistence.recoveryCatalog(payload),
    });
    this.router.registerCommand<RecoveryDeleteRequest, RecoveryMaintenanceResult>('core.persistence', {
      type: 'system.recovery.delete@1',
      validate: isRecoveryDeleteRequest,
      handle: async (payload) => ({ result: await this.persistence.deleteRecoveryPoints(payload) }),
    });
    this.router.registerCommand<{ limit: number | null }, RecoveryMaintenanceResult>('core.persistence', {
      type: 'system.recovery.setRetention@1',
      validate: (payload): payload is { limit: number | null } => isRecord(payload) && isRecoveryRetentionLimit(payload.limit),
      handle: async (payload) => {
        const result = await this.persistence.setRecoveryRetention(payload.limit);
        this.publishPersistencePreferences();
        return { result };
      },
    });
    this.router.registerQuery<undefined, PersistencePreferences>('core.persistence', {
      type: 'system.persistence.preferences@1', handle: () => this.persistence.persistencePreferences(),
    });
    this.router.registerCommand<PersistencePreferences, PersistencePreferences>('core.persistence', {
      type: 'system.persistence.applyPreferences@1', validate: isPersistencePreferences,
      handle: async (payload) => {
        const result = await this.persistence.applyPersistencePreferences(payload);
        this.router.emitSignal('system.persistence.autosaveInterval.changed', { intervalMs: result.autosaveIntervalMs }, 'core.persistence');
        this.publishPersistencePreferences();
        return { result };
      },
    });
    this.router.registerQuery<{ id: string }, RecoveryPreview>('core.persistence', {
      type: 'system.recovery.preview',
      validate: (payload): payload is { id: string } => isRecord(payload) && typeof payload.id === 'string',
      handle: async (payload) => {
        const recovery = await this.persistence.readRecoveryPoint(payload.id);
        const current = this.store.snapshot().document;
        const summary = (await this.persistence.listRecoveryPoints()).find((point) => point.id === payload.id);
        if (!summary) throw new Error('恢复点已经不存在');
        return {
          id: summary.id,
          label: summary.label,
          createdAt: summary.createdAt,
          currentDocumentRevision: current.revision,
          targetDocumentRevision: recovery.store.document.revision,
          currentRecordCount: countDomainRecords(current),
          targetRecordCount: countDomainRecords(recovery.store.document),
          currentNamespaceCount: Object.keys(current.namespaces).length,
          targetNamespaceCount: Object.keys(recovery.store.document.namespaces).length,
          targetUndoEntries: recovery.history.undo.length,
          targetRedoEntries: recovery.history.redo.length,
          targetPluginCount: recovery.projectPlugins?.length ?? 0,
        };
      },
    });
    this.router.registerCommand<CheckedProjectOpenPayload, { id: string }>('core.persistence', {
      type: 'system.document.replaceChecked@1',
      validate: (input): input is CheckedProjectOpenPayload => isProjectOpenPayload(input) &&
        isRecord(input) && isRecord(input.expectedCurrent) && Object.keys(input.expectedCurrent).length === 2 &&
        Number.isSafeInteger(input.expectedCurrent.revision) && Number(input.expectedCurrent.revision) >= 0 &&
        isRecord(input.expectedCurrent.identity) && Object.keys(input.expectedCurrent.identity).length === 2 &&
        input.expectedCurrent.identity.version === 1 && Number.isSafeInteger(input.expectedCurrent.identity.epoch) && Number(input.expectedCurrent.identity.epoch) >= 0,
      handle: async (input, envelope) => {
        const current = this.transactions.getDocumentIdentity();
        if (input.expectedCurrent.revision !== this.store.getDomainRevision('document') || current.epoch !== input.expectedCurrent.identity.epoch) {
          throw new Error('打开书籍前当前画布已变化，请重新确认后打开');
        }
        const { expectedCurrent: _expected, ...project } = input;
        void _expected;
        return { result: await this.router.invoke('system.document.replace', project, 'core.persistence', envelope) };
      },
    });
    this.router.registerCommand<ProjectOpenPayload, { id: string }>('core.persistence', {
      type: 'system.document.replace',
      validate: isProjectOpenPayload,
      handle: async (payload, envelope) => {
        assertPortableHistory(payload);
        const prepared = this.plugins.prepareProject(payload);
        await this.persistence.createRecoveryPoint('打开文件前');
        const id = await this.transactions.replaceDocument(
          prepared.document,
          prepared.history,
          envelope,
          payload.origin ?? 'external',
        );
        this.persistence.setProjectPlugins(prepared.manifest.plugins);
        await this.persistence.checkpoint();
        return { result: { id } };
      },
    });
    this.router.registerCommand<undefined, { id: string }>('core.persistence', {
      type: 'system.document.new',
      handle: async (_payload, envelope) => {
        await this.persistence.createRecoveryPoint('新建书籍前');
        const id = await this.transactions.replaceDocument(
          { revision: 0, namespaces: {} },
          { undo: [], redo: [] },
          envelope,
          'new',
        );
        this.persistence.setProjectPlugins(this.plugins.projectCatalog());
        await this.persistence.checkpoint();
        return { result: { id } };
      },
    });
    this.router.registerCommand<{ label?: string }, RecoveryPointSummary>('core.persistence', {
      type: 'system.persistence.checkpoint',
      validate: (payload): payload is { label?: string } => payload === undefined ||
        (isRecord(payload) && (payload.label === undefined || typeof payload.label === 'string')),
      handle: async (payload = {}) => {
        const summary = await this.persistence.createRecoveryPoint(payload.label ?? '手动恢复点');
        await this.persistence.checkpoint();
        return { result: summary };
      },
    });
    this.router.registerCommand<{ id: string }, { id: string }>('core.persistence', {
      type: 'system.recovery.restore',
      validate: (payload): payload is { id: string } => isRecord(payload) && typeof payload.id === 'string',
      handle: async (payload, envelope) => {
        const recovery = await this.persistence.readRecoveryPoint(payload.id);
        await this.persistence.createRecoveryPoint('恢复操作前');
        const id = await this.transactions.replaceDocument(
          recovery.store.document,
          recovery.history,
          envelope,
          'recovery',
        );
        this.persistence.setProjectPlugins(recovery.projectPlugins ?? []);
        await this.persistence.checkpoint();
        return { result: { id } };
      },
    });
    this.router.registerCommand<InteractionBeginRequest>('core.interactions', {
      type: 'interaction.begin',
      validate: (payload): payload is InteractionBeginRequest =>
        isRecord(payload) && payload.mode !== 'idle' && isInteractionMode(payload.mode) &&
        (payload.sessionId === undefined || typeof payload.sessionId === 'string'),
      handle: (payload, envelope) => {
        return { result: this.interactions.begin(payload.mode, envelope.sourcePlugin, payload.sessionId ?? envelope.id) };
      },
    });
    this.router.registerCommand<InteractionEndRequest | undefined>('core.interactions', {
      type: 'interaction.end',
      validate: (payload): payload is InteractionEndRequest | undefined =>
        payload === undefined ||
        (isRecord(payload) &&
          (payload.mode === undefined || (payload.mode !== 'idle' && isInteractionMode(payload.mode))) &&
          (payload.sessionId === undefined || typeof payload.sessionId === 'string')),
      handle: (payload = {}, envelope) => {
        const ended = this.interactions.end(envelope.sourcePlugin, payload.mode, payload.sessionId);
        return { result: { ...this.interactions.snapshot(), ended } };
      },
    });
  }
}

function countDomainRecords(domain: DomainSnapshot): number {
  return Object.values(domain.namespaces)
    .reduce((total, namespace) => total + Object.keys(namespace).length, 0);
}

function readMemorySnapshot(): RuntimeSnapshot['memory'] {
  const memory = (globalThis.performance as Performance & {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
  } | undefined)?.memory;
  return memory
    ? { used: memory.usedJSHeapSize, total: memory.totalJSHeapSize, limit: memory.jsHeapSizeLimit }
    : undefined;
}

function isProjectOpenPayload(value: unknown): value is ProjectOpenPayload {
  return isRecord(value) &&
    isRecord(value.manifest) &&
    value.manifest.kind === PROJECT_KIND &&
    value.manifest.formatVersion === 2 &&
    Array.isArray(value.manifest.plugins) && value.manifest.plugins.every(isProjectPluginDescriptor) &&
    isRecord(value.document) &&
    Number.isInteger(value.document.revision) &&
    isRecord(value.document.namespaces) &&
    isRecord(value.history) &&
    Array.isArray(value.history.undo) &&
    Array.isArray(value.history.redo) &&
    (value.origin === undefined || ['file', 'cloud', 'new', 'recovery', 'external'].includes(String(value.origin)));
}

function isProjectPluginDescriptor(value: unknown): value is ProjectPluginDescriptor {
  return isRecord(value) && typeof value.id === 'string' && typeof value.version === 'string' &&
    typeof value.available === 'boolean' && Array.isArray(value.namespaces) &&
    value.namespaces.every((namespace) => typeof namespace === 'string') &&
    (Number.isSafeInteger(value.dataVersion) && Number(value.dataVersion) >= 1);
}

function isPersonalPreferenceReadRequest(value: unknown): value is PersonalPreferenceReadRequest {
  return isRecord(value) && typeof value.key === 'string';
}

function isPersonalPreferenceWriteRequest(value: unknown): value is PersonalPreferenceWriteRequest {
  return isPersonalPreferenceReadRequest(value) && Object.prototype.hasOwnProperty.call(value, 'value');
}

function isPersonalTextAssetReadRequest(value: unknown): value is PersonalTextAssetReadRequest {
  return isRecord(value) && typeof value.key === 'string';
}

function isPersonalTextAssetWriteRequest(value: unknown): value is PersonalTextAssetWriteRequest {
  if (!isRecord(value) || typeof value.key !== 'string' || !isRecord(value.asset)) return false;
  const asset = value.asset;
  return asset.schemaVersion === 1 && typeof asset.text === 'string' &&
    (asset.fileName === undefined || typeof asset.fileName === 'string') &&
    typeof asset.updatedAt === 'number' && Number.isFinite(asset.updatedAt);
}

function assertPortableHistory(payload: ProjectOpenPayload): void {
  for (const entry of [...payload.history.undo, ...payload.history.redo]) {
    for (const patch of [...entry.forward, ...entry.inverse]) {
      if (patch.domain !== 'document') throw new Error('书籍文件不能把个人工作区状态写入撤销历史');
    }
  }
}

function mergeProjectCatalog(
  retained: ProjectPluginDescriptor[],
  current: ProjectPluginDescriptor[],
): ProjectPluginDescriptor[] {
  const catalog = new Map(retained.map((descriptor) => [descriptor.id, { ...descriptor, available: false }]));
  for (const descriptor of current) catalog.set(descriptor.id, descriptor);
  return [...catalog.values()].sort((left, right) => left.id.localeCompare(right.id));
}

import type { KnownCapabilityType } from '../protocols/messages.ts';
import type { CapabilityRegistry } from './capability-registry.ts';
import {
createId,
type ActionContribution,
type CapabilityProvider,
type CommandRegistration,
type PluginContext,
type PluginManifest,
type ShortcutContribution,
type ShortcutOverride,
type TaskOptions,
type UIContribution
} from './contracts.ts';
import type { DiagnosticsService } from './diagnostics.ts';
import type { LocalBufferService } from './local-buffers.ts';
import type { MessageRouter } from './message-router.ts';
import type { NetworkAccessService } from './network-access.ts';
import {
assertCapabilityPermission,
assertPermission,
assertSlotPermission
} from './permissions.ts';
import type { ResourceRegistry } from './resource-registry.ts';
import type { StateStore } from './store.ts';
import type { TaskScheduler } from './task-scheduler.ts';
import type { UIRuntime } from './ui-runtime.ts';
import type { WorkerService } from './worker-service.ts';

interface PluginContextServices {
  resources: ResourceRegistry;
  router: MessageRouter;
  capabilities: CapabilityRegistry;
  store: StateStore;
  ui: UIRuntime;
  tasks: TaskScheduler;
  workers: WorkerService;
  network: NetworkAccessService;
  diagnostics: DiagnosticsService;
  localBuffers: LocalBufferService;
  isAdmitted(owner: string): boolean;
  isCurrent(owner: string): boolean;
  canRequestCapability(owner: string, key: string): boolean;
  canDispatch(owner: string, command: string): boolean;
  canAsk(owner: string, query: string): boolean;
}

export function createPluginContext(manifest: PluginManifest, services: PluginContextServices): PluginContext {
  const owner = manifest.id;
  const assertAdmitted = () => {
    if (!services.isAdmitted(owner)) throw new Error(`Plugin ${owner} admission is closed`);
  };
  const requestCapability = <TResult = unknown>(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<TResult> => {
    if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
    if (!services.canRequestCapability(owner, key)) throw new Error(`${owner} did not declare capability ${key}`);
    assertCapabilityPermission(manifest, key);
    return services.capabilities.request<TResult>(key, input, signal);
  };
  const requestAllCapabilities = <TResult = unknown>(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<TResult[]> => {
    if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
    if (!services.canRequestCapability(owner, key)) throw new Error(`${owner} did not declare capability ${key}`);
    assertCapabilityPermission(manifest, key);
    return services.capabilities.requestAll<TResult>(key, input, signal);
  };
  let activeMessage: Parameters<MessageRouter['dispatch']>[3];
  let shortcutOverridesTracked = false;
  let networkLeaseActive = false;
  const assertDeclared = (collection: string[], value: string, kind: string) => {
    if (!services.isCurrent(owner)) throw new Error(`Plugin ${owner} admission is closed`);
    if (!collection.includes(value)) throw new Error(`${owner} did not declare ${kind} ${value}`);
  };
  const track = (kind: Parameters<ResourceRegistry['track']>[1], dispose: () => void | Promise<void>) => {
    services.resources.track(owner, kind, dispose);
  };
  const trackedLease = (
    kind: 'timer' | 'listener' | 'file' | 'other',
    dispose: () => void | Promise<void>,
  ) => {
    assertAdmitted();
    let active = true;
    const untrack = services.resources.track(owner, kind, async () => {
      if (!active) return;
      active = false;
      await dispose();
    });
    return () => {
      if (!active) return;
      active = false;
      untrack();
      void Promise.resolve(dispose()).catch((error) => {
        services.diagnostics.record('error', owner, `Failed to release ${kind} resource`, error);
      });
    };
  };

  return {
    pluginId: owner,
    localBuffers: ((): PluginContext['localBuffers'] => {
      const port = services.localBuffers.forOwner(owner);
      const run = <T>(operation: () => Promise<T>): Promise<T> => {
        if (!manifest.permissions.includes('local.buffers.manage')) return Promise.reject(new Error('Local input buffer permission denied'));
        if (!services.isAdmitted(owner)) return Promise.reject(new Error('Local input buffer admission is closed'));
        const pending = operation();
        const untrack = services.resources.track(owner, 'other', () => pending.then(() => undefined, () => undefined));
        void pending.then(untrack, untrack);
        return pending;
      };
      return { version: 1 as const, list: () => run(() => port.list()), read: key => run(() => port.read(key)),
          write: value => run(() => port.write(value)), replace:(value,token)=>run(()=>port.replace(value,token)), remove: (key, token) => run(() => port.remove(key, token)) };
    })(),
    commands: {
      register: ((registration: CommandRegistration) => {
        assertAdmitted();
        assertDeclared(manifest.commands, registration.type, 'command');
        track('command', services.router.registerCommand(owner, {
          ...registration,
          // An omitted validator means a deliberately payload-free message,
          // never "accept arbitrary input".
          validate: registration.validate ?? ((payload: unknown): payload is undefined => payload === undefined),
          prepare:registration.prepare?{version:1,run:(payload,envelope)=>{let work!:Promise<unknown>;withActiveMessage(envelope,()=>{work=registration.prepare!.run(payload,envelope);});return work;}}:undefined,
          handle: (payload, envelope,prepared) => withActiveMessage(envelope, () =>
            registration.handle(payload as never, envelope as never,prepared)),
        }));
      }) as PluginContext['commands']['register'],
      dispatch: ((type: string, payload?: unknown) => {
        if (!services.canDispatch(owner, type)) throw new Error(`${owner} did not declare dispatched command ${type}`);
        return services.router.dispatch(type, payload, owner, activeMessage);
      }) as PluginContext['commands']['dispatch'],
      invoke: ((type: string, payload?: unknown) => {
        if (!services.canDispatch(owner, type)) throw new Error(`${owner} did not declare invoked command ${type}`);
        return services.router.invoke(type, payload, owner, activeMessage);
      }) as PluginContext['commands']['invoke'],
      invokeDynamic: (type, payload) => {
        if (!services.canDispatch(owner, type)) throw new Error(`${owner} did not declare invoked command ${type}`);
        return services.router.invoke(type, payload, owner, activeMessage);
      },
      defer: ((type: string, payload?: unknown) => {
        if (!services.canDispatch(owner, type)) throw new Error(`${owner} did not declare deferred command ${type}`);
        services.router.defer(type, payload, owner, activeMessage);
      }) as PluginContext['commands']['defer'],
    },
    events: {
      subscribe: (type, listener) => {
        assertAdmitted();
        assertDeclared(manifest.events, type, 'event subscription');
        track('event', services.router.subscribeEvent(owner, type, (envelope) =>
          withActiveMessage(envelope, () => listener(envelope as never))));
      },
    },
    queries: {
      register: (registration) => {
        assertAdmitted();
        assertDeclared(manifest.queries, registration.type, 'query');
        track('query', services.router.registerQuery(owner, {
          ...registration,
          validate: registration.validate ?? ((payload: unknown): payload is never => payload === undefined),
        }));
      },
      ask: (type: import('../protocols/messages.ts').KnownQueryType, payload?: unknown) => {
        if (!services.canAsk(owner, type)) throw new Error(`${owner} did not declare consumed query ${type}`);
        return services.router.ask(type, payload, owner);
      },
    },
    signals: {
      emit: (type, payload, parent) => {
        assertDeclared(manifest.signals, type, 'signal');
        services.router.emitSignal(type, payload, owner, parent ?? activeMessage);
      },
      subscribe: (type, listener) => {
        assertAdmitted();
        assertDeclared(manifest.signals, type, 'signal subscription');
        track('signal', services.router.subscribeSignal(owner, type, (envelope) =>
          withActiveMessage(envelope, () => listener(envelope as never))));
      },
    },
    capabilities: {
      provide: <TInput, TResult>(provider: CapabilityProvider<TInput, TResult>) => {
        assertAdmitted();
        assertDeclared(manifest.providesCapabilities, provider.key, 'capability');
        track('capability', services.capabilities.register(owner, provider));
      },
      request: requestCapability,
      requestDynamic: requestCapability,
      requestAllDynamic: requestAllCapabilities,
      requestAll: requestAllCapabilities,

    },
    resources: {
      track: trackedLease,
      timeout: (callback, delayMs) => {
        assertAdmitted();
        let active = true;
        let untrack: () => void = () => undefined;
        const handle = setTimeout(() => {
          if (!active) return;
          active = false;
          untrack();
          callback();
        }, Math.max(0, delayMs));
        untrack = services.resources.track(owner, 'timer', () => {
          if (!active) return;
          active = false;
          clearTimeout(handle);
        });
        return () => {
          if (!active) return;
          active = false;
          clearTimeout(handle);
          untrack();
        };
      },
      interval: (callback, delayMs) => {
        assertAdmitted();
        let active = true;
        const handle = setInterval(() => {
          if (active) callback();
        }, Math.max(1, delayMs));
        const untrack = services.resources.track(owner, 'timer', () => {
          if (!active) return;
          active = false;
          clearInterval(handle);
        });
        return () => {
          if (!active) return;
          active = false;
          clearInterval(handle);
          untrack();
        };
      },
    },
    store: {
      readNamespace: (namespace) => {
        assertPermission(manifest, 'store.own.read', `read namespace ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.readNamespace(manifest.namespaceDomains[namespace] ?? 'document', namespace);
      },
      readPrefix: (namespace, prefix) => {
        assertPermission(manifest, 'store.own.read', `read namespace prefix ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.readNamespacePrefix(
          manifest.namespaceDomains[namespace] ?? 'document',
          namespace,
          prefix,
        );
      },
      readKeyRange: (namespace, startInclusive, endExclusive, includePrevious = false) => {
        assertPermission(manifest, 'store.own.read', `read namespace key range ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.readNamespaceKeyRange(
          manifest.namespaceDomains[namespace] ?? 'document',
          namespace,
          startInclusive,
          endExclusive,
          includePrevious,
        );
      },
      readValue: (namespace, key) => {
        assertPermission(manifest, 'store.own.read', `read ${namespace}.${key}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.readValue(manifest.namespaceDomains[namespace] ?? 'document', namespace, key);
      },
      count: (namespace) => {
        assertPermission(manifest, 'store.own.read', `count namespace ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.countNamespace(manifest.namespaceDomains[namespace] ?? 'document', namespace);
      },
      revision: (namespace) => {
        assertPermission(manifest, 'store.own.read', `read namespace revision ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.getNamespaceRevision(manifest.namespaceDomains[namespace] ?? 'document', namespace);
      },
      changes: (namespace, sinceRevision) => {
        assertPermission(manifest, 'store.own.read', `read namespace changes ${namespace}`);
        assertDeclared(manifest.namespaces, namespace, 'namespace');
        return services.store.getNamespaceChanges(
          manifest.namespaceDomains[namespace] ?? 'document',
          namespace,
          sinceRevision,
        );
      },
    },
    ui: {
      contribute: (contribution: UIContribution) => {
        assertAdmitted();
        assertDeclared(manifest.ui, contribution.id, 'UI contribution');
        assertSlotPermission(manifest, contribution.slot);
        if (contribution.command && !services.canDispatch(owner, contribution.command)) {
          throw new Error(`${owner} did not declare UI command ${contribution.command}`);
        }
        if (contribution.settings) {
          assertDeclared(manifest.commands, contribution.settings.openCommand, 'settings open command');
        }
        track('ui', services.ui.contribute(owner, contribution));
      },
      action: (contribution: ActionContribution) => {
        assertAdmitted();
        assertDeclared(manifest.actions, contribution.id, 'action contribution');
        assertPermission(manifest, 'ui.action.register', `register action ${contribution.id}`);
        if (!services.canDispatch(owner, contribution.command)) {
          throw new Error(`${owner} did not declare action command ${contribution.command}`);
        }
        if (contribution.localTool?.version === 2) {
          assertDeclared(manifest.commands, contribution.localTool.command, 'local action command');
        }
        track('action', services.ui.registerAction(owner, contribution));
      },
      shortcut: (shortcut: ShortcutContribution) => {
        assertAdmitted();
        assertDeclared(manifest.shortcuts, shortcut.id, 'shortcut');
        assertPermission(manifest, 'ui.shortcut.register', `register shortcut ${shortcut.id}`);
        if (shortcut.command && !services.canDispatch(owner, shortcut.command)) {
          throw new Error(`${owner} did not declare shortcut command ${shortcut.command}`);
        }
        track('shortcut', services.ui.registerShortcut(owner, shortcut));
      },
      validateShortcutOverrides: (overrides: ShortcutOverride[]) =>
        (assertPermission(manifest, 'ui.shortcut.override', 'validate shortcut overrides'),
        services.ui.validateShortcutOverrides(owner, overrides)),
      shortcutOverrides: (overrides: ShortcutOverride[]) => {
        assertAdmitted();
        assertPermission(manifest, 'ui.shortcut.override', 'set shortcut overrides');
        if (!shortcutOverridesTracked) {
          shortcutOverridesTracked = true;
          track('shortcut', () => {
            services.ui.clearShortcutOverrides(owner);
            shortcutOverridesTracked = false;
          });
        }
        services.ui.setShortcutOverrides(owner, overrides);
      },
      theme: (definition) => {
        assertAdmitted();
        assertDeclared(manifest.themes, definition.id, 'theme');
        assertPermission(manifest, 'ui.theme.manage', `register theme ${definition.id}`);
        track('ui', services.ui.registerTheme(owner, definition));
      },
      activateTheme: (id, overrides) => {
        assertAdmitted();
        assertDeclared(manifest.themes, id, 'theme');
        assertPermission(manifest, 'ui.theme.manage', `activate theme ${id}`);
        services.ui.activateTheme(owner, id, overrides);
      },
      activateSurface: (slot, contributionId, closeCommand, yieldCommand) => {
        assertAdmitted();
        assertDeclared(manifest.ui, contributionId, 'UI contribution');
        assertSlotPermission(manifest, slot);
        if (closeCommand && !services.canDispatch(owner, closeCommand)) {
          throw new Error(`${owner} did not declare close command ${closeCommand}`);
        }
        if (yieldCommand && !services.canDispatch(owner, yieldCommand)) {
          throw new Error(`${owner} did not declare yield command ${yieldCommand}`);
        }
        services.ui.activateSurface(owner, slot, contributionId, closeCommand, yieldCommand);
      },
      deactivateSurface: (slot, contributionId) => {
        assertDeclared(manifest.ui, contributionId, 'UI contribution');
        assertSlotPermission(manifest, slot);
        services.ui.deactivateSurface(owner, slot, contributionId);
      },
    },
    tasks: {
      schedule: <TResult>(options: TaskOptions<TResult>) => {
        assertAdmitted();
        assertPermission(manifest, 'tasks.schedule', `schedule task ${options.category}`);
        const taskId=options.id??createId('task'),parent={id:taskId,correlationId:activeMessage?.correlationId??taskId,depth:(activeMessage?.depth??-1)+1};
        const handle = services.tasks.schedule(owner, {...options,id:taskId,run:(signal,report,control)=>options.run(signal,report,{
          ...control,commands:{version:2,dispatch:((type:string,payload?:unknown)=>{
            signal.throwIfAborted();if(!services.canDispatch(owner,type))throw new Error(`${owner} did not declare dispatched command ${type}`);
            return services.router.dispatch(type,payload,owner,{...parent,depth:0});
          }) as PluginContext['commands']['dispatch']},dispatch:((type:string,payload?:unknown)=>{
            signal.throwIfAborted();
            if(!services.canDispatch(owner,type))throw new Error(`${owner} did not declare dispatched command ${type}`);
            return services.router.dispatch(type,payload,owner,parent);
          }) as PluginContext['commands']['dispatch'],
        })});
        const release = services.resources.track(owner, 'task', () => handle.cancel());
        void handle.result.then(release, release);
        return handle;
      },
    },
    workers: {
      available: () => services.workers.isAvailable(),
      runCooperative: <TResult>(type: string, run: (signal: AbortSignal) => Promise<TResult>, signal?: AbortSignal) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} is stopping; worker admission is closed`));
        assertPermission(manifest, 'workers.run', `run cooperative job ${type}`);
        assertDeclared(manifest.workerJobs, type, 'worker job');
        const controller = new AbortController();
        const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
        const release = services.resources.track(owner, 'worker', () => controller.abort());
        return services.workers.runCooperative(owner, type, run, active).finally(release);
      },
      run: <TResult>(type: string, payload?: unknown, signal?: AbortSignal, transfer?: Transferable[]) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} is stopping; worker admission is closed`));
        assertPermission(manifest, 'workers.run', `run background job ${type}`);
        assertDeclared(manifest.workerJobs, type, 'worker job');
        const controller = new AbortController();
        const relayAbort = () => controller.abort(signal?.reason);
        signal?.addEventListener('abort', relayAbort, { once: true });
        if (signal?.aborted) relayAbort();
        const release = services.resources.track(owner, 'worker', () => controller.abort());
        return services.workers.run<TResult>(owner, type, payload, controller.signal, transfer).finally(() => {
          signal?.removeEventListener('abort', relayAbort);
          release();
        });
      },
    },
    network: {
      admission:()=>{assertPermission(manifest,'network.ai.generate','inspect own network admission');return services.network.admission(owner);},
      configureOrigins: (endpoints) => {
        assertAdmitted();
        assertPermission(manifest, 'network.origin.manage', 'configure approved AI network origins');
        const origins = services.network.configureOrigins(owner, endpoints);
        if (!networkLeaseActive) {
          networkLeaseActive = true;
          services.resources.track(owner, 'network', () => {
            networkLeaseActive = false;
            services.network.clearOwner(owner);
          });
        }
        return origins;
      },
      fetch: (input, init,guard) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
        assertPermission(manifest, 'network.ai.generate', 'perform AI network request');
        return services.network.request(owner, 'generate', input, init,guard);
      },
      embed: (input, init) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
        assertPermission(manifest, 'network.ai.embed', 'perform remote embedding request');
        return services.network.request(owner, 'embed', input, init);
      },
      sync: (input, init) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
        assertPermission(manifest, 'network.cloud.sync', 'perform cloud synchronization request');
        return services.network.request(owner, 'sync', input, init);
      },
      downloadLocalModelAsset: (asset, signal) => {
        if (!services.isAdmitted(owner)) return Promise.reject(new Error(`Plugin ${owner} admission is closed`));
        assertPermission(manifest, 'network.ai.model', 'download an approved local AI model asset');
        return services.network.downloadLocalModelAsset(owner, asset, signal);
      },
    },
    diagnostics: {
      info: (message, detail) => services.diagnostics.record('info', owner, message, detail),
      warn: (message, detail) => services.diagnostics.record('warn', owner, message, detail),
      error: (message, detail) => services.diagnostics.record('error', owner, message, detail),
    },
  };

  function withActiveMessage<TResult>(
    envelope: Parameters<MessageRouter['dispatch']>[3],
    invoke: () => TResult,
  ): TResult {
    const previous = activeMessage;
    activeMessage = envelope;
    try {
      const result = invoke();
      if (result && typeof (result as unknown as PromiseLike<unknown>).then === 'function') {
        return Promise.resolve(result).finally(() => {
          activeMessage = previous;
        }) as TResult;
      }
      activeMessage = previous;
      return result;
    } catch (error) {
      activeMessage = previous;
      throw error;
    }
  }
}


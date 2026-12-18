import type { KnownCapabilityType } from '../protocols/messages.ts';
import { assertNotAborted } from '../services/async-control.ts';
import { isRecord,type CapabilityProvider,type PatchOperation } from './contracts.ts';

interface RegisteredProvider extends CapabilityProvider {
  owner: string;
}

export class CapabilityRegistry {
  private readonly providers = new Map<string, RegisteredProvider[]>();
  private readonly listeners = new Set<() => void>();
  private readonly suspendedOwners = new Set<string>();
  private readonly inFlight = new Map<string, Set<Promise<unknown>>>();
  private readonly controllers = new Map<string, Set<AbortController>>();
  private version = 0;
  private readonly patchGrants = new WeakMap<object, { owner: string; signature: string; generation: number }>();
  private readonly ownerGenerations = new Map<string, number>();

  isAuthorizedPatch = (patch: PatchOperation, owner: string): boolean => {
    const grant = this.patchGrants.get(patch);
    return grant?.owner === owner && !this.suspendedOwners.has(owner) &&
      grant.generation === (this.ownerGenerations.get(owner) ?? 0) && grant.signature === JSON.stringify(patch);
  };

  consumePatchGrant = (patch: PatchOperation, owner: string): boolean => {
    if (!this.isAuthorizedPatch(patch, owner)) return false;
    this.patchGrants.delete(patch);
    return true;
  };

  private authorizePlan(result: unknown, owner: string): unknown {
    if (!isRecord(result) || !Array.isArray(result.patches)) return result;
    for (const patch of result.patches as PatchOperation[]) {
      if (!isRecord(patch)) throw new Error('Invalid capability patch plan');
      const schemaOwner = patch.schemaOwner ?? owner;
      if (schemaOwner !== owner && !this.isAuthorizedPatch(patch, schemaOwner)) {
        throw new Error(`Capability provider ${owner} cannot authorize patches for ${schemaOwner}`);
      }
      patch.schemaOwner = schemaOwner;
      this.patchGrants.set(patch, { owner: schemaOwner, signature: JSON.stringify(patch), generation: this.ownerGenerations.get(schemaOwner) ?? 0 });
    }
    return result;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getVersion = (): number => this.version;

  register<TInput = unknown, TResult = unknown>(
    owner: string,
    provider: CapabilityProvider<TInput, TResult>,
  ): () => void {
    const list = this.providers.get(provider.key) ?? [];
    if (list.some((item) => item.owner === owner)) {
      throw new Error(`${owner} already provides ${provider.key}`);
    }
    const registered = { ...provider, owner } as RegisteredProvider;
    list.push(registered);
    list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.owner.localeCompare(b.owner));
    this.providers.set(provider.key, list);
    this.bump();
    return () => {
      const current = this.providers.get(provider.key) ?? [];
      const next = current.filter((item) => item !== registered);
      if (next.length > 0) this.providers.set(provider.key, next);
      else this.providers.delete(provider.key);
      this.bump();
    };
  }

  has(key: string): boolean {
    return this.availableProviders(key).length > 0;
  }

  async request<TResult>(key: string, input?: unknown, signal?: AbortSignal): Promise<TResult> {
    assertNotAborted(signal);
    const provider = this.availableProviders(key)[0];
    if (!provider) throw new Error(`Capability unavailable: ${key}`);
    return (await this.invoke(provider, input, signal)) as TResult;
  }

  requestDynamic<TResult = unknown>(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<TResult> {
    return this.request<TResult>(key, input, signal);
  }

  requestSync<TResult>(key: string, input?: unknown): TResult {
    const provider = this.availableProviders(key)[0];
    if (!provider) throw new Error(`Capability unavailable: ${key}`);
    const result = provider.invoke(input);
    if (result instanceof Promise || (result && typeof (result as PromiseLike<unknown>).then === 'function')) {
      throw new Error(`Capability ${key} is asynchronous and cannot run in an interaction frame`);
    }
    return this.authorizePlan(result, provider.owner) as TResult;
  }

  async requestAll<TResult>(key: string, input?: unknown, signal?: AbortSignal): Promise<TResult[]> {
    assertNotAborted(signal);
    const providers = this.availableProviders(key);
    return Promise.all(
      providers.map(async (provider) => {
        assertNotAborted(signal);
        return (await this.invoke(provider, input, signal)) as TResult;
      }),
    );
  }

  resumeOwner(owner: string): void {
    if (!this.suspendedOwners.delete(owner)) return;
    this.bump();
  }

  /** Reject new calls, abort cooperative calls, then wait until every provider invocation settles. */
  async suspendOwner(owner: string): Promise<void> {
    const changed = !this.suspendedOwners.has(owner);
    this.suspendedOwners.add(owner);
    if (changed) this.ownerGenerations.set(owner, (this.ownerGenerations.get(owner) ?? 0) + 1);
    if (changed) this.bump();
    for (const controller of this.controllers.get(owner) ?? []) {
      controller.abort(new DOMException(`Capability provider ${owner} is stopping`, 'AbortError'));
    }
    const pending = [...this.inFlight.get(owner) ?? []];
    if (pending.length > 0) await Promise.allSettled(pending);
  }

  list(): Array<{ key: string; providers: string[] }> {
    return [...this.providers.entries()].map(([key, providers]) => ({
      key,
      providers: providers.filter((provider) => !this.suspendedOwners.has(provider.owner))
        .map((provider) => provider.owner),
    })).filter((item) => item.providers.length > 0);
  }

  private availableProviders(key: string): RegisteredProvider[] {
    return (this.providers.get(key) ?? []).filter((provider) => !this.suspendedOwners.has(provider.owner));
  }

  private invoke(provider: RegisteredProvider, input: unknown, signal?: AbortSignal): Promise<unknown> {
    if (this.suspendedOwners.has(provider.owner)) {
      return Promise.reject(new Error(`Capability unavailable: ${provider.key}`));
    }
    const controller = new AbortController();
    // Returned streams still belong to the caller after invoke resolves.
    // Native composition preserves cancellation without a relay listener that
    // would otherwise be detached before the provider finishes reading bytes.
    const invocationSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const controllers = this.controllers.get(provider.owner) ?? new Set<AbortController>();
    controllers.add(controller);
    this.controllers.set(provider.owner, controllers);

    let operation: Promise<unknown>;
    try {
      operation = Promise.resolve(provider.invoke(input, invocationSignal));
    } catch (error) {
      operation = Promise.reject(error);
    }
    const tracked = operation.then(result => this.authorizePlan(result, provider.owner)).finally(() => {
      controllers.delete(controller);
      if (controllers.size === 0) this.controllers.delete(provider.owner);
      const ownerCalls = this.inFlight.get(provider.owner);
      ownerCalls?.delete(tracked);
      if (ownerCalls?.size === 0) this.inFlight.delete(provider.owner);
    });
    const ownerCalls = this.inFlight.get(provider.owner) ?? new Set<Promise<unknown>>();
    ownerCalls.add(tracked);
    this.inFlight.set(provider.owner, ownerCalls);
    return tracked;
  }

  private bump(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}

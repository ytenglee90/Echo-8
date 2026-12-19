export interface WorkerRequestMessage {
  id: string;
  type: string;
  payload: unknown;
}

export interface WorkerCancelMessage {
  id: string;
  type: 'core.worker.cancel';
}

export interface WorkerResponseMessage {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface ManagedWorkerPort {
  postMessage(message: WorkerRequestMessage | WorkerCancelMessage, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerResponseMessage>) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: (event: Event) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent<WorkerResponseMessage>) => void): void;
  removeEventListener(type: 'error' | 'messageerror', listener: (event: Event) => void): void;
  terminate(): void;
}

export type ManagedWorkerFactory = () => ManagedWorkerPort;

interface PendingWorkerRequest {
  owner: string;
  resolve(value: unknown): void;
  reject(reason: unknown): void;
  signal?: AbortSignal;
  abort?: () => void;
}

export class WorkerUnavailableError extends Error {
  constructor() {
    super('Managed background worker is unavailable');
    this.name = 'WorkerUnavailableError';
  }
}

/**
 * Owns the application background worker and keeps feature plugins away from
 * raw Worker construction, listeners, termination and cross-owner jobs.
 */
export class WorkerService {
  private readonly factory?: ManagedWorkerFactory;
  private readonly workers = new Map<string, { port: ManagedWorkerPort; failure: () => void }>();
  private sequence = 0;
  private readonly pending = new Map<string, PendingWorkerRequest>();
  private readonly cooperative = new Map<string, Set<AbortController>>();

  constructor(factory?: ManagedWorkerFactory) {
    this.factory = factory;
  }

  isAvailable(): boolean {
    return Boolean(this.factory);
  }

  /** Owned cooperative fallback for runtimes without a native Worker. */
  async runCooperative<TResult>(owner: string, type: string,
    run: (signal: AbortSignal) => Promise<TResult>, signal?: AbortSignal): Promise<TResult> {
    if (!type.startsWith(`${owner}.`)) throw new Error(`Worker job ${type} is outside owner ${owner}`);
    const controller = new AbortController();
    const active = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
    active.throwIfAborted();
    const owners = this.cooperative.get(owner) ?? new Set<AbortController>();
    owners.add(controller); this.cooperative.set(owner, owners);
    try {
      const result = await run(active);
      active.throwIfAborted();
      return result;
    } finally {
      owners.delete(controller);
      if (!owners.size) this.cooperative.delete(owner);
    }
  }

  run<TResult>(
    owner: string,
    type: string,
    payload: unknown,
    signal?: AbortSignal,
    transfer: Transferable[] = [],
  ): Promise<TResult> {
    if (!this.factory) return Promise.reject(new WorkerUnavailableError());
    if (!type.startsWith(`${owner}.`)) {
      return Promise.reject(new Error(`Worker job ${type} is outside owner ${owner}`));
    }
    if (signal?.aborted) return Promise.reject(abortReason(signal));
    let worker: ManagedWorkerPort;
    try { worker = this.ensureWorker(owner); }
    catch (error) { return Promise.reject(error); }
    const id = `${owner}:worker:${Date.now().toString(36)}:${(this.sequence += 1).toString(36)}`;
    const result = new Promise<TResult>((resolve, reject) => {
      const pending: PendingWorkerRequest = {
        owner,
        resolve: (value) => resolve(value as TResult),
        reject,
        signal,
      };
      if (signal) {
        pending.abort = () => {
          if (!this.pending.delete(id)) return;
          try { worker.postMessage({ id, type: 'core.worker.cancel' }); }
          catch { /* The owner may already be shutting down. */ }
          reject(abortReason(signal));
        };
        signal.addEventListener('abort', pending.abort, { once: true });
      }
      this.pending.set(id, pending);
      try {
        worker.postMessage({ id, type, payload }, transfer);
      } catch (error) {
        this.settle(id, false, error);
      }
    });
    return result;
  }

  cancelOwner(owner: string): void {
    for (const controller of this.cooperative.get(owner) ?? []) controller.abort(new DOMException('Plugin stopped', 'AbortError'));
    this.failOwner(owner, new DOMException('Plugin stopped', 'AbortError'));
    // A separate port per owner lets lifecycle cancellation stop actual CPU/WASM
    // work without destroying another plugin's queues, sessions or model.
    this.detachWorker(owner);
  }

  private failOwner(owner: string, reason: unknown): void {
    for (const [id, pending] of [...this.pending]) {
      if (pending.owner !== owner) continue;
      this.pending.delete(id);
      pending.reject(reason);
      this.cleanupPending(pending);
    }
  }

  dispose(): void {
    for (const owner of this.cooperative.keys()) this.cancelOwner(owner);
    this.failAll(new DOMException('Background worker disposed', 'AbortError'));
    for (const owner of this.workers.keys()) this.detachWorker(owner);
  }

  private readonly handleMessage = (event: MessageEvent<WorkerResponseMessage>) => {
    const response = event.data;
    if (!response || typeof response.id !== 'string' || typeof response.ok !== 'boolean') return;
    this.settle(
      response.id,
      response.ok,
      response.ok ? response.result : new Error(response.error || 'Background worker job failed'),
    );
  };

  private ensureWorker(owner: string): ManagedWorkerPort {
    const current = this.workers.get(owner);
    if (current) return current.port;
    const worker = this.factory!();
    const failure = () => {
      this.failOwner(owner, new Error('Background worker stopped unexpectedly'));
      this.detachWorker(owner);
    };
    worker.addEventListener('message', this.handleMessage);
    worker.addEventListener('error', failure);
    worker.addEventListener('messageerror', failure);
    this.workers.set(owner, { port: worker, failure });
    return worker;
  }

  private settle(id: string, ok: boolean, value: unknown): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    this.cleanupPending(pending);
    if (ok) pending.resolve(value);
    else pending.reject(value);
  }

  private failAll(reason: unknown): void {
    for (const pending of this.pending.values()) {
      this.cleanupPending(pending);
      pending.reject(reason);
    }
    this.pending.clear();
  }

  private cleanupPending(pending: PendingWorkerRequest): void {
    if (pending.signal && pending.abort) pending.signal.removeEventListener('abort', pending.abort);
  }

  private detachWorker(owner: string): void {
    const worker = this.workers.get(owner);
    if (!worker) return;
    this.workers.delete(owner);
    worker.port.removeEventListener('message', this.handleMessage);
    worker.port.removeEventListener('error', worker.failure);
    worker.port.removeEventListener('messageerror', worker.failure);
    worker.port.terminate();
  }
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Background worker job cancelled', 'AbortError');
}

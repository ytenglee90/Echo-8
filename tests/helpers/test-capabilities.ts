import type { PluginContext } from '../../src/core/contracts.ts';
import type { CapabilityRequest,CapabilityRequestAll,KnownCapabilityType } from '../../src/protocols/messages.ts';

type RawRequest = (key: KnownCapabilityType, input?: unknown, signal?: AbortSignal) => unknown;
type RawRequestAll = (key: KnownCapabilityType, input?: unknown, signal?: AbortSignal) => unknown[] | Promise<unknown[]>;
type Capabilities = PluginContext['capabilities'];
interface TestTransport {
  request?(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): unknown;
  requestAll?(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): unknown[] | Promise<unknown[]>;
  provide?: Capabilities['provide'];
}

/** A complete current SDK port backed by deterministic fixture providers. */
export function testCapabilities(transport: TestTransport): Capabilities {
  const request = transport.request ?? ((key: string) => Promise.reject(new Error('Capability unavailable: ' + key)));
  const requestAll = transport.requestAll ?? (() => Promise.resolve([]));
  return {
    provide: transport.provide ?? (() => undefined),
    request: (async (...args: Parameters<RawRequest>) => Reflect.apply(request,transport,args)) as CapabilityRequest,
    requestAll: (async (...args: Parameters<RawRequestAll>) => Reflect.apply(requestAll,transport,args)) as CapabilityRequestAll,
    requestDynamic<T>(this: Capabilities, key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<T> {
      return Reflect.apply(this.request, this, [key, input, signal]);
    },
    requestAllDynamic<T>(this: Capabilities, key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<T[]> {
      return Reflect.apply(this.requestAll, this, [key, input, signal]);
    },
  };
}

'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ViewClient } from '../core/contracts.ts';
import type { ConnectionNodeGeometry, ConnectionTargetV2, ConnectionTargetsRequest } from '../protocols/connections.ts';

/** Providers own bounds; consumers supply only current geometry, never inspect foreign records. */
export function useConnectionTargets(client: ViewClient, nodes: ReadonlyMap<string, ConnectionNodeGeometry>, membership?: ConnectionTargetsRequest['membership']): ConnectionTargetV2[] {
  const capabilities = useSyncExternalStore(client.subscribeCapabilities, client.getCapabilityVersion, () => 0);
  const [version, setVersion] = useState(0);
  useEffect(() => client.subscribeSignal('connection.targets.invalidated', () => setVersion(value => value + 1)), [client]);
  return useMemo(() => {
    return (['connections.targets@1','connections.targets@2'] as const).flatMap(key => {
      try { return client.requestSync<ConnectionTargetV2[]>(key, { nodes: [...nodes.values()], membership }); } catch { return []; }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Provider lifecycle and invalidation revisions explicitly expire the read cache.
  }, [capabilities, client, nodes, version, membership]);
}

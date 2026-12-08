import type { PluginContext } from '../core/contracts.ts';
import type { CanvasOverviewEntity, CanvasOverviewEntityV2, CanvasOverviewRequest } from '../protocols/canvas.ts';

/** Combine all active owners; V2 wins by stable ID when an owner offers both versions. */
export async function readCanvasOverview(
  capabilities: Pick<PluginContext['capabilities'], 'requestAll'>,
  request: CanvasOverviewRequest,
  signal?: AbortSignal,
): Promise<CanvasOverviewEntityV2[]> {
  const [legacy, current] = await Promise.all([
    capabilities.requestAll<CanvasOverviewEntity[]>('canvas.overview@1', request, signal),
    capabilities.requestAll<CanvasOverviewEntityV2[]>('canvas.overview@2', request, signal),
  ]);
  return [...new Map([...legacy.flat(), ...current.flat()].map(entity => [entity.id, entity])).values()];
}

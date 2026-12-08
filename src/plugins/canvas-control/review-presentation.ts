import type { PluginContext } from '../../core/contracts.ts';
import type { CanvasControlReviewV2 } from '../../protocols/canvas-control.ts';
import { readControlReviewStatus, type StoredControlReview } from './task-state.ts';

/** Bounded metadata projection for the existing review surface; never reads original bodies. */
export async function controlReviewPresentation(context: PluginContext, draft: StoredControlReview, applying: boolean): Promise<CanvasControlReviewV2> {
  const executionStatus = applying ? 'applying' : await readControlReviewStatus(context, draft).catch(() => 'unavailable' as const);
  return { ...structuredClone(draft.review), executionStatus, expiresAt: draft.snapshot.expiresAt,
    createdIds: [...(draft.createdIds ?? [])],
    before: Object.fromEntries(draft.snapshot.nodes.map(node => [node.id, {
      title: node.title, x: node.x, y: node.y, width: node.width, height: node.height,
      color: node.titleColor, presentation: node.presentation ?? 'card', textLength: node.length,
    }])),
  };
}

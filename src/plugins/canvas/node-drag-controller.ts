import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { CameraState,CanvasSnapPreview,DragPreview } from '../../protocols/canvas.ts';
import { type ConnectionNodeGeometry } from '../../protocols/connections.ts';
import type { ContentSummary,NodePosition } from '../../protocols/content.ts';
import type { GroupDropTarget,GroupDropTargetRequest,GroupMembershipDropRequest,GroupMembershipPreview } from '../../protocols/groups.ts';
import type { SelectionMode } from '../../protocols/selection.ts';
import { includesJunctionMoves,moveCanvasEntities,selectedJunctionOrigins } from '../../ui/mixed-canvas-move.ts';
import { dragOriginFor,modifierMode,screenToWorld,selectionAfterPointer } from './surface-geometry.ts';

export interface DragSession {
  primaryId: string;
  selectionMode: SelectionMode;
  pointerX: number;
  pointerY: number;
  latestClientX: number;
  latestClientY: number;
  origins: NodePosition[];
  latest: NodePosition[];
  moved: boolean;
  duplicateOnCommit?: boolean;
  toggleOnClick?: boolean;
}

export interface PendingNodeDrag {
  primaryId: string;
  selectionMode: SelectionMode;
  pointerId: number;
  startX: number;
  startY: number;
  latestX: number;
  latestY: number;
  released: boolean;
  cancelled: boolean;
  membershipActiveOnRelease?: boolean;
  duplicateOnCommit?: boolean;
  toggleOnClick?: boolean;
}

export function referenceSourceIds(primaryId: string, positions: readonly NodePosition[]): string[] {
  return [...new Set([primaryId, ...positions.map((position) => position.id)])];
}

interface NodeDragContext {
  movableGeometry: Map<string, ConnectionNodeGeometry>;
  client: ViewClient;
  nodes: ContentSummary[];
  nodeById: ReadonlyMap<string, ContentSummary>;
  commitReferenceDrop: (sourceIds: string[], clientX: number, clientY: number) => boolean;
  surfaceRef: RefObject<HTMLDivElement | null>;
  cameraRef: RefObject<CameraState>;
  membershipPreviewVisible: RefObject<boolean>;
  clearReferenceDragPreview: () => void;
  syncGroupMembershipPreview: (nodeId: string, clientX: number, clientY: number, active: boolean) => void;
  pendingDrag: RefObject<PendingNodeDrag | undefined>;
  setNodeDragActive: Dispatch<SetStateAction<boolean>>;
  setDragOriginPreview: Dispatch<SetStateAction<NodePosition[]>>;
  camera: CameraState;
  snapPositions: (positions: NodePosition[]) => NodePosition[];
  finishNodeClick: (nodeId: string, mode: SelectionMode, toggleOnClick?: boolean) => void;
  drag: RefObject<DragSession | undefined>;
  edgePan: { track: (target: Element, x: number, y: number, replay: () => void) => void; finish: (cancel?: boolean) => void; pause: () => void; offset: () => { x: number; y: number; }; };
  moveGesture: (event: ReactPointerEvent<HTMLDivElement>) => void;
  syncReferenceDragPreview: (sourceIds: string[], clientX: number, clientY: number) => void;
  panReady: boolean;
  selectedIds: string[];
  duplicateModifierActive: boolean;
  selected: Set<string>;
}

/** Pointer admission and commit policy for moving canvas entities. */
export function createNodeDragController({movableGeometry, client, nodes, nodeById, commitReferenceDrop, surfaceRef, cameraRef, membershipPreviewVisible, clearReferenceDragPreview, syncGroupMembershipPreview, pendingDrag, setNodeDragActive, setDragOriginPreview, camera, snapPositions, finishNodeClick, drag, edgePan, moveGesture, syncReferenceDragPreview, panReady, selectedIds, duplicateModifierActive, selected}: NodeDragContext) {
const commitNodeDrag = (
    primaryId: string,
    positions: NodePosition[],
    membershipActive: boolean,
    clientX: number,
    clientY: number,
    duplicateOnCommit = false,
  ) => {
    const moveNormally = () => positions.some(position => movableGeometry.get(position.id)?.kind === 'assistant')
      ? client.dispatch('interaction.end', { mode: 'dragging-node' }).then(() => client.dispatch('selection.moveEntities', { positions }))
      : moveCanvasEntities(client, positions);
    const commit = async () => {
      if (duplicateOnCommit) {
        const origin = dragOriginFor(primaryId, nodes);
        const destination = positions.find((position) => position.id === primaryId);
        if (!origin || !destination) return;
        return client.dispatch('clipboard.duplicateSelectionAt', {
          offset: { x: destination.x - origin.x, y: destination.y - origin.y },
        });
      }
      if (includesJunctionMoves(positions)) return moveNormally();
      if (!nodeById.has(primaryId)) return moveNormally();
      if (commitReferenceDrop(referenceSourceIds(primaryId, positions), clientX, clientY)) return;
      const surface = surfaceRef.current;
      if (!membershipActive || !surface) return moveNormally();
      const pointer = screenToWorld(clientX, clientY, cameraRef.current, surface);
      let target: GroupDropTarget | undefined;
      try {
        target = await client.request(
          'group.dropTarget@1',
          { nodeId: primaryId, nodeIds: positions.map(position => position.id), pointer } satisfies GroupDropTargetRequest,
        );
      } catch {
        return moveNormally();
      }
      if (!target) return moveNormally();
      membershipPreviewVisible.current = true;
      client.emit('group.membership.preview', { nodeId: primaryId, nodeIds: positions.map(position => position.id), pointer, active: true } satisfies GroupMembershipPreview);
      return client.dispatch('group.membership.drop', {
        nodeId: primaryId,
        nodeIds: positions.map(position => position.id),
        positions,
        pointer,
        target,
      } satisfies GroupMembershipDropRequest);
    };
    void commit().finally(() => {
      clearReferenceDragPreview();
      syncGroupMembershipPreview('', 0, 0, false);
      if (!duplicateOnCommit && (includesJunctionMoves(positions) || positions.some(position => movableGeometry.get(position.id)?.kind === 'assistant'))) { client.emit('canvas.drag.preview', { clear: true }); return; }
      return client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
    });
  };

  const activateNodeDrag = (request: PendingNodeDrag, ids: string[]) => {
    if (request.cancelled) return;
    const included = new Set(ids);
    const origins = [...[...movableGeometry.values()].filter(item => included.has(item.id)).map(item => ({ id: item.id, x: item.x, y: item.y })), ...selectedJunctionOrigins(client, included)];
    if (pendingDrag.current === request) pendingDrag.current = undefined;
    if (origins.length === 0) {
      setNodeDragActive(false);
      setDragOriginPreview([]);
      clearReferenceDragPreview();
      void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
      return;
    }
    const dx = (request.latestX - request.startX) / camera.zoom;
    const dy = (request.latestY - request.startY) / camera.zoom;
    const rawLatest = origins.map((origin) => ({ ...origin, x: origin.x + dx, y: origin.y + dy }));
    const moved = Math.abs(dx) + Math.abs(dy) > 2;
    const latest = moved ? snapPositions(rawLatest) : rawLatest;
    if (request.released) {
      setNodeDragActive(false);
      setDragOriginPreview([]);
      client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
      if (moved) {
        commitNodeDrag(
          request.primaryId,
          latest,
          request.membershipActiveOnRelease === true,
          request.latestX,
          request.latestY,
          request.duplicateOnCommit === true,
        );
      } else {
        clearReferenceDragPreview();
        syncGroupMembershipPreview('', 0, 0, false);
        finishNodeClick(request.primaryId, request.selectionMode, request.toggleOnClick);
      }
      return;
    }
    drag.current = {
      primaryId: request.primaryId,
      selectionMode: request.selectionMode,
      pointerX: request.startX,
      pointerY: request.startY,
      latestClientX: request.latestX,
      latestClientY: request.latestY,
      origins,
      latest,
      moved,
      duplicateOnCommit: request.duplicateOnCommit,
      toggleOnClick: request.toggleOnClick,
    };
    setDragOriginPreview(moved ? origins : []);
    if (moved) {
      const target = surfaceRef.current;
      if (target) edgePan.track(target, request.latestX, request.latestY, () => {
        if (!drag.current) return;
        moveGesture({ clientX: request.latestX, clientY: request.latestY, pointerId: request.pointerId,
          currentTarget: target, altKey: drag.current.duplicateOnCommit === true, preventDefault: () => {}, stopPropagation: () => {} } as ReactPointerEvent<HTMLDivElement>);
      });
      client.emit('canvas.drag.preview', {
        positions: latest,
        duplicateOrigins: request.duplicateOnCommit ? origins : [],
      } satisfies DragPreview);
      syncReferenceDragPreview(
        referenceSourceIds(request.primaryId, origins),
        request.latestX,
        request.latestY,
      );
      syncGroupMembershipPreview(
        request.primaryId,
        request.latestX,
        request.latestY,
        client.isShortcutPressed('canvas.group-membership-modifier'),
      );
    }
  };

  const beginNodeDrag = (event: ReactPointerEvent<HTMLElement>, node: ContentSummary | (ConnectionNodeGeometry & { kind: 'assistant' })) => {
    if (event.button !== 0) return;
    if (panReady) return;
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    event.stopPropagation();
    const duplicateOnCommit = nodeById.has(node.id) && !selectedIds.some(id => movableGeometry.get(id)?.kind === 'assistant') && (event.altKey || duplicateModifierActive);
    const mode = duplicateOnCommit ? 'replace' : modifierMode(event);
    const preserveMembershipSelection = !duplicateOnCommit && mode === 'toggle' && selected.has(node.id) &&
      client.isShortcutPressed('canvas.group-membership-modifier');
    const resolutionMode = preserveMembershipSelection ? 'replace' : mode;
    event.currentTarget.setPointerCapture(event.pointerId);
    const request: PendingNodeDrag = {
      primaryId: node.id,
      selectionMode: mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      latestX: event.clientX,
      latestY: event.clientY,
      released: false,
      cancelled: false,
      duplicateOnCommit,
      toggleOnClick: preserveMembershipSelection,
    };
    pendingDrag.current = request;
    setNodeDragActive(true);
    setDragOriginPreview([]);
    void client.dispatch('interaction.begin', { mode: 'dragging-node' }).then(() => {
      void client.request('selection.resolve@1', {
        items: [{ id: node.id, kind: 'kind' in node && node.kind === 'assistant' ? 'assistant' : 'text-node' }],
        mode: resolutionMode,
        preserveIfSelected: true,
      }).then((resolution) => {
        if (request.cancelled) return;
        void client.dispatch('selection.set', { items: resolution.items, mode: 'replace' });
        if (!resolution.expandedIds.includes(node.id)) {
          if (pendingDrag.current === request) pendingDrag.current = undefined;
          setNodeDragActive(false);
          clearReferenceDragPreview();
          void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
          return;
        }
        activateNodeDrag(request, resolution.expandedIds);
      }).catch(() => {
        if (request.cancelled) return;
        const nextSelection = preserveMembershipSelection ? selectedIds : selectionAfterPointer(selectedIds, node.id, mode);
        void client.dispatch('selection.set', { ids: nextSelection, mode: 'replace' });
        if (!preserveMembershipSelection && (mode === 'remove' || (mode === 'toggle' && selected.has(node.id)))) {
          if (pendingDrag.current === request) pendingDrag.current = undefined;
          setNodeDragActive(false);
          clearReferenceDragPreview();
          void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
          return;
        }
        activateNodeDrag(request, nextSelection);
      });
    }).catch(() => {
      request.cancelled = true;
      if (pendingDrag.current === request) pendingDrag.current = undefined;
      setNodeDragActive(false);
      setDragOriginPreview([]);
      client.emit('canvas.drag.preview', { clear: true });
      client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
      clearReferenceDragPreview();
    });
  };
  return { commitNodeDrag, beginNodeDrag };
}

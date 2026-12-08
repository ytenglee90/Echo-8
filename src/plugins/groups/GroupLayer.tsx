'use client';

import { useDragEdgePan } from '../../ui/use-drag-edge-pan.ts';

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import { SpatialHashIndex } from '../../services/spatial-index.ts';
import { appearancePreviewTarget, type AppearancePreview } from '../../protocols/appearance.ts';
import type {
  CanvasPointerSnapshot,
  CanvasSnapPreview,
  DragPreview,
  CanvasWheelZoomRequest,
} from '../../protocols/canvas.ts';
import type { ContentSummary, NodePosition } from '../../protocols/content.ts';
import type { GroupMembershipPreview, GroupRecord } from '../../protocols/groups.ts';
import { CONNECTION_GROUP_PORT_SCREEN_WIDTH, CONNECTION_GROUP_PORT_SCREEN_HEIGHT, type ConnectionGraphSnapshot, type ConnectionNodeGeometry } from '../../protocols/connections.ts';
import type {
  SelectionMode,
  SelectionResolution,
} from '../../protocols/selection.ts';
import { boundsIntersect, clientPointInWorld, worldViewport } from '../../protocols/viewport.ts';
import { useNonPassiveWheel } from '../../ui/use-non-passive-wheel.ts';
import { useCanvasLayerEnvironment } from '../../ui/use-canvas-layer-environment.ts';
import { canvasContrastVariables } from '../../ui/canvas-contrast.ts';
import { resolveGroupDropTarget } from './drop-target.ts';
import { computeGroupBounds } from './layout.ts';
import { useConnectionGesture } from '../../ui/use-connection-gesture.ts';
import { useConnectionTargets } from '../../ui/use-connection-targets.ts';
import { selectedJunctionOrigins, includesJunctionMoves, moveCanvasEntities, snapCanvasPositions } from '../../ui/mixed-canvas-move.ts';
import { useCommandAvailability } from '../../ui/runtime-hooks.ts';
import { IconButton } from '../../ui/Icon.tsx';

const CULL_MARGIN = 360;
const SNAP_THRESHOLD_PX = 18;

interface GroupDrag {
  groupId: string;
  pointerX: number;
  pointerY: number;
  origins: NodePosition[];
  latest: NodePosition[];
  moved: boolean;
  duplicateOnCommit: boolean;
}

interface PendingGroupDrag {
  pointerId: number;
  startX: number;
  startY: number;
  latestX: number;
  latestY: number;
  released: boolean;
  cancelled: boolean;
  duplicateOnCommit: boolean;
}

export function GroupLayer({ client }: { client: ViewClient }) {
  const {
    capabilityVersion,
    nodes,
    nodeById,
    camera,
    previews,
    duplicateOriginIds,
    sizePreviews,
    selectedIds,
    canvasColor,
    surfaceSize,
    layerRef,
  } = useCanvasLayerEnvironment<HTMLDivElement>(client);
  const edgePan = useDragEdgePan(client, camera);
  useSyncExternalStore(client.subscribeKeyboard, client.getKeyboardVersion, () => 0);
  const duplicateModifierActive = client.isShortcutPressed('canvas.duplicate-modifier');
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const groupNumbers = useMemo(() => new Map(groups.map((group, index) => [group.id, index + 1])), [groups]);
  const [appearancePreview, setAppearancePreview] = useState<AppearancePreview>();
  const [membershipPreview, setMembershipPreview] = useState<GroupMembershipPreview>();
  const drag = useRef<GroupDrag | undefined>(undefined);
  const pendingDrag = useRef<PendingGroupDrag | undefined>(undefined);
  const [junctions, setJunctions] = useState<ConnectionNodeGeometry[]>([]);
  const connectionAvailable = useCommandAvailability(client, 'connection.create');
  useEffect(() => {
    let current = true;
    const refresh = () => void client.request<ConnectionGraphSnapshot>('connections.graph@1').then(graph => {
      if (current) setJunctions(graph.junctions.map(point => ({ ...point, width: 0, height: 0, kind: 'junction' })));
    }).catch(() => { if (current) setJunctions([]); });
    refresh();
    const unsubscribe = client.subscribeSignal('connections.invalidated', refresh);
    return () => { current = false; unsubscribe(); };
  }, [capabilityVersion, client]);

  useEffect(() => {
    let current = true;
    void client.request<GroupRecord[]>('groups.list@1').then((nextGroups) => {
      if (!current) return;
      setGroups(nextGroups);
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [capabilityVersion, client]);

  useEffect(
    () => client.subscribeSignal<AppearancePreview>('appearance.color.preview', (message) => {
      setAppearancePreview(message.payload.clear ? undefined : message.payload);
    }),
    [client],
  );

  useEffect(
    () => client.subscribeSignal('groups.invalidated', () => {
      void client.request<GroupRecord[]>('groups.list@1')
        .then(setGroups)
        .catch(() => setGroups([]));
    }),
    [client],
  );

  useEffect(() => {
    client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
  }, [capabilityVersion, client]);

  useEffect(() => {
    if (pendingDrag.current && !pendingDrag.current.released) pendingDrag.current.duplicateOnCommit = duplicateModifierActive;
    if (!drag.current) return;
    drag.current.duplicateOnCommit = duplicateModifierActive;
    if (drag.current.moved) {
      client.emit('canvas.drag.preview', {
        positions: drag.current.latest,
        duplicateOrigins: duplicateModifierActive ? drag.current.origins : [],
      } satisfies DragPreview);
    }
  }, [client, duplicateModifierActive]);

  useEffect(
    () => client.subscribeSignal<GroupMembershipPreview>('group.membership.preview', (message) => {
      if ('clear' in message.payload || !message.payload.active) {
        setMembershipPreview(undefined);
        return;
      }
      setMembershipPreview(message.payload);
    }),
    [client],
  );

  const stableNodeMap = useMemo(
    () => new Map(nodeById),
    [nodeById],
  );
  const nodeMap = useMemo(
    () => new Map([...stableNodeMap].map(([id, node]) => [
      id,
      { ...node, ...(duplicateOriginIds.has(id) ? undefined : previews[id]), ...sizePreviews[id] },
    ])),
    [duplicateOriginIds, previews, sizePreviews, stableNodeMap],
  );
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const connectionTargets = useConnectionTargets(client, nodeMap, membershipPreview && !('clear' in membershipPreview) && membershipPreview.active ? membershipPreview : undefined);
  const connectionGeometry = useMemo(() => new Map<string, ConnectionNodeGeometry>([...nodeMap, ...connectionTargets.map(target => [target.id, target] as const), ...junctions.map(point => [point.id, point] as const)]), [connectionTargets, junctions, nodeMap]);
  const connect = useConnectionGesture(client, camera, connectionGeometry);
  const membershipTarget = useMemo(() => {
    if (!membershipPreview || 'clear' in membershipPreview || !membershipPreview.active) return undefined;
    return resolveGroupDropTarget(groups, nodes, membershipPreview);
  }, [groups, membershipPreview, nodes]);
  const viewport = useMemo(
    () => worldViewport(camera, surfaceSize, CULL_MARGIN),
    [camera, surfaceSize],
  );
  const groupLookup = useMemo(() => {
    const byId = new Map<string, GroupRecord>();
    const byNode = new Map<string, Set<string>>();
    for (const group of groups) {
      byId.set(group.id, group);
      for (const nodeId of group.memberIds) {
        const ids = byNode.get(nodeId) ?? new Set<string>();
        ids.add(group.id);
        byNode.set(nodeId, ids);
      }
    }
    return { byId, byNode };
  }, [groups]);
  const groupIndex = useMemo(() => {
    const index = new SpatialHashIndex<GroupRecord>();
    index.rebuild(
      groups.filter((group) => group.memberIds.filter((id) => stableNodeMap.has(id)).length >= 2),
      (group) => group.id,
      (group) => computeGroupBounds(
        group.memberIds.map((id) => stableNodeMap.get(id)).filter(Boolean) as ContentSummary[],
      ),
    );
    return index;
  }, [groups, stableNodeMap]);
  const visibleGroups = useMemo(() => {
    const candidates = new Map(groupIndex.query(viewport).map((group) => [group.id, group]));
    const affectedNodeIds = new Set([...Object.keys(previews), ...Object.keys(sizePreviews)]);
    if (membershipPreview && !('clear' in membershipPreview)) affectedNodeIds.add(membershipPreview.nodeId);
    for (const nodeId of affectedNodeIds) {
      for (const groupId of groupLookup.byNode.get(nodeId) ?? []) {
        const group = groupLookup.byId.get(groupId);
        if (group) candidates.set(groupId, group);
      }
    }
    if (membershipTarget) {
      const group = groupLookup.byId.get(membershipTarget.groupId);
      if (group) candidates.set(group.id, group);
    }
    return [...candidates.values()];
  }, [groupIndex, groupLookup, membershipPreview, membershipTarget, previews, sizePreviews, viewport]);

  const snapGroupPositions = (positions: NodePosition[], groupId: string): NodePosition[] => {
    const positioned = new Map(positions.map((position) => [position.id, position]));
    const movingNodes = positions.flatMap((position) => {
      const node = stableNodeMap.get(position.id);
      return [{ ...position, width: node?.width ?? 0, height: node?.height ?? 0 }];
    });
    if (movingNodes.length === 0 || positioned.size === 0) {
      client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
      return positions;
    }
    const dragged = computeGroupBounds(movingNodes);
    return snapCanvasPositions(client, positions, {
      dragged,
      movingIds: [groupId, ...positions.map((position) => position.id)],
      mode: 'group',
      threshold: SNAP_THRESHOLD_PX / Math.max(camera.zoom, 0.28),
    });
  };

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    group: GroupRecord,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    const input = { ...event, currentTarget: event.currentTarget };
    const duplicateOnCommit = event.altKey || duplicateModifierActive;
    const request: PendingGroupDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      latestX: event.clientX,
      latestY: event.clientY,
      released: false,
      cancelled: false,
      duplicateOnCommit,
    };
    pendingDrag.current = request;
    event.currentTarget.setPointerCapture(event.pointerId);
    const mode = duplicateOnCommit ? 'replace' : modifierMode(event);
    void client.dispatch('interaction.begin', { mode: 'dragging-node' }).then(() =>
      client.request<SelectionResolution>('selection.resolve@1', {
        items: [{ id: group.id, kind: 'group' }],
        mode,
        preserveIfSelected: true,
      })
    ).then((resolution) => {
      if (request.cancelled) return;
      void client.dispatch('selection.set', { items: resolution.items, mode: 'replace' });
      if (!resolution.expandedIds.includes(group.id)) {
        if (pendingDrag.current === request) pendingDrag.current = undefined;
        void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
        return;
      }
      const expanded = new Set(resolution.expandedIds);
      const origins = [...nodes.filter(node => expanded.has(node.id)).map(node => ({ id: node.id, x: node.x, y: node.y })), ...selectedJunctionOrigins(client, expanded)];
      if (pendingDrag.current === request) pendingDrag.current = undefined;
      if (origins.length === 0) {
        void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
        return;
      }
      const dx = (request.latestX - request.startX) / camera.zoom;
      const dy = (request.latestY - request.startY) / camera.zoom;
      const rawLatest = origins.map((origin) => ({ ...origin, x: origin.x + dx, y: origin.y + dy }));
      const moved = Math.abs(dx) + Math.abs(dy) > 2;
      const latest = moved ? snapGroupPositions(rawLatest, group.id) : rawLatest;
      if (request.released) {
        client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
        if (moved) {
          const offset = { x: latest[0].x - origins[0].x, y: latest[0].y - origins[0].y };
          const command = request.duplicateOnCommit
            ? client.dispatch('clipboard.duplicateSelectionAt', { offset })
            : moveCanvasEntities(client, latest);
          void command
            .finally(() => {
              if (!request.duplicateOnCommit && includesJunctionMoves(latest)) { client.emit('canvas.drag.preview', { clear: true }); return; }
              return client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
            });
        } else {
          void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
        }
        return;
      }
      drag.current = {
        groupId: group.id,
        pointerX: request.startX,
        pointerY: request.startY,
        origins,
        latest,
        moved,
        duplicateOnCommit: request.duplicateOnCommit,
      };
      if (moved) moveDrag({ ...input, clientX: request.latestX, clientY: request.latestY });
      if (moved) client.emit('canvas.drag.preview', {
        positions: latest,
        duplicateOrigins: request.duplicateOnCommit ? origins : [],
      } satisfies DragPreview);
    }).catch(() => {
      request.cancelled = true;
      if (pendingDrag.current === request) pendingDrag.current = undefined;
      client.emit('canvas.drag.preview', { clear: true });
      client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
      void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
    });
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (pendingDrag.current?.pointerId === event.pointerId) {
      pendingDrag.current.latestX = event.clientX;
      pendingDrag.current.latestY = event.clientY;
      pendingDrag.current.duplicateOnCommit = event.altKey || client.isShortcutPressed('canvas.duplicate-modifier');
    }
    if (!drag.current) return;
    const dx = (event.clientX - drag.current.pointerX) / camera.zoom + edgePan.offset().x;
    const dy = (event.clientY - drag.current.pointerY) / camera.zoom + edgePan.offset().y;
    drag.current.moved ||= Math.abs(dx) + Math.abs(dy) > 2;
    if (!drag.current.moved) return;
    const sample = { ...event, currentTarget: event.currentTarget };
    edgePan.track(event.currentTarget, event.clientX, event.clientY, () => moveDrag(sample));
    const rawLatest = drag.current.origins.map((origin) => ({
      ...origin,
      x: origin.x + dx,
      y: origin.y + dy,
    }));
    drag.current.latest = snapGroupPositions(rawLatest, drag.current.groupId);
    drag.current.duplicateOnCommit = event.altKey || duplicateModifierActive;
    client.emit('canvas.drag.preview', {
      positions: drag.current.latest,
      duplicateOrigins: drag.current.duplicateOnCommit ? drag.current.origins : [],
    } satisfies DragPreview);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current) moveDrag(event);
    edgePan.finish();
    const duplicateAtRelease = event.altKey || client.isShortcutPressed('canvas.duplicate-modifier');
    if (pendingDrag.current) {
      pendingDrag.current.duplicateOnCommit = duplicateAtRelease;
      pendingDrag.current.released = true;
      return;
    }
    const current = drag.current;
    if (!current) return;
    drag.current = undefined;
    current.duplicateOnCommit = duplicateAtRelease;
    if (current.duplicateOnCommit || !includesJunctionMoves(current.latest)) client.emit('canvas.drag.preview', { clear: true });
    client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
    if (current.moved) {
      const offset = {
        x: current.latest[0].x - current.origins[0].x,
        y: current.latest[0].y - current.origins[0].y,
      };
      const command = current.duplicateOnCommit
        ? client.dispatch('clipboard.duplicateSelectionAt', { offset })
        : moveCanvasEntities(client, current.latest);
      void command
        .finally(() => {
          if (!current.duplicateOnCommit && includesJunctionMoves(current.latest)) { client.emit('canvas.drag.preview', { clear: true }); return; }
          return client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
        });
    } else {
      void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
    }
  };

  const cancelDrag = () => {
    edgePan.finish(true);
    const hadInteraction = Boolean(pendingDrag.current || drag.current);
    if (pendingDrag.current) pendingDrag.current.cancelled = true;
    pendingDrag.current = undefined;
    drag.current = undefined;
    client.emit('canvas.drag.preview', { clear: true });
    client.emit('canvas.snap.preview', { clear: true } satisfies CanvasSnapPreview);
    if (hadInteraction) {
      void client.dispatch('interaction.end', { mode: 'dragging-node' }).catch(() => undefined);
    }
  };

  const publishPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const layer = layerRef.current;
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    client.emit('canvas.pointer.preview', {
      point: clientPointInWorld(camera, rect, { x: event.clientX, y: event.clientY }),
    } satisfies CanvasPointerSnapshot);
  };

  useNonPassiveWheel(layerRef, (event) => {
    event.preventDefault();
    event.stopPropagation();
    client.emit('canvas.wheel.requested', {
      clientX: event.clientX,
      clientY: event.clientY,
      deltaY: event.deltaY,
    } satisfies CanvasWheelZoomRequest);
  });

  return (
    <div
      ref={layerRef}
      className="group-layer"
      style={canvasContrastVariables(canvasColor) as CSSProperties}
      aria-label="群组图层"
      onPointerEnter={publishPointer}
      onPointerMove={publishPointer}
      onPointerLeave={() => client.emit('canvas.pointer.preview', { clear: true } satisfies CanvasPointerSnapshot)}
    >
      <div
        className="group-world"
        style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}
      >
        {visibleGroups.filter(group => selected.has(group.id) && group.memberIds.every(id => duplicateOriginIds.has(id) && previews[id])).map(group => {
          const members = group.memberIds.flatMap(id => { const node = stableNodeMap.get(id); return node ? [{ ...node, ...previews[id], ...sizePreviews[id] }] : []; });
          if (members.length < 2) return null;
          const bounds = computeGroupBounds(members);
          return <section key={`copy-${group.id}`} data-group-copy-preview={group.id} className="group-frame group-copy-preview selected" aria-hidden="true"
            style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height,
              ...(group.color ? { '--group-background': group.color } : {}) } as CSSProperties} />;
        })}
        {visibleGroups.map((group) => {
          let previewMemberIds = group.memberIds;
          if (membershipTarget && membershipPreview && !('clear' in membershipPreview)) {
            const requested = new Set(membershipPreview.nodeIds ?? [membershipPreview.nodeId]);
            previewMemberIds = membershipTarget.action === 'remove'
              ? group.memberIds.filter((id) => !requested.has(id))
              : membershipTarget.groupId === group.id ? [...new Set([...group.memberIds, ...requested])] : group.memberIds;
          }
          const members = previewMemberIds.map((id) => nodeMap.get(id)).filter(Boolean) as ContentSummary[];
          if (members.length < 2) return null;
          const bounds = computeGroupBounds(members);
          if (!boundsIntersect(viewport, bounds)) return null;
          const isSelected = selected.has(group.id);
          const groupPreview = appearancePreviewTarget(appearancePreview, 'group-fill');
          const previewColor = groupPreview?.entityIds.includes(group.id)
            ? groupPreview.color
            : undefined;
          const groupColor = previewColor ?? group.color;
          return (
            <section
              key={group.id}
              data-group-id={group.id}
              className={`group-frame ${isSelected ? 'selected' : ''}`}
              style={{
                left: bounds.x,
                top: bounds.y,
                width: bounds.width,
                height: bounds.height,
                ...(groupColor ? { '--group-background': groupColor } : {}),
              } as CSSProperties}
              aria-label={`群组：${group.title}，包含 ${members.length} 个节点`}
              aria-pressed={isSelected}
              role="button"
              tabIndex={0}
              onPointerDown={(event) => beginDrag(event, group)}
              onPointerMove={moveDrag}
              onPointerUp={finishDrag}
              onPointerCancel={cancelDrag}
              onLostPointerCapture={() => { if (drag.current || (pendingDrag.current && !pendingDrag.current.released)) cancelDrag(); }}
              onPointerEnter={() => client.emit('canvas.entity.hover.preview', { id: group.id })}
              onPointerLeave={() => client.emit('canvas.entity.hover.preview', { id: group.id, clear: true })}
              onKeyDown={(event) => {
                if (event.key === 'Escape') { connect.cancel(); if (drag.current || pendingDrag.current) { cancelDrag(); event.preventDefault(); event.stopPropagation(); } return; }
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                void client.dispatch('selection.set', {
                  items: [{ id: group.id, kind: 'group' }],
                  mode: modifierMode(event),
                });
              }}
            >
              <GroupLabel group={group} number={groupNumbers.get(group.id) ?? 1} zoom={camera.zoom} client={client} />
              {connectionAvailable && (['left', 'right'] as const).map(side => <button
                key={side} type="button" className={`group-connection-port ${side}`} aria-label={`从群组${side === 'left' ? '左' : '右'}侧连接`}
                data-group-id={group.id} title="拖动连接到节点、群组或中转点"
                style={{ width: CONNECTION_GROUP_PORT_SCREEN_WIDTH / camera.zoom, height: CONNECTION_GROUP_PORT_SCREEN_HEIGHT / camera.zoom }}
                onPointerDown={event => connect.begin(event, { id: group.id, ...bounds, kind: 'group' }, false, side)}
                onPointerMove={connect.move} onPointerUp={event => connect.finish(event)}
                onPointerCancel={event => connect.finish(event, true)} onLostPointerCapture={event => connect.finish(event, true)} />)}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function GroupLabel({ group, number, zoom, client }: { group: GroupRecord; number: number; zoom: number; client: ViewClient }) {
  const [edit, setEdit] = useState<{ title: string; revision: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const badge = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = Boolean(edit);
  useEffect(() => {
    if (editing) { input.current?.focus(); input.current?.select(); }
    else if (wasEditing.current) badge.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);
  const save = async () => {
    if (!edit || busy || !edit.title.trim()) return;
    setBusy(true); setError('');
    try { await client.dispatch('group.rename@1', { id: group.id, title: edit.title, expectedRevision: edit.revision }); setEdit(undefined); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  return <div className={`group-label${edit ? ' editing' : ''}`} style={{ top: -2 / zoom, transform: `scale(${1 / zoom}) translateY(-100%)` }}
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); setEdit(undefined); setError(''); } }}>
    {edit ? <form aria-label={`修改群组 ${number} 名称`} onSubmit={event => { event.preventDefault(); void save(); }}>
      <input ref={input} aria-label={`群组 ${number} 名称`} maxLength={300} value={edit.title} disabled={busy}
        onChange={event => setEdit({ ...edit, title: event.target.value })} />
      <IconButton icon="check" label="保存群组名称" disabled={busy || !edit.title.trim()} onClick={() => void save()} />
      <IconButton icon="close" label="取消修改群组名称" disabled={busy} onClick={() => { setEdit(undefined); setError(''); }} />
      {error && <span role="alert">{error}</span>}
    </form> : <button ref={badge} type="button" className="group-name-badge" aria-label={`修改群组名称：${group.title}`}
      title={`${group.title} · ${group.memberIds.length} 个节点 · 群组 ${number}。点击修改名称`}
      onClick={() => { setError(''); setEdit({ title: group.title, revision: group.revision }); }}>{group.title}</button>}
  </div>;
}

function modifierMode(event: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): SelectionMode {
  if (event.altKey) return 'remove';
  if (event.shiftKey) return 'add';
  if (event.ctrlKey || event.metaKey) return 'toggle';
  return 'replace';
}

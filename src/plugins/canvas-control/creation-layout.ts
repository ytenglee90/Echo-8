import type { CanvasControlPlan, ControlNodeAction } from '../../protocols/canvas-control.ts';
import { type SpatialBounds, SpatialHashIndex } from '../../services/spatial-index.ts';

type NewNode = Extract<ControlNodeAction, { type: 'create-node' }>;
const GAP_X = 60;
const GAP_Y = 80;
const size = (node: NewNode) => ({ width: node.width ?? 340, height: node.height ?? 220 });

/** Deterministic geometry only. IDs, writes, history and persistence remain with the existing owners. */
export function positionControlCreations(plan: CanvasControlPlan, origin: { x: number; y: number }, occupied: SpatialBounds[]): CanvasControlPlan {
  const creates = plan.actions.filter((action): action is NewNode => action.type === 'create-node');
  if (!creates.length || creates.every(node => node.x !== undefined && node.y !== undefined)) return plan;
  const positions = new Map<string, { x: number; y: number }>();
  const allAutomatic = creates.every(node => node.x === undefined && node.y === undefined);
  const refs = new Set(creates.map(node => node.ref));
  const edges = plan.actions.filter(action => action.type === 'create-connection' && refs.has(action.from) && refs.has(action.to));
  // Acyclic new diagrams use real edge direction; cyclic and grouped plans retain a predictable grid.
  if (allAutomatic && edges.length && !plan.actions.some(action => action.type === 'create-group')) {
    const incoming = new Map(creates.map(node => [node.ref, 0]));
    const successors = new Map(creates.map(node => [node.ref, new Set<string>()]));
    for (const edge of edges) if (edge.type === 'create-connection' && !successors.get(edge.from)!.has(edge.to)) {
      successors.get(edge.from)!.add(edge.to);
      incoming.set(edge.to, incoming.get(edge.to)! + 1);
    }
    const queue = creates.filter(node => incoming.get(node.ref) === 0).map(node => node.ref);
    const rank = new Map(creates.map(node => [node.ref, 0]));
    for (let index = 0; index < queue.length; index++) for (const next of successors.get(queue[index]!)!) {
      rank.set(next, Math.max(rank.get(next)!, rank.get(queue[index]!)! + 1));
      incoming.set(next, incoming.get(next)! - 1);
      if (!incoming.get(next)) queue.push(next);
    }
    if (queue.length === creates.length) {
      const layers = new Map<number, NewNode[]>();
      for (const node of creates) layers.set(rank.get(node.ref)!, [...(layers.get(rank.get(node.ref)!) ?? []), node]);
      let x = origin.x;
      for (let layer = 0; layer < layers.size; layer++) {
        let y = origin.y;
        for (const node of layers.get(layer)!) {
          positions.set(node.ref, { x, y });
          y += size(node).height + GAP_Y;
        }
        x += Math.max(...layers.get(layer)!.map(node => size(node).width)) + GAP_X;
      }
    }
  }
  if (!positions.size) {
    const grouped = new Map<string, string>();
    if (allAutomatic) for (const action of plan.actions) if (action.type === 'create-group' && action.members.every(id => refs.has(id))) {
      action.members.forEach(id => grouped.set(id, action.ref));
    }
    const blocks = new Map<string | undefined, NewNode[]>();
    for (const node of creates) blocks.set(grouped.get(node.ref), [...(blocks.get(grouped.get(node.ref)) ?? []), node]);
    let y = origin.y;
    for (const block of blocks.values()) {
      const columns = Math.min(3, block.length);
      const widths = Array.from({ length: columns }, (_, col) => Math.max(...block.filter((_, i) => i % columns === col).map(node => size(node).width)));
      for (let first = 0; first < block.length; first += columns) {
        let x = origin.x;
        const row = block.slice(first, first + columns);
        row.forEach((node, col) => { positions.set(node.ref, { x, y }); x += widths[col]! + GAP_X; });
        y += Math.max(...row.map(node => size(node).height)) + GAP_Y;
      }
    }
  }
  const fixed = creates.filter(node => node.x !== undefined && node.y !== undefined).map(node => ({ x: node.x!, y: node.y!, ...size(node) }));
  const index = new SpatialHashIndex<SpatialBounds>();
  const obstacles = [...occupied, ...fixed];
  obstacles.forEach((rect, i) => index.set(String(i), rect, rect));
  // Move the automatic block together, preserving its layout. Explicit coordinates retain their meaning.
  if (allAutomatic) {
    const right = Math.max(...creates.map(node => positions.get(node.ref)!.x + size(node).width));
    const bottom = Math.max(...creates.map(node => positions.get(node.ref)!.y + size(node).height));
    const bounds = { x: origin.x, y: origin.y, width: right - origin.x, height: bottom - origin.y };
    const top = bounds.y;
    for (let attempt = 0; attempt <= obstacles.length; attempt++) {
      const hits = index.query({ x: bounds.x - GAP_X, y: bounds.y - GAP_Y, width: bounds.width + GAP_X * 2, height: bounds.height + GAP_Y * 2 });
      if (!hits.length) break;
      bounds.y = Math.max(...hits.map(rect => rect.y + rect.height)) + GAP_Y + 1;
    }
    for (const position of positions.values()) position.y += bounds.y - top;
  } else {
    for (const node of creates) {
      if (node.x !== undefined && node.y !== undefined) continue;
      const position = positions.get(node.ref)!;
      position.x = node.x ?? position.x;
      position.y = node.y ?? position.y;
      for (let attempt = 0; attempt <= obstacles.length + creates.length; attempt++) {
        const hits = index.query({ x: position.x - GAP_X, y: position.y - GAP_Y, width: size(node).width + GAP_X * 2, height: size(node).height + GAP_Y * 2 });
        if (!hits.length) break;
        if (node.y === undefined) position.y = Math.max(...hits.map(rect => rect.y + rect.height)) + GAP_Y + 1;
        else position.x = Math.max(...hits.map(rect => rect.x + rect.width)) + GAP_X + 1;
      }
      index.set(node.ref, { ...position, ...size(node) }, { ...position, ...size(node) });
    }
  }
  return { ...plan, actions: plan.actions.map(action => action.type !== 'create-node' ? action : {
    ...action, x: action.x ?? positions.get(action.ref)!.x, y: action.y ?? positions.get(action.ref)!.y,
  }) };
}

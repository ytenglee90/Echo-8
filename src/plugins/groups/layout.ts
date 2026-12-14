import type { ConnectionNodeGeometry } from '../../protocols/connections.ts';

export interface GroupLayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeGroupBounds(nodes: readonly ConnectionNodeGeometry[]): GroupLayoutBounds {
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  return {
    x: left - 25,
    y: top - 25,
    width: right - left + 50,
    height: bottom - top + 50,
  };
}

export function pointInsideBounds(point: { x: number; y: number }, bounds: GroupLayoutBounds): boolean {
  return point.x >= bounds.x && point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y && point.y <= bounds.y + bounds.height;
}

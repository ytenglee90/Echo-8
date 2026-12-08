import { connectionEndpointPoint, connectionHorizontalSides, isTitleConnection, resolveConnectionRecordEndpoints, type ConnectionNodeGeometry, type ConnectionRecord } from '../../protocols/connections.ts';
import { connectionStrokeGeometry, type ConnectionRenderPoint } from './rendering.ts';
import { planSmoothRoute,planLoopRoute,resolveLoopLaneY } from './route-geometry.ts';
import {logicalConnectionPaths} from './junctions.ts';
import { planJunctionTransition, type JunctionNeighbour } from './junction-routing.ts';

export interface ConnectionPoints { from: ConnectionRenderPoint; to: ConnectionRenderPoint; assistantFlow?: boolean }

/** Ordinary solid arrows follow physical input ports; assistant workflows retain their logical direction. */
export function connectionStrokeForEndpoints(record: Pick<ConnectionRecord, 'from' | 'to' | 'titleRoute'>, points: ConnectionPoints, zoom = 1) {
  const fixed = points.assistantFlow || record.from.kind==='assistant' || record.to.kind==='assistant';
  const arrowEnd = fixed ? record.to.kind==='junction' ? undefined : 'to' : !record.to.nodeId ? 'to' : isTitleConnection(record)
    ? record.to.kind === 'junction' ? undefined : 'to'
    : record.from.kind !== 'junction' && points.from.side === 'left' ? 'from'
      : record.to.kind !== 'junction' && points.to.side === 'left' ? 'to' : undefined;
  const reverse = (point: ConnectionRenderPoint): ConnectionRenderPoint => ({ ...point,
    ...(point.tangent ? { tangent: { x: -point.tangent.x, y: -point.tangent.y } } : {}) });
  const geometry = arrowEnd === 'from'
    ? connectionStrokeGeometry(reverse(points.to), reverse(points.from), zoom)
    : connectionStrokeGeometry(points.from, points.to, zoom, arrowEnd === 'to');
  return { ...geometry, arrowEnd: geometry.arrowPath ? arrowEnd as 'from' | 'to' : undefined };
}

/** Project all physical anchors, plan each junction once, then attach immutable route plans to its edges. */
export function connectionGraphPoints(records: readonly ConnectionRecord[], nodes: ReadonlyMap<string, ConnectionNodeGeometry>): Map<string, ConnectionPoints> {
  const points = new Map<string, ConnectionPoints>(), neighbours = new Map<string, JunctionNeighbour[]>();
  // Follow only directed logical paths that begin or end at an assistant.
  // Shared physical vertices must not pull unrelated incoming/outgoing branches into this policy.
  const incoming = new Map<string,ConnectionRecord[]>(), outgoing = new Map<string,ConnectionRecord[]>();
  const fixed = new Set<string>(), visited = new Set<string>();
  const queue: Array<{record:ConnectionRecord;forward:boolean}> = [];
  for (const record of records) {
    if (record.from.kind==='assistant') queue.push({record,forward:true});
    if (record.to.kind==='assistant') queue.push({record,forward:false});
    for (const [endpoint,index] of [[record.from,outgoing],[record.to,incoming]] as const) if(endpoint.kind==='junction') {
      const adjacent=index.get(endpoint.nodeId)??[];adjacent.push(record);index.set(endpoint.nodeId,adjacent);
    }
  }
  for (let index=0;index<queue.length;index++) {
    const {record,forward}=queue[index]!;fixed.add(record.id);
    const endpoint=forward?record.to:record.from,key=endpoint.nodeId+':'+forward;
    if(endpoint.kind!=='junction'||visited.has(key))continue;visited.add(key);
    for(const next of (forward?outgoing:incoming).get(endpoint.nodeId)??[])queue.push({record:next,forward});
  }
  const include = (id: string, point: ConnectionRenderPoint, other: ConnectionRenderPoint, otherIsJunction: boolean) => {
    const horizontalOnly = !otherIsJunction && Math.abs(point.y - other.y) < 24 && (point.x - other.x) * (other.side === 'left' ? -1 : 1) <= 0;
    const list = neighbours.get(id) ?? []; list.push({ point, other, horizontalOnly }); neighbours.set(id, list);
  };
  for (const record of records) {
    const fromNode = nodes.get(record.from.nodeId), toNode = nodes.get(record.to.nodeId);
    if (!fromNode || !toNode) continue;
    const endpoints = resolveConnectionRecordEndpoints(record, fromNode, toNode), sides = connectionHorizontalSides(record, fromNode, toNode);
    const from = connectionEndpointPoint(endpoints.from, fromNode, sides.from.side), to = connectionEndpointPoint(endpoints.to, toNode, sides.to.side);
    points.set(record.id, { from, to, ...fixed.has(record.id)?{assistantFlow:true}:{} });
    if (record.from.kind === 'junction') include(record.from.nodeId, from, to, record.to.kind === 'junction');
    if (record.to.kind === 'junction') include(record.to.nodeId, to, from, record.from.kind === 'junction');
  }
  const transitions = new Map([...neighbours].map(([id, list]) => [id, planJunctionTransition(list)]));
  const loopRecords=records.filter(record=>record.control&&record.from.kind!=='junction'&&record.to.kind!=='junction'&&points.has(record.id));
  if(loopRecords.length){
    const flows=logicalConnectionPaths([...records]).map(item=>item.record).filter(edge=>!edge.control&&edge.from.kind==='assistant'&&edge.to.kind==='assistant');
    const trace=(start:string,backward:boolean)=>{const seen=new Set([start]),queue=[start];for(let index=0;index<queue.length;index++)for(const edge of flows){const from=backward?edge.to.nodeId:edge.from.nodeId,to=backward?edge.from.nodeId:edge.to.nodeId;if(from===queue[index]&&!seen.has(to)){seen.add(to);queue.push(to);}}return seen;};
    const bodies=new Map(loopRecords.map(record=>{const forward=trace(record.to.nodeId,false),backward=trace(record.from.nodeId,true);return [record.id,new Set([...forward].filter(id=>backward.has(id)))];}));
    const bottoms=new Map<string,number>();
    const bottomFor=(record:ConnectionRecord):number=>{
      const prior=bottoms.get(record.id);if(prior!==undefined)return prior;
      const body=bodies.get(record.id)!,members=[...body].flatMap(id=>nodes.has(id)?[nodes.get(id)!]:[]);
      const base=Math.max(...(members.length?members:[nodes.get(record.from.nodeId)!,nodes.get(record.to.nodeId)!]).map(node=>node.y+node.height))+128;
      const inner=loopRecords.filter(child=>child.id!==record.id&&bodies.get(child.id)!.size<body.size&&[...bodies.get(child.id)!].every(id=>body.has(id)));
      const pair=points.get(record.id)!,route=record.control?.route;
      const bottom=route?.version===2?resolveLoopLaneY(route.laneY,pair.from.y,pair.to.y):route?.version===1?Math.max(route.bottomY,pair.from.y+128,pair.to.y+128):Math.max(base,...inner.map(child=>{const value=bottomFor(child),p=points.get(child.id)!;return value>Math.max(p.from.y,p.to.y)?value+96:base;}));bottoms.set(record.id,bottom);return bottom;
    };
    for(const record of loopRecords){
      const pair=points.get(record.id);if(!pair)continue;
      const forward=trace(record.to.nodeId,false),backward=trace(record.from.nodeId,true);
      const members=[...nodes.values()].filter(node=>forward.has(node.id)&&backward.has(node.id));
      if(!members.length)members.push(nodes.get(record.from.nodeId)!,nodes.get(record.to.nodeId)!);
      const endpoints=[nodes.get(record.from.nodeId)!,nodes.get(record.to.nodeId)!];
      const x=Math.min(...endpoints.map(node=>node.x)),y=Math.min(...members.map(node=>node.y));
      const route=planLoopRoute(pair.from,pair.to,{x,y,width:Math.max(...endpoints.map(node=>node.x+node.width))-x,height:Math.max(...members.map(node=>node.y+node.height))-y},bottomFor(record),true);
      pair.from={...pair.from,route};pair.to={...pair.to,route};
    }
  }
  for (const record of records) {
    const pair = points.get(record.id); if (!pair || (record.from.kind !== 'junction' && record.to.kind !== 'junction')) continue;
    const span = Math.hypot(pair.to.x - pair.from.x, pair.to.y - pair.from.y);
    const nodeLead = Math.min(32, Math.max(.5, Math.abs(pair.to.x - pair.from.x) * .2), Math.max(.5, span * .1));
    const end = (point: ConnectionRenderPoint, other: ConnectionRenderPoint, endpoint: ConnectionRecord['from'], source: boolean) => {
      const transition = endpoint.kind === 'junction' ? transitions.get(endpoint.nodeId) : undefined;
      const sign = source ? 1 : -1;
      if (transition) {
        const half = other.x < point.x ? -1 : 1;
        point.side = half < 0 ? 'left' : 'right';
        point.tangent = { x: transition.axis.x * half * sign, y: transition.axis.y * half * sign };
        return { ...point, direction: point.tangent, lead: transition.lead };
      }
      return { ...point, direction: { x: (point.side === 'left' ? -1 : 1) * sign, y: 0 }, lead: nodeLead };
    };
    const route = planSmoothRoute(end(pair.from, pair.to, record.from, true), end(pair.to, pair.from, record.to, false));
    pair.from = { ...pair.from, route }; pair.to = { ...pair.to, route };
  }
  return points;
}

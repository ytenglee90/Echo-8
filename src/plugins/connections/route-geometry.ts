/** Pure geometry for planned routes. No records, UI state or persistence belong here. */
export interface RoutePoint { x: number; y: number }
export interface RouteSegment {
  kind: 'cubic'; from: RoutePoint; controlFrom: RoutePoint; controlTo: RoutePoint; to: RoutePoint;
}
export interface RouteEnd extends RoutePoint { direction: RoutePoint; lead: number }
export interface RoutePlan { from: RoutePoint; to: RoutePoint; segments: readonly RouteSegment[]; key: string;loopLane?:{center:RoutePoint;direction:1|-1;aboveY:number;belowY:number} }
const shift = (p: RoutePoint, v: RoutePoint, length: number): RoutePoint => ({ x: p.x + v.x * length, y: p.y + v.y * length });
const mix = (a: RoutePoint, b: RoutePoint, t: number): RoutePoint => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const distance = (a: RoutePoint, b: RoutePoint) => Math.hypot(b.x - a.x, b.y - a.y);
function straight(from: RoutePoint, to: RoutePoint): RouteSegment {
  return { kind: 'cubic', from: { x: from.x, y: from.y }, controlFrom: mix(from, to, 1 / 3), controlTo: mix(from, to, 2 / 3), to: { x: to.x, y: to.y } };
}

/** Open cubic B-spline converted exactly to Bezier spans by knot insertion. Interior joins are C2. */
function spline(polygon: RoutePoint[]): RouteSegment[] {
  let points = polygon;
  const spans = points.length - 3;
  const interior = points.length === 6 ? [.14, .86] : Array.from({ length: spans - 1 }, (_, i) => (i + 1) / spans);
  let knots = [0, 0, 0, 0, ...interior, 1, 1, 1, 1];
  for (const u of interior) {
    for (let repeat = 0; repeat < 2; repeat++) {
      const k = knots.findLastIndex(value => value <= u), multiplicity = knots.filter(value => value === u).length;
      const next: RoutePoint[] = [];
      for (let i = 0; i <= k - 3; i++) next[i] = points[i];
      for (let i = k - multiplicity; i < points.length; i++) next[i + 1] = points[i];
      for (let i = k - 2; i <= k - multiplicity; i++) next[i] = mix(points[i - 1], points[i], (u - knots[i]) / (knots[i + 3] - knots[i]));
      points = next; knots = [...knots.slice(0, k + 1), u, ...knots.slice(k + 1)];
    }
  }
  const result: RouteSegment[] = [];
  for (let i = 0; i + 3 < points.length; i += 3) result.push({ kind: 'cubic', from: points[i], controlFrom: points[i + 1], controlTo: points[i + 2], to: points[i + 3] });
  return result;
}

/** The first/last three controls are collinear: curvature reaches zero before a shared trunk or port. */
export function planSmoothRoute(from: RouteEnd, to: RouteEnd): RoutePlan {
  if (distance(from, to) < .000001) return finish(from, to, [straight(from, to)]);
  const start = shift(from, from.direction, from.lead), end = shift(to, to.direction, -to.lead);
  const dx = end.x - start.x, dy = end.y - start.y, span = distance(start, end);
  const handle = (v: RoutePoint) => {
    let length = Math.min(420, Math.max(8, span * .4));
    if (dx * v.x > .000001) length = Math.min(length, Math.abs(dx / v.x) * .5);
    if (dy * v.y > .000001) length = Math.min(length, Math.abs(dy / v.y) * .5);
    return length;
  };
  let h = handle(from.direction), k = handle(to.direction);
  const needsCorridor = Math.abs(dy) < 24 && (dx * from.direction.x <= 0 || dx * to.direction.x <= 0);
  const clearance = Math.max(64, Math.min(320, (Math.abs(dx) + h + k) * .3));
  if (needsCorridor) {
    h = Math.max(h, 48); k = Math.max(k, 48);
    // Ordered lanes keep close, same-side ports from crossing their own approach rays.
    if (from.direction.x * to.direction.x < 0) {
      if (Math.abs(dy) < .000001 ? dx * from.direction.x < 0 : start.y > end.y) h = Math.max(h, k + clearance);
      else k = Math.max(k, h + clearance);
    }
  }
  const exit = shift(start, from.direction, h), entry = shift(end, to.direction, -k);
  const corridorY = Math.min(start.y, end.y) - clearance;
  const endpointScale = needsCorridor ? .5 : .14;
  const polygon = [start, shift(start, from.direction, h * endpointScale), exit,
    ...(needsCorridor ? [{ x: exit.x, y: corridorY }, { x: entry.x, y: corridorY }] : []),
    entry, shift(end, to.direction, -k * endpointScale), end];
  return finish(from, to, [
    ...(from.lead > .000001 ? [straight(from, start)] : []), ...spline(polygon),
    ...(to.lead > .000001 ? [straight(end, to)] : []),
  ]);
}

function finish(from: RoutePoint, to: RoutePoint, segments: RouteSegment[]): RoutePlan {
  return { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, segments, key: segments.flatMap(segment => [segment.from, segment.controlFrom, segment.controlTo, segment.to])
    .map(p => `${p.x},${p.y}`).join(';') };
}

/** Straight sides and local C2 corner transitions form one rounded rectangular return lane. */
export function resolveLoopLaneY(requested:number,fromY:number,toY:number):number{
  const above=Math.min(fromY,toY)-128,below=Math.max(fromY,toY)+128;
  return requested>above&&requested<below?requested<(above+below)/2?above:below:requested;
}
export function planLoopRoute(from:RoutePoint,to:RoutePoint,bounds:{x:number;y:number;width:number;height:number},bottomY?:number,bidirectional=false):RoutePlan {
  const left=Math.min(bounds.x,from.x,to.x)-96,right=Math.max(bounds.x+bounds.width,from.x,to.x)+96;
  const bottom=bottomY===undefined?Math.max(bounds.y+bounds.height,from.y,to.y)+128:bidirectional?resolveLoopLaneY(bottomY,from.y,to.y):Math.max(from.y+128,to.y+128,bottomY);
  const direction=bottom<Math.min(from.y,to.y)?-1:1;
  const radius=64,segments:RouteSegment[]=[];
  let cursor=from;
  const line=(point:RoutePoint)=>{if(distance(cursor,point)>.000001)segments.push(straight(cursor,point));cursor=point;};
  const corner=(start:RoutePoint,incoming:RoutePoint,outgoing:RoutePoint)=>{
    line(start);
    const p=(u:number,v:number):RoutePoint=>({x:start.x+radius*(incoming.x*u+outgoing.x*v),y:start.y+radius*(incoming.y*u+outgoing.y*v)});
    const middle=p(.8,.2),end=p(1,1);
    // The two cubics meet with equal first/second derivatives. End curvature is zero at each straight.
    segments.push({kind:'cubic',from:start,controlFrom:p(.2,0),controlTo:p(.6,0),to:middle},
      {kind:'cubic',from:middle,controlFrom:p(1,.4),controlTo:p(1,.8),to:end});
    cursor=end;
  };
  corner({x:right-radius,y:from.y},{x:1,y:0},{x:0,y:direction});
  corner({x:right,y:bottom-direction*radius},{x:0,y:direction},{x:-1,y:0});
  corner({x:left+radius,y:bottom},{x:-1,y:0},{x:0,y:-direction});
  corner({x:left,y:to.y+direction*radius},{x:0,y:-direction},{x:1,y:0});
  line(to);
  return {...finish(from,to,segments),loopLane:{center:{x:(left+right)/2,y:bottom},direction,aboveY:Math.min(from.y,to.y)-128,belowY:Math.max(from.y,to.y)+128}};
}

export function orientedRoute(plan: RoutePlan, from: RoutePoint): readonly RouteSegment[] {
  if (from.x === plan.from.x && from.y === plan.from.y) return plan.segments;
  return [...plan.segments].reverse().map(segment => ({ ...segment, from: segment.to, to: segment.from, controlFrom: segment.controlTo, controlTo: segment.controlFrom }));
}

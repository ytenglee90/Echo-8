import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionCurveBounds,connectionCurveMidpoint } from '../src/plugins/connections/rendering.ts';
import { planLoopRoute,resolveLoopLaneY,type RoutePoint,type RouteSegment } from '../src/plugins/connections/route-geometry.ts';
import { connectionGraphPoints } from '../src/plugins/connections/routing.ts';
import type { ConnectionRecord } from '../src/protocols/connections.ts';

test('loop captions share the horizontal lane center across unequal heights, reversed lanes and moving endpoints',()=>{
  for(const y of [-1200,-100,700,2200])for(const shift of [-420,0,900]){
    const from={x:1300+shift,y:120},to={x:100,y:430},route=planLoopRoute(from,to,{x:100,y:72,width:1200+shift,height:406},y,true);
    const base=route.segments.find(segment=>[segment.from,segment.controlFrom,segment.controlTo,segment.to].every(p=>p.y===route.loopLane!.center.y)&&Math.abs(segment.from.x-segment.to.x)>100)!;
    assert.ok(base);assert.deepEqual(route.loopLane!.center,{x:(base.from.x+base.to.x)/2,y:base.from.y});
    assert.deepEqual(connectionCurveMidpoint({...from,route},{...to,route}),route.loopLane!.center);
    assert.equal(route.loopLane!.direction,y<120?-1:1);
    assert.ok(route.segments[0]!.controlFrom.x>from.x);assert.ok(route.segments.at(-1)!.controlTo.x<to.x);
  }
  assert.equal(resolveLoopLaneY(100,200,500),72);assert.equal(resolveLoopLaneY(600,200,500),628);
});

test('signed lane heights preserve upper placement and automatic outer routes do not follow an upper inner lane',()=>{
  const nodes=new Map('ABCD'.split('').map((id,index)=>[id,{id,kind:'assistant' as const,x:index*400,y:index===0?380:100,width:300,height:96}]));
  const edge=(id:string,from:string,to:string,loop=false):ConnectionRecord=>({id,from:{nodeId:from,kind:'assistant',side:'right'},to:{nodeId:to,kind:'assistant',side:'left'},revision:1,createdAt:0,labelWidth:180,labelHeight:48,...loop?{control:{version:1,kind:'loop',maxRounds:3}}:{}});
  const records=[edge('ab','A','B'),edge('bc','B','C'),edge('cd','C','D'),edge('inner','C','B',true),edge('outer','D','A',true)];
  records[3]!.control!.route={version:2,laneY:-400};
  const pairs=connectionGraphPoints(records,nodes);assert.equal(pairs.get('inner')!.from.route!.loopLane!.center.y,-400);assert.equal(pairs.get('outer')!.from.route!.loopLane!.center.y,604);
  nodes.set('A',{...nodes.get('A')!,x:-200,y:620});const moved=connectionGraphPoints(records,nodes);
  assert.equal(moved.get('inner')!.from.route!.loopLane!.center.y,-400);assert.equal(moved.get('outer')!.from.route!.loopLane!.center.y,844);
});

test('nested automatic routes use separate bottom lanes and an outer lane follows an inner manual height',()=>{
  const nodes=new Map('ABCDE'.split('').map((id,index)=>[id,{id,kind:'assistant' as const,x:index*400,y:100,width:300,height:96}]));
  const edge=(id:string,from:string,to:string,loop=false):ConnectionRecord=>({id,from:{nodeId:from,kind:'assistant',side:'right'},to:{nodeId:to,kind:'assistant',side:'left'},revision:1,createdAt:0,label:'',labelWidth:180,labelHeight:48,...loop?{control:{version:1,kind:'loop',maxRounds:3}}:{}});
  const records=[edge('ab','A','B'),edge('bc','B','C'),edge('cd','C','D'),edge('de','D','E'),edge('inner','C','B',true),edge('outer','D','A',true)];
  const bottom=(id:string)=>{const pair=connectionGraphPoints(records,nodes).get(id)!;const bounds=connectionCurveBounds(pair.from,pair.to,0);return bounds.y+bounds.height;};
  assert.equal(bottom('outer')-bottom('inner'),96);records[4]!.control!.route={version:1,bottomY:1000};assert.equal(bottom('outer'),1096);
});

test('loop returns have a flat base, straight sides and smooth local corners across layouts',()=>{
  const layouts=[
    {from:{x:2100,y:280},to:{x:100,y:280},bounds:{x:100,y:60,width:2000,height:540}},
    {from:{x:600,y:900},to:{x:120,y:60},bounds:{x:120,y:12,width:480,height:936}},
    {from:{x:400,y:96},to:{x:900,y:400},bounds:{x:100,y:48,width:1100,height:400}},
  ];
  const vector=(a:RoutePoint,b:RoutePoint)=>({x:a.x-b.x,y:a.y-b.y});
  const curvature=(segment:RouteSegment,end:boolean)=>{
    const p=end?[segment.to,segment.controlTo,segment.controlFrom]:[segment.from,segment.controlFrom,segment.controlTo];
    const v=vector(p[1]!,p[0]!),a={x:p[2]!.x-2*p[1]!.x+p[0]!.x,y:p[2]!.y-2*p[1]!.y+p[0]!.y};
    return (end?-1:1)*(v.x*a.y-v.y*a.x)/Math.hypot(v.x,v.y)**3;
  };
  for(const {from,to,bounds}of layouts){
    const route=planLoopRoute(from,to,bounds),segments=route.segments;
    assert.deepEqual(route.from,from);assert.deepEqual(route.to,to);
    assert.ok(segments[0]!.controlFrom.x>from.x);assert.ok(segments.at(-1)!.controlTo.x<to.x);
    const bottom=Math.max(bounds.y+bounds.height,from.y,to.y)+128;
    const flatBase=segments.find(segment=>[segment.from,segment.controlFrom,segment.controlTo,segment.to].every(point=>point.y===bottom));
    assert.ok(flatBase);assert.ok(flatBase.from.x-flatBase.to.x>bounds.width*.8);
    const straightSides=segments.filter(segment=>[segment.controlFrom,segment.controlTo,segment.to].every(point=>point.x===segment.from.x));
    assert.equal(straightSides.length,2);
    const area=connectionCurveBounds({...from,route},{...to,route});assert.ok(Object.values(area).every(Number.isFinite));
    for(let index=1;index<segments.length;index++){
      const prior=segments[index-1]!,next=segments[index]!;
      assert.deepEqual(prior.to,next.from);
      const a=vector(prior.to,prior.controlTo),b=vector(next.controlFrom,next.from),scale=Math.hypot(a.x,a.y)*Math.hypot(b.x,b.y);
      assert.ok((a.x*b.x+a.y*b.y)/scale>1-1e-9);
      assert.ok(Math.abs(curvature(prior,true)-curvature(next,false))<1e-8);
    }
  }
});

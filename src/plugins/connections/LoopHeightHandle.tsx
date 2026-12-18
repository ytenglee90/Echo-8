'use client';
import { useEffect,useRef,type PointerEvent as ReactPointerEvent } from 'react';
import { createId,type ViewClient } from '../../core/contracts.ts';
import type { ConnectionRecord } from '../../protocols/connections.ts';
import type { RoutePlan } from './route-geometry.ts';

export interface LoopHeightPreview {token:string;id?:string;laneY?:number;committed?:boolean;clear?:boolean}
interface Session {token:string;id:string;revision:number;pointerId:number;startY:number;origin:number;laneY:number;zoom:number}
export function useLoopHeightGesture(client:ViewClient,zoom:number){
  const active=useRef<Session|undefined>(undefined);
  const clear=(token:string)=>client.emit('connection.loop.layout.preview@2',{token,clear:true} satisfies LoopHeightPreview);
  const cancel=(pointerId?:number)=>{
    const session=active.current;if(!session||pointerId!==undefined&&pointerId!==session.pointerId)return;
    active.current=undefined;clear(session.token);void client.dispatch('interaction.end',{mode:'resizing',sessionId:session.token}).catch(()=>undefined);
  };
  useEffect(()=>()=>{const session=active.current;if(session){active.current=undefined;client.emit('connection.loop.layout.preview@2',{token:session.token,clear:true});void client.dispatch('interaction.end',{mode:'resizing',sessionId:session.token}).catch(()=>undefined);}},[client]);
  const move=(event:ReactPointerEvent<SVGElement>)=>{
    const session=active.current;if(!session||session.pointerId!==event.pointerId)return false;
    event.preventDefault();event.stopPropagation();session.laneY=Math.min(1e7,Math.max(-1e7,session.origin+(event.clientY-session.startY)/session.zoom));
    client.emit('connection.loop.layout.preview@2',{token:session.token,id:session.id,laneY:session.laneY} satisfies LoopHeightPreview);return true;
  };
  return {
    begin:(event:ReactPointerEvent<SVGGElement>,edge:ConnectionRecord,laneY:number)=>{
      if(event.button!==0||active.current)return;event.preventDefault();event.stopPropagation();
      event.currentTarget.focus({preventScroll:true});
      const token=createId('loop-height');active.current={token,id:edge.id,revision:edge.revision,pointerId:event.pointerId,startY:event.clientY,origin:laneY,laneY,zoom};
      (event.currentTarget.ownerSVGElement??event.currentTarget).setPointerCapture(event.pointerId);
      void client.dispatch('interaction.begin',{mode:'resizing',sessionId:token}).catch(()=>{if(active.current?.token===token)cancel();});
    },move,cancel,
    finish:(event:ReactPointerEvent<SVGElement>)=>{
      const session=active.current;if(!session||session.pointerId!==event.pointerId)return false;move(event);active.current=undefined;
      void client.dispatch('interaction.end',{mode:'resizing',sessionId:session.token}).then(()=>client.dispatch('connection.setLoopLane@2',{id:session.id,expectedRevision:session.revision,laneY:session.laneY}))
        .then(()=>client.emit('connection.loop.layout.preview@2',{token:session.token,id:session.id,laneY:session.laneY,committed:true} satisfies LoopHeightPreview)).catch(()=>clear(session.token));return true;
    },
  };
}

export function LoopHeightHandle({client,edge,lane,scale,onBegin}:{client:ViewClient;edge:ConnectionRecord;lane:NonNullable<RoutePlan['loopLane']>;scale:number;onBegin:(event:ReactPointerEvent<SVGGElement>,edge:ConnectionRecord,laneY:number)=>void}){
  const {center,direction}=lane,y=center.y+direction*((edge.label?edge.labelHeight/2:0)+16)*scale;
  return <g className="connection-loop-height-handle" data-loop-height-handle={edge.id} data-loop-lane-y={center.y} data-loop-side={direction<0?'above':'below'} transform={`translate(${center.x} ${y}) scale(${scale})`} role="button" aria-label="调整循环线高度" tabIndex={0}
    onPointerDown={event=>onBegin(event,edge,center.y)} onDoubleClick={event=>{event.preventDefault();event.stopPropagation();}}
    onKeyDown={event=>{if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;event.preventDefault();event.stopPropagation();const step=event.key==='ArrowUp'?-16:16;let laneY=center.y+step;if(laneY>lane.aboveY&&laneY<lane.belowY)laneY=step<0?lane.aboveY:lane.belowY;void client.dispatch('connection.setLoopLane@2',{id:edge.id,expectedRevision:edge.revision,laneY}).catch(()=>undefined);}}>
    <title>上下拖动，调整循环线高度</title><rect x={-24} y={-16} width={48} height={32} fill="transparent"/><rect className="connection-loop-height-grip" x={-12} y={-3} width={24} height={6} rx={3}/>
  </g>;
}

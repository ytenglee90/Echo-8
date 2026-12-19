'use client';
import { useRef,type PointerEvent as ReactPointerEvent } from 'react';
import type { AIExecutionView } from '../../protocols/ai-execution.ts';
import { ProcessingIndicator } from '../../ui/ProcessingIndicator.tsx';

/** The same markup and label is used on cards, conversations and settings. */
export function ExecutionStatus({view,heading,onOpen,onDragStart,showSymbol=true}:{view:AIExecutionView;heading?:string;onOpen?:()=>void;onDragStart?:(event:ReactPointerEvent<HTMLButtonElement>)=>void;showSymbol?:boolean}) {
  const pointer=useRef<{x:number;y:number;moved:boolean}|undefined>(undefined);
  const running=view.status==='running'||view.status==='pausing';
  const symbol=view.status==='completed'?'✓':view.status==='failed'?'!':view.status==='paused'?'Ⅱ':view.status==='cancelled'?'■':'○';
  const separator=view.label.indexOf(' · '),state=separator<0?view.label:view.label.slice(0,separator),step=separator<0?'':view.label.slice(separator+3);
  const secondary=heading?view.label:step;
  const content=<>{showSymbol&&<span className="ai-execution-symbol" aria-hidden="true">{running?<ProcessingIndicator size={13}/>:symbol}</span>}<span className="ai-execution-label"><span className="ai-execution-phase">{heading??state}</span>{secondary&&<><span className="ai-execution-separator"> · </span><span className="ai-execution-current">{secondary}</span></>}</span></>;
  return <span className="ai-execution-status" data-execution-status={view.status} data-execution-attempt={view.attempt??''} data-execution-sequence={view.sequence} role="status">{onOpen?<button type="button" aria-label={view.label} title={view.label} onPointerDown={onDragStart?event=>{pointer.current={x:event.clientX,y:event.clientY,moved:false};onDragStart(event);}:undefined} onPointerMove={onDragStart?event=>{const start=pointer.current;if(start&&Math.abs(event.clientX-start.x)+Math.abs(event.clientY-start.y)>2)start.moved=true;}:undefined} onPointerCancel={()=>{if(pointer.current)pointer.current.moved=true;}} onClick={event=>{if(event.detail>0&&pointer.current?.moved){event.preventDefault();event.stopPropagation();return;}onOpen();}}>{content}</button>:content}</span>;
}

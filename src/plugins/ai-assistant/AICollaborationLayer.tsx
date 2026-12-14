'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import { emptyCollaborationGraph, type CollaborationState } from '../../protocols/ai-collaboration.ts';
import type { ConnectionNodeGeometry } from '../../protocols/connections.ts';
import { useCanvasEntityLayerRuntime } from '../../ui/canvas-entity-layer-runtime.tsx';
import { useConnectionGesture } from '../../ui/use-connection-gesture.ts';
import { useConnectionTargets } from '../../ui/use-connection-targets.ts';
import { alignCanvasRectToDevicePixels } from '../../ui/canvas-pixel-alignment.ts';
import { canvasNodeDetail } from '../../services/canvas-lod.ts';
import { AICollaborationControls } from './AICollaborationControls.tsx';
import { assistantGeometry } from './collaboration-canvas.ts';
import {appearancePreviewTarget,type AppearancePreview} from '../../protocols/appearance.ts';
import {contrastingInk} from '../../ui/color-contrast.ts';
import {useAssistantCardColor} from './use-assistant-card-color.ts';
import {ExecutionStatus} from './ExecutionStatus.tsx';
import {projectExecution} from './execution-state.ts';
import type {WorkflowHighlight} from '../../protocols/assistant-diagnostics.ts';
import { useAssistantCardTitle } from './use-assistant-card-title.ts';

export function useCollaborationState(client: ViewClient) {
  const [state, setState] = useState<CollaborationState>({ graph: emptyCollaborationGraph() });
  useEffect(() => {
    let current = true,sequence=0;
    const refresh = () => {const id=++sequence;void client.ask<CollaborationState>('ai.collaboration.state@1').then(value => { if (current&&id===sequence) setState(value); }).catch(() => undefined);};
    refresh(); const a = client.subscribeSignal('ai.collaboration.changed@1', refresh),b=client.subscribeSignal('ai.collaboration.telemetry@1',refresh),c=client.subscribeSignal('ai.execution.changed@1',refresh);const stop=()=>{a();b();c();};
    return () => { current = false; stop(); };
  }, [client]);
  return state;
}

/** Cards use the canvas host's gesture state machine. Connections belong to ConnectionLayer. */
export function AICollaborationLayer({ client }: { client: ViewClient }) {
  const state = useCollaborationState(client), runtime = useCanvasEntityLayerRuntime();
  const cardTitle = useAssistantCardTitle(client);
  const defaultColor = useAssistantCardColor(client);
  const { camera, nodeById, selected, previews } = runtime;
  const [error, setError] = useState('');
  const [appearance,setAppearance]=useState<AppearancePreview>();
  const [highlight,setHighlight]=useState<WorkflowHighlight&{runId?:string}>();
  useEffect(()=>client.subscribeSignal('ai.workflow.highlight.clear@1',()=>setHighlight(undefined)),[client]);
  useEffect(()=>client.subscribeSignal<WorkflowHighlight>('ai.workflow.highlight@1',event=>{const value=event.payload;if(value?.version!==1)return;setHighlight(old=>value.cards.length?{...value,runId:state.run?.id}:value.ownerId==='*'||old?.ownerId===value.ownerId?undefined:old);}),[client,state.run?.id]);
  useEffect(()=>client.subscribeSignal<AppearancePreview>('appearance.color.preview',event=>setAppearance(event.payload)),[client]);
  const hovered = useRef<string | undefined>(undefined);
  useEffect(() => () => {
    const id = hovered.current;
    hovered.current = undefined;
    if (id) client.emit('canvas.entity.hover.preview', { id, clear: true });
  }, [client]);
  useEffect(() => {
    const id = hovered.current;
    if (!id || state.graph.cards.some(card => card.id === id)) return;
    hovered.current = undefined;
    client.emit('canvas.entity.hover.preview', { id, clear: true });
  }, [client, state.graph.cards]);
  const clearHover = () => {
    const id = hovered.current;
    hovered.current = undefined;
    if (id) client.emit('canvas.entity.hover.preview', { id, clear: true });
  };
  const external = useConnectionTargets(client, nodeById);
  const geometry = useMemo(() => new Map<string, ConnectionNodeGeometry>([...nodeById.values(), ...external, ...state.graph.cards.map(assistantGeometry)].map(node => [node.id, { ...node, ...previews[node.id] }])), [nodeById, external, state.graph.cards, previews]);
  const connection = useConnectionGesture(client, camera, geometry);
  if (!state.graph.cards.length && !state.error) return null;
  const active = state.run?.state === 'running', detail = canvasNodeDetail(camera.zoom), compact = detail === 'title-only';
  return <div className="ai-collaboration-layer" data-testid="ai-collaboration-layer"
    onKeyDownCapture={event=>{if(event.key==='Escape'&&connection.cancel()){event.preventDefault();event.stopPropagation();}}}
    onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))connection.cancel();}}>
    {(error || state.error) && <p className="ai-collaboration-notice" role="alert">{error || state.error}</p>}
    {state.graph.cards.map(card => {
      const title = cardTitle(card);
      const position = { ...assistantGeometry(card), ...previews[card.id] }, task = state.run?.tasks[card.id], isSelected = selected.has(card.id);
      const frame = alignCanvasRectToDevicePixels(position, camera);
      const preview=appearancePreviewTarget(appearance,'assistant-fill'),color=preview?.entityIds.includes(card.id)&&preview.color?preview.color:card.color??defaultColor,ink=contrastingInk(color);
      const execution=projectExecution(state,card.sessionId);
      const emphasis=(highlight?.runId===state.run?.id?highlight:undefined)?.cards.findLast(c=>c.id===card.id)?.kind;
      return <section key={card.id} className={`ai-collaboration-card canvas-entity-card${isSelected ? ' selected is-selected' : ''}${compact ? ' is-compact overview-detail' : ''}${compact && isSelected ? ' overview-selected' : ''}`}
        data-testid="ai-collaboration-card" data-card-id={card.id} data-detail-mode={detail} data-workflow-highlight={emphasis} aria-label={`助手卡：${card.name}${emphasis?' · '+({keep:'保持',adopt:'采用人工稿',rerun:'重跑',loop:'循环成员',blocked:'暂不放行',entry:'退回目标'}[emphasis]):''}`} aria-description={title === card.name ? undefined : `技能：${title}`} tabIndex={0}
        style={{ width: frame.width, height: frame.height, '--canvas-node-radius': `${frame.height / 2}px`,'--panel':color,'--ink':ink,'--muted':ink, background:color,color:ink, transform: `translate(${camera.x + frame.x * camera.zoom}px, ${camera.y + frame.y * camera.zoom}px) scale(${camera.zoom})` } as CSSProperties}
        onPointerEnter={event => { if (event.pointerType !== 'touch') {hovered.current=card.id;client.emit('canvas.entity.hover.preview', { id: card.id });} }}
        onPointerLeave={() => {if (hovered.current === card.id) clearHover();}}
        onPointerDown={event => {clearHover();if (!(event.target as Element).closest('button,input')) {connection.cancel();runtime.beginEntityDrag(event, position);} }}
        onDoubleClick={event=>{const target=event.target as Element;if(target.closest('button,input')&&!target.closest('.ai-collaboration-port'))return;event.preventDefault();event.stopPropagation();connection.cancel();setError('');void client.dispatch('ai.assistant.openSession',{sessionId:card.sessionId}).catch(reason=>setError(reason instanceof Error?reason.message:String(reason)));}}>
        <div className="ai-collaboration-card-summary">
          <strong className="ai-collaboration-card-name" title={title}>{title}</strong>
          {emphasis&&<span className="ai-workflow-card-badge">{{keep:'保持',adopt:'采用人工稿',rerun:'重跑',loop:'循环成员',blocked:'暂不放行',entry:'退回目标'}[emphasis]}</span>}
          <div className="ai-collaboration-card-status"><ExecutionStatus view={execution} showSymbol={false} heading={compact?title:undefined} onDragStart={event=>{clearHover();connection.cancel();runtime.beginEntityDrag(event,position);}} onOpen={()=>void client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}).catch(reason=>setError(String(reason)))}/></div>
          {!!execution.outputs.length&&<button type="button" className="ai-collaboration-result" onClick={()=>void client.dispatch('ai.execution.open@1',{sessionId:card.sessionId}).catch(reason=>setError(String(reason)))}>查看成果{card.sequence?` · ${task?.sequence?.completed.length??0}/${task?.outputTargets?.titles.length??card.outputTitles.length}`:''}</button>}
          {execution.status==='review'&&<span role="alert">成果已保存，点击右侧按钮交接后继续。</span>}
          {task?.error && <span className="sr-only" role="alert">{task.error}</span>}
        </div>
        <AICollaborationControls client={client} state={state} cardId={card.id} onError={setError}/>
        {(['left', 'right'] as const).map(side => <button key={side} className={`ai-collaboration-port is-${side}`} aria-label={`${card.name}${side === 'left' ? '输入' : '输出'}端口`} title={side==='left'?'连接上游助手使用实线；连接文字、文本框或群组读取资料使用虚线':'连接下游助手使用实线；连接文字、文本框或群组展示成果使用虚线'} disabled={active}
          onPointerDown={event => connection.begin(event, position, false, side)} onPointerMove={connection.move} onPointerUp={event => connection.finish(event)} onPointerCancel={event => connection.finish(event,true)} onLostPointerCapture={event=>connection.finish(event,true)}/>)}
      </section>;
    })}
  </div>;
}

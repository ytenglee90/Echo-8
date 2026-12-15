'use client';

import { useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DetachedWindow, type DetachedWindowIntentV2, type DetachedWindowMode } from './detached-window.ts';
import { ViewWindowContext, WindowHostContext } from './window-host.ts';

export interface DetachedSurfaceControls {
  mode: DetachedWindowMode;
  send(intent: DetachedWindowIntentV2): void;
}

/** A governed UI surface, with a stable React portal through all window moves. */
export function DetachedSurface({ children, label, owner, docked = false }: {
  children(controls: DetachedSurfaceControls): ReactNode;
  label: string;
  owner: string;
  docked?: boolean;
}) {
  const host = useContext(WindowHostContext);
  const bindWindow = host?.bindWindow;
  const home = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<DetachedWindow>();
  useEffect(() => {
    if (!home.current || !bindWindow) return;
    const container = home.current.ownerDocument.createElement('div');
    const instance = new DetachedWindow(home.current, container, bindWindow);
    setController(instance);
    return () => { instance.dispose(); container.remove(); };
  }, [bindWindow]);
  return <div ref={home} className="ui-detached-home">
    {controller && <DetachedSurfaceContent controller={controller} label={label} owner={owner} docked={docked}>
      {children}
    </DetachedSurfaceContent>}
  </div>;
}

function DetachedSurfaceContent({ controller, children, label, owner, docked }: {
  controller: DetachedWindow;
  children(controls: DetachedSurfaceControls): ReactNode;
  label: string;
  owner: string;
  docked: boolean;
}) {
  const host = useContext(WindowHostContext)!;
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const send = (intent: DetachedWindowIntentV2) => { void controller.execute(intent); };
  useEffect(() => {
    if (docked) void controller.execute({ version: 2, action: 'dock' });
  }, [controller, docked]);
  return <>
    {state.mode !== 'docked' && <div className="ui-detached-placeholder" data-detached-placeholder="1">
      <strong>{label}</strong>
      <span>已在独立浮窗中打开</span>
      <button type="button" onClick={() => controller.focus()}>前往浮窗</button>
      <button type="button" onClick={() => send({ version: 2, action: 'dock' })}>返回画布</button>
    </div>}
    {createPortal(<ViewWindowContext.Provider value={controller.container.ownerDocument.defaultView ?? undefined}>
      <div className="ui-detached-content" style={host.themeStyle} data-theme={host.themeMode} data-ui-contribution={owner}>
        {children({ ...state, send })}
        {state.error && <p className="ui-detached-error" role="alert">{state.error}</p>}
      </div>
    </ViewWindowContext.Provider>, controller.container)}
  </>;
}

'use client';

import {
type ReactNode,
useCallback,
useEffect,
useRef,
useState,
} from 'react';
import type { ApplicationKernel } from '../core/kernel.ts';
import { scrollHorizontalOverflow } from '../ui/horizontal-overflow.ts';
import { Icon } from '../ui/Icon.tsx';
import { useNonPassiveWheel } from '../ui/use-non-passive-wheel.ts';
import { ApplicationShellHost } from './ApplicationShellHost.tsx';
import { ApplicationSlot,TopContribution } from './ApplicationSlot.tsx';
import type { ApplicationShellV1,ShellLayoutPropsV1 } from './contracts.ts';
import { SettingsCenter } from './SettingsCenter.tsx';
import { TaskNoticeCenter } from './TaskNoticeCenter.tsx';

export function InfiniteCanvasShell({ kernel }: { kernel: ApplicationKernel }) { return <ApplicationShellHost kernel={kernel} shell={DEFAULT_APPLICATION_SHELL} />; }
export const DEFAULT_APPLICATION_SHELL: ApplicationShellV1 = { version: 1, id: 'canvas', View: InfiniteCanvasShellLayout };
function InfiniteCanvasShellLayout({ kernel, themeMode, themeStyle }: ShellLayoutPropsV1) {
  const welcomeOpen = Boolean(kernel.ui.topSurface(['application.welcome']));
  const [workspaceMounted, setWorkspaceMounted] = useState(!welcomeOpen || kernel.restoredSessionAtStartup);
  if (!welcomeOpen && !workspaceMounted) setWorkspaceMounted(true);
  const lastToolbarTrigger = useRef<HTMLElement | null>(null);
  const restoreToolbarFocus = useCallback(() => {
    if (lastToolbarTrigger.current?.isConnected) lastToolbarTrigger.current.focus();
  }, []);

  const topContributions = kernel.listUI('top.primary');
  const shortcuts = kernel.ui.listShortcuts();
  const rightPrimaryOpen = Boolean(kernel.ui.topSurface(['right.primary']));
  const rightEditorOpen = Boolean(kernel.ui.topSurface(['right.editor']));
  const settingsPages = kernel.ui.listSettingsPages();
  const activeSettingsPage = rightPrimaryOpen
    ? kernel.listUI('right.primary').find(item => item.settings)
    : undefined;
  const groups = [
    ['file', '文件与命令'],
    ['create', '新建'],
    ['assist', '辅助工具'],
    ['history', '撤销与重做'],
    ['tools', '画布工具'],
    ['edit', '编辑'],
    ['appearance', '选中项工具'],
    ['clipboard', '剪贴板'],
    ['status', '画布状态'],
    ['metrics', '文字统计'],
  ] as const;

  return (
    <main
      className="application-shell"
      data-theme={themeMode}
      data-right-primary-open={rightPrimaryOpen ? 'true' : 'false'}
      data-right-editor-open={rightEditorOpen ? 'true' : 'false'}
      data-settings-open={activeSettingsPage ? 'true' : 'false'}
      style={themeStyle}
    >
      <div className="welcome-layer">
        <ApplicationSlot kernel={kernel} slot="application.welcome" />
      </div>
      {(workspaceMounted || !welcomeOpen) && <>
      <header className="top-bar">
        <PrimaryToolbar>
          {groups.map(([group, label]) => {
            const contributions = topContributions.filter((item) => item.group === group);
            if (contributions.length === 0) return null;
            return (
              <div className="toolbar-group" role="group" aria-label={label} key={group}>
                {contributions.map((contribution) => (
                  <TopContribution
                    contribution={contribution}
                    kernel={kernel}
                    shortcuts={shortcuts}
                    onTrigger={element => { lastToolbarTrigger.current = element; }}
                    key={`${contribution.owner}:${contribution.id}`}
                  />
                ))}
              </div>
            );
          })}
        </PrimaryToolbar>
      </header>

      <section className="canvas-host" onPointerDownCapture={(event) => releaseExternalEditableFocus(event.currentTarget)}>
        <ApplicationSlot kernel={kernel} slot="canvas.background" />
        <ApplicationSlot kernel={kernel} slot="canvas.groups" />
        <ApplicationSlot kernel={kernel} slot="canvas.connections" />
        <ApplicationSlot kernel={kernel} slot="canvas.content" />
        <ApplicationSlot kernel={kernel} slot="canvas.selection" />
        <div className="canvas-navigation-layer">
          <ApplicationSlot kernel={kernel} slot="canvas.navigation" />
          <div className="application-status" aria-live="polite">
            <ApplicationSlot kernel={kernel} slot="bottom.status" />
          </div>
        </div>
      </section>

      <aside className="right-rail">
        <ApplicationSlot kernel={kernel} slot="right.editor" />
        {activeSettingsPage ? (
          <SettingsCenter
            pages={settingsPages}
            active={activeSettingsPage}
            onReturnFocus={restoreToolbarFocus}
            onOpen={page => kernel.createViewClient(page.owner).dispatchDynamic(page.settings!.openCommand, undefined)}
          >
            <ApplicationSlot kernel={kernel} slot="right.primary" />
          </SettingsCenter>
        ) : <ApplicationSlot kernel={kernel} slot="right.primary" />}
      </aside>

      <div className="floating-layer">
        <ApplicationSlot kernel={kernel} slot="overlay.floating" />
      </div>
      </>}
      <div className="modal-layer">
        <ApplicationSlot kernel={kernel} slot="overlay.modal" />
        <ApplicationSlot kernel={kernel} slot="command.palette" />
      </div>
      <div className="task-notice-layer" aria-live="polite">
        <TaskNoticeCenter
          scheduler={kernel.tasks}
          persistence={kernel.persistence}
          client={kernel.createViewClient('core.shell')}
        />
      </div>
    </main>
  );
}

function PrimaryToolbar({ children }: { children: ReactNode }) {
  const actionsRef = useRef<HTMLElement>(null);
  const [canRewind, setCanRewind] = useState(false);
  const [canAdvance, setCanAdvance] = useState(false);
  const updateOverflow = useCallback(() => {
    const actions = actionsRef.current;
    if (!actions) return;
    const remaining = actions.scrollWidth - actions.clientWidth - actions.scrollLeft;
    setCanRewind(actions.scrollLeft > 1);
    setCanAdvance(remaining > 1);
  }, []);

  useNonPassiveWheel(actionsRef, (event) => {
    const actions = actionsRef.current;
    if (!actions || !scrollHorizontalOverflow(actions, event)) return;
    event.preventDefault();
    updateOverflow();
  });

  useEffect(() => {
    updateOverflow();
  });

  useEffect(() => {
    const actions = actionsRef.current;
    if (!actions) return undefined;
    const observer = typeof ResizeObserver === 'function'
      ? new ResizeObserver(updateOverflow)
      : undefined;
    observer?.observe(actions);
    globalThis.addEventListener?.('resize', updateOverflow);
    return () => {
      observer?.disconnect();
      globalThis.removeEventListener?.('resize', updateOverflow);
    };
  }, [updateOverflow]);

  return (
    <div className={[
      'primary-toolbar-shell',
      canRewind ? 'has-backward-overflow' : '',
      canAdvance ? 'has-forward-overflow' : '',
    ].filter(Boolean).join(' ')}>
      <nav
        ref={actionsRef}
        className="primary-actions"
        aria-label="主工具栏"
        onScroll={updateOverflow}
      >
        {children}
      </nav>
      {canRewind ? (
        <button
          type="button"
          className="toolbar-overflow-button toolbar-overflow-previous"
          aria-label="返回左侧工具"
          title="返回左侧工具"
          onClick={() => {
            const actions = actionsRef.current;
            if (!actions) return;
            actions.scrollBy({ left: -Math.max(160, actions.clientWidth * 0.72), behavior: 'smooth' });
          }}
        >
          <Icon name="chevron-left" />
        </button>
      ) : null}
      {canAdvance ? (
        <button
          type="button"
          className="toolbar-overflow-button toolbar-overflow-next"
          aria-label="显示右侧更多工具"
          title="显示右侧更多工具"
          onClick={() => {
            const actions = actionsRef.current;
            if (!actions) return;
            actions.scrollBy({ left: Math.max(160, actions.clientWidth * 0.72), behavior: 'smooth' });
          }}
        >
          <Icon name="chevron-right" />
        </button>
      ) : null}
    </div>
  );
}

function releaseExternalEditableFocus(canvasHost: HTMLElement): void {
  const active = globalThis.document?.activeElement;
  if (!(active instanceof HTMLElement) || canvasHost.contains(active)) return;
  if (!active.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
  active.blur();
}

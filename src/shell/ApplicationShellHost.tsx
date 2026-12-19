'use client';
import { type CSSProperties,useEffect,useState,useSyncExternalStore } from 'react';
import type { ApplicationKernel } from '../core/kernel.ts';
import { contrastingInk } from '../ui/color-contrast.ts';
import { WindowHostContext } from '../ui/window-host.ts';
import { ApplicationSlot,ApplicationToolbar } from './ApplicationSlot.tsx';
import type { ApplicationShellV1 } from './contracts.ts';
import { ShellSwapBoundary } from './ShellSwapBoundary.tsx';
import { useWindowKeyboard } from './use-window-keyboard.ts';
export function ApplicationShellHost({ kernel, shell }: { kernel: ApplicationKernel; shell: ApplicationShellV1 }) {
  const [composing, setComposing] = useState(false);
  const [selectedShell, setSelectedShell] = useState(shell);
  if (!composing && selectedShell !== shell) setSelectedShell(shell);
  useEffect(() => {
    const start = () => setComposing(true);
    const end = () => setComposing(false);
    window.addEventListener('compositionstart', start);
    window.addEventListener('compositionend', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('compositionstart', start);
      window.removeEventListener('compositionend', end);
      window.removeEventListener('blur', end);
    };
  }, []);
  const uiVersion = useSyncExternalStore(kernel.ui.subscribe.bind(kernel.ui), kernel.ui.getVersion, () => 0);
  const theme = kernel.ui.getActiveTheme();
  const themeStyle = toThemeStyle(theme.tokens);
  const bindWindow = useWindowKeyboard(kernel);
  useEffect(() => bindWindow(window), [bindWindow]);

  useEffect(() => {
    const modalSurface = kernel.ui.topSurface([
      'overlay.modal',
      'editor.immersive.overlay',
      'command.palette',
    ]);
    const previousFocus = globalThis.document?.activeElement as HTMLElement | null;
    const surfaceKey = modalSurface ? `${modalSurface.owner}:${modalSurface.id}` : undefined;
    let fullscreenWasActive = Boolean(globalThis.document?.fullscreenElement);
    let immersiveEscapePending = false;

    if (surfaceKey) {
      queueMicrotask(() => {
        const root = findSurfaceRoot(surfaceKey);
        if (!root || root.contains(globalThis.document?.activeElement ?? null)) return;
        focusableElements(root)[0]?.focus();
      });
    }

    const handleSurfaceKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !surfaceKey) return;
      const root = findSurfaceRoot(surfaceKey);
      if (!root) return;
      const focusable = focusableElements(root);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && globalThis.document?.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && globalThis.document?.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const dispatchManagedEscape = async () => {
      const activeSurface = kernel.ui.topSurface([
        'overlay.modal',
        'editor.immersive.overlay',
        'command.palette',
      ]);
      const exitsImmersive = activeSurface?.id === 'editor.immersive';
      if (exitsImmersive && immersiveEscapePending) return;
      if (exitsImmersive) immersiveEscapePending = true;
      try {
        await kernel.router.dispatch('system.ui.escape', undefined, 'core.ui');
        if (exitsImmersive && globalThis.document?.fullscreenElement) {
          await globalThis.document.exitFullscreen().catch(() => undefined);
        }
      } finally {
        if (exitsImmersive) immersiveEscapePending = false;
      }
    };
    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      void dispatchManagedEscape();
    };
    const handleFullscreenChange = () => {
      const fullscreenActive = Boolean(globalThis.document?.fullscreenElement);
      const nativeFullscreenWasDismissed = fullscreenWasActive && !fullscreenActive;
      fullscreenWasActive = fullscreenActive;
      if (!nativeFullscreenWasDismissed || immersiveEscapePending) return;
      if (kernel.ui.topSurface(['overlay.modal'])?.id !== 'editor.immersive') return;
      void dispatchManagedEscape();
    };
    globalThis.document?.addEventListener('keydown', handleSurfaceKey, true);
    globalThis.document?.addEventListener('keydown', handleEscapeKey);
    globalThis.document?.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      globalThis.document?.removeEventListener('keydown', handleSurfaceKey, true);
      globalThis.document?.removeEventListener('keydown', handleEscapeKey);
      globalThis.document?.removeEventListener('fullscreenchange', handleFullscreenChange);
      if (modalSurface && previousFocus?.isConnected) queueMicrotask(() => previousFocus.focus());
    };
  }, [kernel, uiVersion]);

  if (selectedShell.version !== 1 || !selectedShell.id || typeof selectedShell.View !== 'function') throw new Error('Unsupported application shell contract');
  const View = selectedShell.View;
  return <WindowHostContext.Provider value={{ version: 1, bindWindow, themeStyle, themeMode: theme.mode }}>
    <ShellSwapBoundary identity={selectedShell.View}><View kernel={kernel} themeMode={theme.mode} themeStyle={themeStyle} renderSlot={slot => slot === 'top.primary' ? <ApplicationToolbar kernel={kernel} /> : <ApplicationSlot kernel={kernel} slot={slot} />} /></ShellSwapBoundary>
  </WindowHostContext.Provider>;
}
function toThemeStyle(tokens: ReturnType<ApplicationKernel['ui']['getActiveTheme']>['tokens']): CSSProperties {
  const panelInk = contrastingInk(tokens.panel);
  const toolbarInk = contrastingInk(tokens.toolbar);
  const editorChromeInk = contrastingInk(tokens.editorChrome);
  const editorPaperInk = contrastingInk(tokens.editorPaper);
  const annotationInk = contrastingInk(tokens.annotation);
  return {
    '--surface': tokens.surface,
    '--panel': tokens.panel,
    '--panel-soft': tokens.panelSoft,
    '--panel-ink': panelInk,
    '--panel-muted': `color-mix(in srgb, ${panelInk} 68%, transparent)`,
    '--panel-faint': `color-mix(in srgb, ${panelInk} 46%, transparent)`,
    '--panel-border': `color-mix(in srgb, ${panelInk} 18%, transparent)`,
    '--panel-border-strong': `color-mix(in srgb, ${panelInk} 28%, transparent)`,
    '--panel-hover': `color-mix(in srgb, ${panelInk} 10%, transparent)`,
    '--ink': tokens.ink,
    '--muted': tokens.muted,
    '--faint': tokens.faint,
    '--border': tokens.border,
    '--border-strong': tokens.borderStrong,
    '--accent': tokens.accent,
    '--accent-soft': tokens.accentSoft,
    '--success': tokens.success,
    '--danger': tokens.danger,
    '--toolbar': tokens.toolbar,
    '--toolbar-ink': toolbarInk,
    '--toolbar-muted': `color-mix(in srgb, ${toolbarInk} 68%, transparent)`,
    '--toolbar-border': `color-mix(in srgb, ${toolbarInk} 18%, transparent)`,
    '--toolbar-hover': `color-mix(in srgb, ${toolbarInk} 10%, transparent)`,
    '--toolbar-active-surface': toolbarInk,
    '--toolbar-active-ink': tokens.toolbar,
    '--rail': tokens.rail,
    '--status': tokens.status,
    '--canvas-background': tokens.canvas,
    '--canvas-grid': tokens.canvasGrid,
    '--node-surface': tokens.nodeSurface,
    '--editor-background': tokens.editor,
    '--editor-paper': tokens.editorPaper,
    '--editor-paper-ink': editorPaperInk,
    '--editor-chrome': tokens.editorChrome,
    '--editor-chrome-ink': editorChromeInk,
    '--editor-chrome-muted': `color-mix(in srgb, ${editorChromeInk} 68%, transparent)`,
    '--editor-chrome-border': `color-mix(in srgb, ${editorChromeInk} 18%, transparent)`,
    '--editor-chrome-hover': `color-mix(in srgb, ${editorChromeInk} 10%, transparent)`,
    '--editor-chrome-active-surface': editorChromeInk,
    '--editor-chrome-active-ink': tokens.editorChrome,
    '--annotation-color': tokens.annotation,
    '--annotation-ink': annotationInk,
    '--group-background': tokens.groupBackground,
    '--control-surface': tokens.control,
    '--selection': tokens.selection,
  } as CSSProperties;
}
function findSurfaceRoot(key: string): HTMLElement | null {
  return globalThis.document?.querySelector<HTMLElement>(`[data-ui-contribution="${key}"]`) ?? null;
}
function focusableElements(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), ' +
    '[href], [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])',
  )].filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
}

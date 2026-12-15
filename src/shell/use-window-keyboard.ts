import { useCallback } from 'react';
import type { ApplicationKernel } from '../core/kernel.ts';

/** Every document uses the same shortcut registry and IME arbitration. */
export function useWindowKeyboard(kernel: ApplicationKernel) {
  return useCallback((targetWindow: Window, onEscape?: () => void) => {
    const localizedEvents = new WeakSet<Event>();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || localizedEvents.has(event) || event.isComposing || event.key === 'Process') return;
      if (event.key === 'Escape' && onEscape) {
        event.preventDefault();
        onEscape();
        return;
      }
      const target = event.target as HTMLElement | null;
      const editable = Boolean(target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
      const ownsLocalHistory = editable && Boolean(target?.closest('[data-local-history="true"]'));
      const hoveredRegion = [...targetWindow.document.querySelectorAll<HTMLElement>('[data-keyboard-region]')]
        .filter(region => region.matches(':hover')).at(-1);
      if (!editable && hoveredRegion && !hoveredRegion.contains(target)) {
        const localized = new KeyboardEvent('keydown', {
          key: event.key, code: event.code, location: event.location,
          ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey,
          metaKey: event.metaKey, repeat: event.repeat, bubbles: true, cancelable: true, composed: true,
        });
        localizedEvents.add(localized);
        hoveredRegion.dispatchEvent(localized);
        if (localized.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
      if (!editable) kernel.ui.setKeyPressed(event.key, true);
      const key = event.key.toLowerCase();
      if (ownsLocalHistory && (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) return;
      const selection = targetWindow.getSelection();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'c' &&
        selection && !selection.isCollapsed && selection.toString().length > 0) return;
      const shortcut = kernel.ui.matchShortcut(event);
      if (editable && !shortcut?.allowInEditable) return;
      if (!editable && event.key === ' ') event.preventDefault();
      if (!shortcut?.command) return;
      event.preventDefault();
      void kernel.createViewClient(shortcut.owner).dispatchDynamic(shortcut.command, undefined);
    };
    const handleKeyUp = (event: KeyboardEvent) => kernel.ui.setKeyPressed(event.key, false);
    const handleBlur = () => kernel.ui.clearPressedKeys();
    targetWindow.addEventListener('keydown', handleKeyDown);
    targetWindow.addEventListener('keyup', handleKeyUp);
    targetWindow.addEventListener('blur', handleBlur);
    const remove = () => {
      targetWindow.removeEventListener('keydown', handleKeyDown);
      targetWindow.removeEventListener('keyup', handleKeyUp);
      targetWindow.removeEventListener('blur', handleBlur);
      kernel.ui.clearPressedKeys();
    };
    const untrack = kernel.resources.track('core.shell', 'listener', remove);
    return () => { remove(); untrack(); };
  }, [kernel]);
}

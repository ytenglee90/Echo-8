import { useEffect } from 'react';

const guards = new Set<() => boolean>();
const beforeUnload = (event: BeforeUnloadEvent) => {
  if (![...guards].some(blocked => blocked())) return;
  event.preventDefault();
  event.returnValue = '';
};

/** Shared UI owns one page listener; each mounted owner releases its guard. */
export function usePageUnloadGuard(blocked: () => boolean): void {
  useEffect(() => {
    const guard = () => blocked();
    guards.add(guard);
    if (guards.size === 1) window.addEventListener('beforeunload', beforeUnload);
    return () => {
      guards.delete(guard);
      if (!guards.size) window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [blocked]);
}

import { useEffect } from 'react';

/** Shared UI owns global listener installation and release for a mounted contribution. */
export function useWindowEvent<K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void, capture = false): void {
  useEffect(() => {
    window.addEventListener(type, listener, capture);
    return () => window.removeEventListener(type, listener, capture);
  }, [type, listener, capture]);
}

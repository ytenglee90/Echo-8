import { createContext, useContext, type CSSProperties } from 'react';

/** Version 1 of the shell's runtime-only external surface contract. */
export interface WindowHostV1 {
  version: 1;
  themeStyle: CSSProperties;
  themeMode: string;
  bindWindow(window: Window, onEscape?: () => void): () => void;
}

export const WindowHostContext = createContext<WindowHostV1 | undefined>(undefined);
export const ViewWindowContext = createContext<Window | undefined>(undefined);
export function useViewWindow(): Window | undefined {
  return useContext(ViewWindowContext) ?? globalThis.window;
}

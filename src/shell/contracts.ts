import type { ComponentType,CSSProperties,ReactNode } from 'react';
import type { UISlot } from '../core/contracts.ts';
import type { ApplicationKernel } from '../core/kernel.ts';

/** Trusted shell layout: business state remains in the same kernel and plugins. */
export interface ShellLayoutPropsV1 {
  kernel: ApplicationKernel;
  themeMode: 'light' | 'dark';
  themeStyle: CSSProperties;
  renderSlot: (slot: UISlot) => ReactNode;
}
export interface ApplicationShellV1 {
  version: 1;
  id: string;
  View: ComponentType<ShellLayoutPropsV1>;
}

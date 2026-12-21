import type { ApplicationKernel } from '../core/kernel.ts';
import { ApplicationShellHost } from '../shell/ApplicationShellHost.tsx';
import { DEFAULT_APPLICATION_SHELL } from '../shell/InfiniteCanvasShell.tsx';
import type { ApplicationShellV1 } from '../shell/contracts.ts';

export function ReadyApplication({kernel,shell=DEFAULT_APPLICATION_SHELL}:{kernel:ApplicationKernel;shell?:ApplicationShellV1}) {
  return <ApplicationShellHost kernel={kernel} shell={shell} />;
}

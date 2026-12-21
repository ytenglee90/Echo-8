'use client';

import { createHostedApplication } from './create-hosted-application.ts';
import { InfiniteCanvasRuntime } from './InfiniteCanvasRuntime.tsx';

export function HostedInfiniteCanvasApplication() {
  return <InfiniteCanvasRuntime createKernel={createHostedApplication} />;
}

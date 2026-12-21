import { HostedInfiniteCanvasApplication } from '@/src/app/HostedInfiniteCanvasApplication.tsx';
import { preinitModule } from 'react-dom';

export default function Home() {
  // Production uses the built client manifest. The development RSC reference
  // arrives later, so prepare its module graph with the initial document.
  // These modules declare factories; the runtime still constructs/starts the
  // kernel only from its browser effect after choosing the launch policy.
  if (process.env.NODE_ENV === 'development') {
    preinitModule('/src/app/HostedInfiniteCanvasApplication.tsx');
    preinitModule('/src/app/create-hosted-application.ts');
    preinitModule('/src/app/ReadyApplication.tsx');
  }
  return <HostedInfiniteCanvasApplication />;
}

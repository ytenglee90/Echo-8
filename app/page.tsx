import { HostedInfiniteCanvasApplication } from '@/src/app/HostedInfiniteCanvasApplication.tsx';
import { preloadModule } from 'react-dom';

export default function Home() {
  // Production uses the built client manifest. The development RSC reference
  // arrives later, so fetch its real module graph with the initial document.
  if (process.env.NODE_ENV === 'development') {
    preloadModule('/src/app/HostedInfiniteCanvasApplication.tsx');
    preloadModule('/src/app/create-hosted-application.ts');
    preloadModule('/src/app/ReadyApplication.tsx');
  }
  return <HostedInfiniteCanvasApplication />;
}

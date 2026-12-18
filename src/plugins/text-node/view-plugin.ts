import { lazy } from 'react';
import { createTextNodePlugin } from './plugin.ts';

const TextNodeCanvasLayer = lazy(() => import('./TextNodeCanvasLayer.tsx').then(module => ({ default: module.TextNodeCanvasLayer })));
const TextNodeEmptyState = lazy(() => import('./TextNodeEmptyState.tsx').then(module => ({ default: module.TextNodeEmptyState })));

export const textNodePlugin = createTextNodePlugin(TextNodeCanvasLayer, TextNodeEmptyState);

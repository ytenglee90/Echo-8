import { lazy } from 'react';
import { createCanvasControlPlugin } from './model.ts';

const CanvasControlPanel = lazy(() => import('./ControlPanel.tsx').then(module => ({ default: module.CanvasControlPanel })));
export const canvasControlPlugin = createCanvasControlPlugin(CanvasControlPanel);

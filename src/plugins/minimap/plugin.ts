import { lazy } from 'react';
import { createMinimapPlugin } from './model.ts';

const MinimapToggle = lazy(() => import('./Minimap.tsx').then(module => ({ default: module.MinimapToggle })));
const Minimap = lazy(() => import('./Minimap.tsx').then(module => ({ default: module.Minimap })));

export const minimapPlugin = createMinimapPlugin(Minimap, MinimapToggle);

import { lazy } from 'react';
import { createShortcutCenterPlugin } from './model.ts';

const ShortcutCenterPanel = lazy(() => import('./ShortcutCenterPanel.tsx').then(module => ({ default: module.ShortcutCenterPanel })));

export const shortcutCenterPlugin = createShortcutCenterPlugin(ShortcutCenterPanel);

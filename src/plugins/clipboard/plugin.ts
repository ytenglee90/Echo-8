import { lazy } from 'react';
import { createClipboardPlugin } from './model.ts';

const ClipboardActions = lazy(() => import('./ClipboardActions.tsx').then(module => ({ default: module.ClipboardActions })));

export const clipboardPlugin = createClipboardPlugin(ClipboardActions);

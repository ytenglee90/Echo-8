import { lazy } from 'react';
import { createSelectionPlugin } from './model.ts';

const SelectionActions = lazy(() => import('./SelectionActions.tsx').then(module => ({ default: module.SelectionActions })));

export const selectionPlugin = createSelectionPlugin(SelectionActions);

import { lazy } from 'react';
import { createSearchReplacePlugin } from './model.ts';

const SearchReplacePanel = lazy(() => import('./SearchReplacePanel.tsx').then(module => ({ default: module.SearchReplacePanel })));

export const searchReplacePlugin = createSearchReplacePlugin(SearchReplacePanel);

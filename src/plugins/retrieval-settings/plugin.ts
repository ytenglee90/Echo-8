import { lazy } from 'react';
import { createRetrievalSettingsPlugin } from './model.ts';

const RetrievalSettingsPanel = lazy(() => import('./RetrievalSettingsPanel.tsx').then(module => ({ default: module.RetrievalSettingsPanel })));

export const retrievalSettingsPlugin = createRetrievalSettingsPlugin(RetrievalSettingsPanel);

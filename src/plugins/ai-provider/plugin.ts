import { lazy } from 'react';
import { createAIProviderPlugin } from './model.ts';

const AIProviderPanel = lazy(() => import('./AIProviderPanel.tsx').then(module => ({ default: module.AIProviderPanel })));
const SemanticProviderSettings = lazy(() => import('./SemanticProviderSettings.tsx').then(module => ({ default: module.SemanticProviderSettings })));

export const aiProviderPlugin = createAIProviderPlugin(AIProviderPanel, SemanticProviderSettings);

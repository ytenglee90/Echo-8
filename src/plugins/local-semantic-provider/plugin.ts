import { lazy } from 'react';
import { createLocalSemanticProviderPlugin } from './model.ts';

const LocalSemanticProviderSettings = lazy(() => import('./LocalSemanticProviderSettings.tsx').then(module => ({ default: module.LocalSemanticProviderSettings })));

export const localSemanticProviderPlugin = createLocalSemanticProviderPlugin(LocalSemanticProviderSettings);

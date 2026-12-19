import { lazy } from 'react';
import { createSmartLayoutPlugin } from './model.ts';

const ArrangeGridActions = lazy(() => import('./ArrangeGridActions.tsx').then(module => ({ default: module.ArrangeGridActions })));

export const smartLayoutPlugin = createSmartLayoutPlugin(ArrangeGridActions);

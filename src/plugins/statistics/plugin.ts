import { lazy } from 'react';
import { createStatisticsPlugin } from './model.ts';

const StatisticsStatus = lazy(() => import('./StatisticsStatus.tsx').then(module => ({ default: module.StatisticsStatus })));

export const statisticsPlugin = createStatisticsPlugin(StatisticsStatus);

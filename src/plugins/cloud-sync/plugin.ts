import { lazy } from 'react';
import { createCloudSyncPlugin } from './model.ts';

const CloudProjectDeleteDialog = lazy(() => import('./CloudProjectDeleteDialog.tsx').then(module => ({ default: module.CloudProjectDeleteDialog })));
const CloudSyncPanel = lazy(() => import('./CloudSyncPanel.tsx').then(module => ({ default: module.CloudSyncPanel })));
const CloudSyncStatus = lazy(() => import('./CloudSyncStatus.tsx').then(module => ({ default: module.CloudSyncStatus })));

export const cloudSyncPlugin = createCloudSyncPlugin(
  CloudSyncStatus,
  CloudSyncPanel,
  CloudProjectDeleteDialog,
);

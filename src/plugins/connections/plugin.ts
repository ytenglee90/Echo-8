import { lazy } from 'react';
import { createConnectionsPlugin } from './model.ts';

const ConnectionControlDialog = lazy(() => import('./ConnectionControlDialog.tsx').then(module => ({ default: module.ConnectionControlDialog })));
const ConnectionLayer = lazy(() => import('./ConnectionLayer.tsx').then(module => ({ default: module.ConnectionLayer })));
const ConnectionToolbarAction = lazy(() => import('./ConnectionToolbarAction.tsx').then(module => ({ default: module.ConnectionToolbarAction })));

export const connectionsPlugin = createConnectionsPlugin(ConnectionLayer, ConnectionToolbarAction,ConnectionControlDialog);

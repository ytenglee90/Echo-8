import { lazy } from 'react';
import { createWorkspaceActionsPlugin } from './model.ts';

const WorkspaceActionsPanel = lazy(() => import('./WorkspaceActionsPanel.tsx').then(module => ({ default: module.WorkspaceActionsPanel })));

export const workspaceActionsPlugin = createWorkspaceActionsPlugin(WorkspaceActionsPanel);

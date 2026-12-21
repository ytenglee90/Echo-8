import { lazy } from 'react';
import { createAIAssistantPlugin } from './model.ts';

const AIAgentOptionsDialog = lazy(() => import('./AIAgentOptionsDialog.tsx').then(module => ({ default: module.AIAgentOptionsDialog })));
const AIAssistantPanel = lazy(() => import('./AIAssistantPanel.tsx').then(module => ({ default: module.AIAssistantPanel })));
const AIAssistantToolbar = lazy(() => import('./AIAssistantToolbar.tsx').then(module => ({ default: module.AIAssistantToolbar })));
const AICollaborationControls = lazy(() => import('./AICollaborationControls.tsx').then(module => ({ default: module.AICollaborationControls })));
const AICollaborationLayer = lazy(() => import('./AICollaborationLayer.tsx').then(module => ({ default: module.AICollaborationLayer })));
const AIMemoryDeleteDialog = lazy(() => import('./AIMemoryDeleteDialog.tsx').then(module => ({ default: module.AIMemoryDeleteDialog })));
const AIRequestInspectionDialog = lazy(() => import('./AIRequestInspectionDialog.tsx').then(module => ({ default: module.AIRequestInspectionDialog })));
const PersonalPreferencesPanel = lazy(() => import('./PersonalPreferencesPanel.tsx').then(module => ({ default: module.PersonalPreferencesPanel })));

export const aiAssistantPlugin = createAIAssistantPlugin(
  AIAssistantPanel,
  AIAssistantToolbar,
  AIMemoryDeleteDialog,
  AIRequestInspectionDialog,
  PersonalPreferencesPanel,
  AIAgentOptionsDialog,
  AICollaborationLayer,
  undefined,
  AICollaborationControls,
);

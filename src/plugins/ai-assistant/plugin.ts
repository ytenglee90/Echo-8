import { AIAssistantPanel } from './AIAssistantPanel.tsx';
import { AIAssistantToolbar } from './AIAssistantToolbar.tsx';
import { AIMemoryDeleteDialog } from './AIMemoryDeleteDialog.tsx';
import { AIRequestInspectionDialog } from './AIRequestInspectionDialog.tsx';
import { createAIAssistantPlugin } from './model.ts';
import { PersonalPreferencesPanel } from './PersonalPreferencesPanel.tsx';
import { AIAgentOptionsDialog } from './AIAgentOptionsDialog.tsx';
import { AICollaborationLayer } from './AICollaborationLayer.tsx';
import { AICollaborationControls } from './AICollaborationControls.tsx';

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

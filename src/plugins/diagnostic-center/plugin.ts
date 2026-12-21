import { lazy } from 'react';
import { createDiagnosticCenterPlugin } from './model.ts';

const DiagnosticCenterPanel = lazy(() => import('./DiagnosticCenterPanel.tsx').then(module => ({ default: module.DiagnosticCenterPanel })));

export const diagnosticCenterPlugin = createDiagnosticCenterPlugin(DiagnosticCenterPanel);

import { lazy } from 'react';
import { createImportExportPlugin } from './model.ts';

const FilePanel = lazy(() => import('./FilePanel.tsx').then(module => ({ default: module.FilePanel })));
const ArtifactDownloadHost = lazy(() => import('./FilePanel.tsx').then(module => ({ default: module.ArtifactDownloadHost })));

export const importExportPlugin = createImportExportPlugin(FilePanel, ArtifactDownloadHost);

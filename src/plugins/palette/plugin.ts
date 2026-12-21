import { lazy } from 'react';
import { createPalettePlugin } from './model.ts';

const GlobalColorPicker = lazy(() => import('./GlobalColorPicker.tsx').then(module => ({ default: module.GlobalColorPicker })));
const PalettePanel = lazy(() => import('./PalettePanel.tsx').then(module => ({ default: module.PalettePanel })));

export const palettePlugin = createPalettePlugin(PalettePanel, GlobalColorPicker);

import { lazy } from 'react';
import { createTextAssistPlugin } from './plugin.ts';

const TextAssistAssociationNotice = lazy(() => import('./TextAssistAssociationNotice.tsx').then(module => ({ default: module.TextAssistAssociationNotice })));

export const textAssistPlugin = createTextAssistPlugin(TextAssistAssociationNotice);

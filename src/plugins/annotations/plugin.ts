import { lazy, createElement  } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import { createAnnotationsPlugin } from './model.ts';

const AnnotationLayer = lazy(() => import('./AnnotationLayer.tsx').then(module => ({ default: module.AnnotationLayer })));
const AnnotationPopup = lazy(() => import('./AnnotationPopup.tsx').then(module => ({ default: module.AnnotationPopup })));

const FloatingAnnotationPopup = ({ client }: { client: ViewClient }) =>
  createElement(AnnotationPopup, { client, surface: 'floating' });
const ImmersiveAnnotationPopup = ({ client }: { client: ViewClient }) =>
  createElement(AnnotationPopup, { client, surface: 'immersive' });

export const annotationsPlugin = createAnnotationsPlugin(
  AnnotationLayer,
  FloatingAnnotationPopup,
  ImmersiveAnnotationPopup,
);

import { createElement,lazy,type ComponentType } from 'react';
import { createEditorPlugin } from './model.ts';
import type { EditorBindingProps } from './view-bindings.tsx';

const DockView = lazy(() => import('./view-bindings.tsx').then(module => ({ default: module.DockView })));
const ImmersiveView = lazy(() => import('./view-bindings.tsx').then(module => ({ default: module.ImmersiveView })));
const ReplacementView = lazy(() => import('./view-bindings.tsx').then(module => ({ default: module.ReplacementView })));
const InputRecoveryView = lazy(() => import('./view-bindings.tsx').then(module => ({ default: module.InputRecoveryView })));
const InputStatusView = lazy(() => import('./view-bindings.tsx').then(module => ({ default: module.InputStatusView })));

export const editorPlugin = createEditorPlugin((mount,drafts) => {
  const bind = (View: ComponentType<EditorBindingProps>) => (props: Omit<EditorBindingProps,'mount'|'drafts'>) => createElement(View,{...props,mount,drafts});
  return {dockView:bind(DockView),immersiveView:bind(ImmersiveView),replacementView:bind(ReplacementView),inputRecoveryView:bind(InputRecoveryView),inputStatusView:bind(InputStatusView)};
});

import { createElement } from 'react';
import { createEditorPlugin } from './model.ts';
import { EditorDock, EditorReplacementPrompt, ImmersiveEditor } from './EditorDock.tsx';
import { MarkdownViewContext } from './EditorWritingArea.tsx';

export const editorPlugin = createEditorPlugin(mount => ({
  dockView: (props: Parameters<typeof EditorDock>[0]) =>
    createElement(MarkdownViewContext.Provider, { value: mount }, createElement(EditorDock, props)),
  immersiveView: (props: Parameters<typeof ImmersiveEditor>[0]) =>
    createElement(MarkdownViewContext.Provider, { value: mount }, createElement(ImmersiveEditor, props)),
  replacementView: EditorReplacementPrompt,
}));

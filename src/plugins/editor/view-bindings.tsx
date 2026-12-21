import type { ReactNode } from 'react';
import type { UISlot,ViewClient } from '../../core/contracts.ts';
import { EditorDraftContext } from './editor-runtime.ts';
import { EditorDock,EditorReplacementPrompt,ImmersiveEditor } from './EditorDock.tsx';
import { EditorInputRecovery,EditorInputStatus } from './EditorInputRecovery.tsx';
import { MarkdownViewContext } from './EditorWritingArea.tsx';
import type { MountMarkdownView } from './markdown-operations.ts';
import type { UncommittedEditorDrafts } from './uncommitted-drafts.ts';

export interface EditorBindingProps { client: ViewClient; mount: MountMarkdownView; drafts: UncommittedEditorDrafts; renderSlot?: (slot: UISlot) => ReactNode }
export function DockView({client,mount,drafts}: EditorBindingProps) {
  return <EditorDraftContext value={drafts}><MarkdownViewContext value={mount}><EditorDock client={client}/></MarkdownViewContext></EditorDraftContext>;
}
export function ImmersiveView({client,mount,drafts,renderSlot}: EditorBindingProps) {
  return <EditorDraftContext value={drafts}><MarkdownViewContext value={mount}><ImmersiveEditor client={client} renderSlot={renderSlot}/></MarkdownViewContext></EditorDraftContext>;
}
export function ReplacementView({client}: EditorBindingProps) { return <EditorReplacementPrompt client={client}/>; }
export function InputRecoveryView({client,drafts}: EditorBindingProps) { return drafts.journal ? <EditorInputRecovery client={client} journal={drafts.journal}/> : null; }
export function InputStatusView({client,drafts}: EditorBindingProps) { return drafts.journal ? <EditorInputStatus client={client} journal={drafts.journal}/> : null; }

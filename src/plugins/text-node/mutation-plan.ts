import type { PluginContext } from '../../core/contracts.ts';
import type { AnnotationClipboardItem } from '../../protocols/annotations.ts';
import type { AssistantContentOrigin,ContentMutationPlan } from '../../protocols/content.ts';
import type { TextDocumentFormat } from '../../protocols/formatting.ts';
import { planContentDelta,type TextContentRecord } from './content-storage.ts';
import { planFormattingEdits } from './formatting-storage.ts';
import { CONTENT_NAMESPACE,NODE_NAMESPACE,type TextNodeRecord } from './operations.ts';

/** The text owner assembles body, format, node revision and external anchors once. */
export async function planTextMutation(context: PluginContext, node: TextNodeRecord, content: TextContentRecord,
  edit: { start: number; deleteCount: number; insert: string; inheritFormat?: TextDocumentFormat;
    annotationCopies?: AnnotationClipboardItem[]; assistantOrigin?: AssistantContentOrigin },
  capabilityPlan = false,
): Promise<ContentMutationPlan & { formatRevision?: number }> {
  const mutation = planContentDelta(context, content, edit.start, edit.deleteCount, edit.insert);
  const formatting = planFormattingEdits(context, node.id, [{
    start: edit.start, deleteCount: edit.deleteCount, insertLength: edit.insert.length,
  }], edit.inheritFormat && edit.insert.length > 0 ? {
    start: edit.start, length: edit.insert.length, format: edit.inheritFormat,
  } : undefined);
  const anchors = await context.capabilities.requestAll('content.anchorTransformPlan@1', {
    nodeId: node.id, start: edit.start, deleteCount: edit.deleteCount, insertLength: edit.insert.length,
  });
  const clones = edit.annotationCopies?.length
    ? await context.capabilities.requestAll('content.annotationClonePlan@1', {
        nodeId: node.id, insertionStart: edit.start, insertionLength: edit.insert.length, items: edit.annotationCopies,
      }) : [];
  const owned: ContentMutationPlan['patches'] = [
    ...mutation.chunkPatches,
    { op: 'set', domain: 'document', namespace: CONTENT_NAMESPACE, key: content.id, value: mutation.content },
    { op: 'set', domain: 'document', namespace: NODE_NAMESPACE, key: node.id,
      value: { ...node, ...(edit.assistantOrigin ? { assistantOrigin: edit.assistantOrigin } : {}),
        revision: node.revision + 1, updatedAt: Date.now() } },
    ...formatting.patches,
  ];
  return {
    nodeId: node.id, revision: mutation.content.revision, length: mutation.content.length, formatRevision: formatting.revision,
    patches: [...(capabilityPlan ? owned.map(patch => ({ ...patch, schemaOwner: 'text-node' })) : owned),
      ...anchors.flatMap(plan => plan.patches), ...clones.flatMap(plan => plan.patches)],
    events: [
      { type: 'content.changed', payload: { nodeId: node.id, revision: mutation.content.revision, length: mutation.content.length } },
      ...(formatting.revision === undefined ? [] : [{ type: 'content.format.changed', payload: { nodeId: node.id, revision: formatting.revision } }]),
      ...anchors.flatMap(plan => plan.events ?? []), ...clones.flatMap(plan => plan.events ?? []),
    ],
  };
}

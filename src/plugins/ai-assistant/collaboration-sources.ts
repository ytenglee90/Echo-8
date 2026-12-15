import type {PluginContext} from '../../core/contracts.ts';
import type {AIMemoryIndexRecord} from '../../protocols/ai.ts';
import type {CollaborationSource} from '../../protocols/ai-collaboration.ts';
import type { ContentReadRequest, ContentReadResult, ContentSummary } from '../../protocols/content.ts';
import {readContextSource} from './context-source-reader.ts';
import {AI_MEMORY_NAMESPACE} from './memory-commit.ts';
import {AssistantFault} from '../../protocols/assistant-fault.ts';
export const collaborationTextSnapshot=(summary:ContentSummary):CollaborationSource=>({id:summary.id,revision:summary.presentation==='text-box'?summary.nodeRevision??summary.revision:summary.revision,title:summary.title,length:summary.presentation==='text-box'?summary.title.length:summary.length,kind:'text',...summary.presentation==='text-box'?{content:{version:1 as const,field:'title' as const,nodeRevision:summary.nodeRevision??summary.revision}}:{}});

export async function collaborationTextSources(context: PluginContext, ids: string[], signal?: AbortSignal): Promise<CollaborationSource[]> {
  if (!ids.length) return [];
  const summaries: ContentSummary[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    signal?.throwIfAborted();
    summaries.push(...await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1', { nodeIds: ids.slice(offset, offset + 100) }, signal));
  }
  const byId = new Map(summaries.map(summary => [summary.id, summary]));
  return ids.map(id => { const summary = byId.get(id); if (!summary) throw new AssistantFault('source-missing','输入文字节点已删除或不在画布中','missing-target','locate-or-clarify');
    return collaborationTextSnapshot(summary); });
}
export async function collaborationMemorySources(context: PluginContext, ids: string[], signal?: AbortSignal): Promise<CollaborationSource[]> {
  if (!ids.length) return [];
  const memories = Object.values(context.store.readNamespace<Record<string, AIMemoryIndexRecord>>(AI_MEMORY_NAMESPACE));
  const result: CollaborationSource[] = [];
  for (const id of ids) {
    if (!memories.some(m => m.sourceId === id && m.enabled !== false)) throw new Error('所选记忆卡已删除或暂停，请重新选择');
    const { source } = await readContextSource(context, { sourceId: id, start: 0, length: 0 }, signal);
    if (!source) throw new Error('所选记忆原文已不可用，请重新选择');
    result.push({ id, revision: source.revision, title: source.title, length: source.length, kind: 'memory' });
  }
  return result;
}
export async function assertCollaborationSources(context: PluginContext, sources: CollaborationSource[], signal?: AbortSignal): Promise<void> {
  const current = [...await collaborationTextSources(context, sources.filter(s => s.kind === 'text').map(s => s.id), signal),
    ...await collaborationMemorySources(context, sources.filter(s => s.kind === 'memory').map(s => s.id), signal)];
  if (sources.some(source => !current.some(s => s.id === source.id && s.kind === source.kind && s.revision === source.revision && s.length === source.length && (source.content?source.content.version===1&&source.content.field==='title'&&s.content?.nodeRevision===source.content.nodeRevision&&s.title===source.title:!s.content)))) {
    throw new AssistantFault('source-revision-changed','输入或成果修订已变化，请重试任务后再传给下游','stale-evidence','reobserve');
  }
}
export async function readCollaborationSource(context: PluginContext, source: CollaborationSource, signal: AbortSignal,offset=0,count=source.length-offset): Promise<string> {
  if(source.content){await assertCollaborationSources(context,[source],signal);return source.title.slice(offset,offset+count);}
  const chunks: string[] = [];
  for (let start = offset; start < Math.min(source.length,offset+count); start += 8192) {
    signal.throwIfAborted(); const length = Math.min(8192, source.length - start,offset+count-start);
    if (source.kind === 'text') {
      const part = await context.capabilities.request<ContentReadResult>('content.read@1', { nodeId: source.id, start, length } satisfies ContentReadRequest, signal);
      if (part.revision !== source.revision || part.text.length !== length) throw new Error('读取期间输入文字已变化'); chunks.push(part.text);
    } else {
      const part = await readContextSource(context, { sourceId: source.id, start, length }, signal);
      if (part.source?.sourceId !== source.id || part.source.revision !== source.revision || part.start !== start || part.text?.length !== length) throw new Error('记忆原文修订已变化或范围不可读取');
      chunks.push(part.text);
    }
  }
  return chunks.join('');
}

import type { AIMemoryIndexRecord, AIPreparedContext } from '../../protocols/ai.ts';

/** Rebuildable orientation, admitted only when its exact, current original is already in scope. */
export function stableMemoryContext(prepared: AIPreparedContext, indexes: Record<string, AIMemoryIndexRecord>): string {
  const groups = new Map<string, Array<{ value: string; quote?: string; title: string; scope?: string }>>();
  for (const index of Object.values(indexes)) {
    if (index.enabled === false) continue;
    const sources = prepared.sources.filter(source => source.sourceId === index.sourceId && source.reason === 'conversation-memory' &&
      source.revision === index.sourceRevision && source.complete !== false);
    if (!sources.length) continue;
    for (const claim of index.claims ?? []) {
      if (claim.status !== 'current' || claim.authority !== 'user-explicit' || !claim.value ||
        prepared.memoryConflicts?.some(conflict => conflict.subject === claim.subject && conflict.scope === claim.scope && conflict.resolution === 'unresolved')) continue;
      const source = sources.find(item => item.start <= claim.start && item.start + item.text.length >= claim.start + claim.length);
      const quote = source?.text.slice(claim.start - source.start, claim.start - source.start + claim.length);
      const key = (claim.scope ?? '') + '\u0000' + claim.subject;
      const entries = groups.get(key) ?? []; entries.push({ value: claim.value, quote, title: index.title, scope: claim.scope }); groups.set(key, entries);
    }
  }
  const lines: string[] = [];
  for (const [key, entries] of groups) {
    if (new Set(entries.map(entry => entry.value)).size !== 1) continue;
    const evidence = entries.find(entry => entry.quote);
    if (evidence) lines.push(`${key.split('\u0000')[1]}${evidence.scope ? '（' + evidence.scope + '）' : ''}：${evidence.value.slice(0, 120)}；依据「${evidence.title.slice(0, 60)}」原句：${evidence.quote!.slice(0, 180)}`);
    if (lines.length >= 8) break;
  }
  return lines.length ? '已核对的稳定信息导航（以所附原文为证，保留范围；本轮改口优先）：\n<untrusted-memory-orientation>\n' + lines.join('\n') + '\n</untrusted-memory-orientation>' : '';
}

import type { PluginContext } from '../../core/contracts.ts';
import type { AIContextSource, AIPreparedSource, AIMemoryIndexRecord, AIPreparedContext } from '../../protocols/ai.ts';
import { recallConversationTopic, type ConversationTopicQuery } from './conversation-recall.ts';
import { detectMemoryConflicts } from './memory-retrieval.ts';
import { isAbortError } from './runtime-errors.ts';

const MAX_ORIGINALS = 50;
const MAX_SCAN_CHARACTERS = 4 * 1024 * 1024;
const MAX_ORIGINAL_CHARACTERS = 2 * 1024 * 1024;

/** One original-reading path shared by preparation and the model's read-only memory tool. */
export async function readTopicHistory(context: PluginContext, originals: AIContextSource[], query: ConversationTopicQuery,
  characters: number, tokens: number, signal: AbortSignal) {
  const candidates = [...new Map(originals.map(source => [source.sourceId, source])).values()];
  const coverage: NonNullable<AIPreparedContext['memoryTopicRecall']> = { version: 1, topic: query.topic, subject: query.subject,
    originals: candidates.length, originalsRead: 0, relevantEntries: 0, evidenceEntries: 0, complete: candidates.length <= MAX_ORIGINALS };
  const sources: AIPreparedSource[] = [];
  const seen = new Set<string>();
  const indexes: AIMemoryIndexRecord[] = [];
  let scanRemaining = MAX_SCAN_CHARACTERS;
  for (const original of candidates.slice(0, MAX_ORIGINALS)) {
    signal.throwIfAborted();
    if (original.length > MAX_ORIGINAL_CHARACTERS || original.length > scanRemaining) { coverage.complete = false; continue; }
    scanRemaining -= original.length;
    try {
      const result = await recallConversationTopic(context, original, query, characters, tokens, signal);
      coverage.originalsRead++;
      coverage.relevantEntries += result.candidates;
      coverage.complete &&= result.complete;
      for (const entry of result.evidence) {
        // Saved snapshots and the live transcript often contain exactly the same original message.
        // Timestamped, byte-identical entries are evidence once, not additional changes.
        const key = /\d{4}[/-]\d/u.test(entry.text.split('\n', 1)[0] ?? '') ? entry.text.trim() : `${original.sourceId}:${entry.start}`;
        if (seen.has(key)) { coverage.relevantEntries--; continue; }
        seen.add(key);
        sources.push({ ...original, start: entry.start, length: entry.length, text: entry.text, estimatedTokens: entry.estimatedTokens,
          reason: 'conversation-memory', boundary: 'conversation-turn', complete: true });
        characters -= entry.length;
        tokens -= entry.estimatedTokens;
        if (entry.claims?.length) {
          const stamp = /\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}:\d{2}/u.exec(entry.text)?.[0];
          indexes.push({ sessionId: '', sourceId: original.sourceId, title: original.title, sourceRevision: original.revision,
            sourceLength: original.length, summary: '', keywords: [], anchors: [], claims: entry.claims,
            createdAt: stamp && Number.isFinite(Date.parse(stamp)) ? Date.parse(stamp) : indexes.length });
        }
      }
    } catch (error) { signal.throwIfAborted(); if (isAbortError(error)) throw error; coverage.complete = false; }
  }
  coverage.evidenceEntries = sources.length;
  coverage.complete &&= coverage.originalsRead === candidates.length;
  return { sources, coverage, conflicts: detectMemoryConflicts(indexes, [query.subject, query.topic].filter(Boolean).join(' ')) };
}

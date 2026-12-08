import type { PluginContext } from '../../core/contracts.ts';
import type { AIContextSource, AIPreparedSource } from '../../protocols/ai.ts';
import { yieldToMainThread } from '../../services/async-control.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { readContextSource } from './context-source-reader.ts';

import { conversationExcerptCandidates, fitConversationExcerpts, type Excerpt } from './conversation-excerpts.ts';

const CHUNK = 8_192;
const MAX_CHUNKS = 16;
const MAX_CANDIDATES = 32;

/** Scan only the current admitted transcript, with a hard read budget and exact revision checks. */
export async function readConversationReadback(context: PluginContext, source: AIContextSource, prompt: string,
  characters: number, tokens: number, excluded: Array<{ start: number; length: number }>, signal: AbortSignal) {
  const empty = { version: 1 as const, scannedCharacters: 0, sourceLength: source.length, complete: false, sources: [] as AIPreparedSource[] };
  if (characters < 160 || tokens < 100 || source.length <= 0) return empty;
  const contiguous = source.length <= (CHUNK - 512) * MAX_CHUNKS;
  const starts = contiguous ? Array.from({ length: Math.ceil(source.length / (CHUNK - 512)) }, (_, i) => i * (CHUNK - 512))
    : [...new Set([0, Math.max(0, Math.floor(source.length / 2) - CHUNK / 2), Math.max(0, source.length - CHUNK),
      ...Array.from({ length: 13 }, (_, i) => Math.floor((source.length - CHUNK) * (i + 1) / 14))])];
  const pool: Excerpt[] = []; const reads: Array<{ start: number; end: number }> = [];
  for (const start of starts.slice(0, MAX_CHUNKS)) {
    signal.throwIfAborted();
    const length = Math.min(CHUNK, source.length - start);
    if (excluded.some(range => range.start <= start && range.start + range.length >= start + length)) continue;
    const read = await readContextSource(context, { sourceId: source.sourceId, start, length }, signal);
    if (read.source?.revision !== source.revision || read.start !== start || read.text?.length !== length)
      throw new Error('当前对话原文在回查期间已变化，请重新发送');
    reads.push({ start, end: start + length });
    for (const item of conversationExcerptCandidates(read.text, prompt)) {
      const absolute = { ...item, start: start + item.start };
      if (!excluded.some(range => absolute.start < range.start + range.length && range.start < absolute.start + absolute.text.length)) pool.push(absolute);
    }
    pool.sort((a, b) => b.score - a.score || b.start - a.start); pool.length = Math.min(MAX_CANDIDATES, pool.length);
    await yieldToMainThread(); signal.throwIfAborted();
  }
  const current = await readContextSource(context, { sourceId: source.sourceId, start: 0, length: 0 }, signal);
  if (current.source?.revision !== source.revision) throw new Error('当前对话原文在回查期间已变化，请重新发送');
  const coverage = [...reads, ...excluded.map(range => ({ start: range.start, end: range.start + range.length }))].sort((a, b) => a.start - b.start);
  let coveredThrough = 0, complete = true;
  for (const range of coverage) { if (range.start > coveredThrough) complete = false; coveredThrough = Math.max(coveredThrough, range.end); }
  return { ...empty, complete: complete && coveredThrough >= source.length,
    scannedCharacters: reads.reduce((sum, range) => sum + range.end - range.start, 0),
    sources: fitConversationExcerpts(pool, characters, tokens).map(item => ({ ...source, start: item.start, length: item.text.length, text: item.text,
      estimatedTokens: estimateAITokens(item.text), complete: false, boundary: 'range' as const, reason: 'conversation-readback' as const })) };
}

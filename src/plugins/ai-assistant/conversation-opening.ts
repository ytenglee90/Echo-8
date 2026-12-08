import type { PluginContext } from '../../core/contracts.ts';
import type { AIContextSource, AIPreparedSource } from '../../protocols/ai.ts';
import { readContextSource } from './context-source-reader.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { isAbortError } from './runtime-errors.ts';

export function conversationOpeningRequest(prompt: string): boolean {
  return /(?:第一次|第一(?:轮|次)|首轮|最开始|最初|最早).{0,8}(?:对话|聊天|说的|说了|问的|问了)|(?:对话|聊天).{0,8}(?:第一(?:轮|次)|首轮|最开始|最初|开头)/u.test(prompt) &&
    !/如果|假如|不要|不必|写一|编一|生成|小说|故事/u.test(prompt);
}

const HEADER = /^\[(用户|助手)(?:[ \t]*·([^\]\r\n]+))?\][ \t]*\r?$/gmu;
const LIMIT = 50;
const PREFIX = 16_384;
function timestamp(header: string | undefined): number | undefined {
  const match = header?.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/u);
  return match ? Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!, +match[4]!, +match[5]!, +(match[6] ?? 0)) : undefined;
}

/** Chronological lookup reads only each original's prefix; lexical ranking cannot prove an opening. */
export async function readConversationOpening(context: PluginContext, candidates: AIContextSource[], characters: number, tokens: number, signal: AbortSignal, unavailableOriginals = 0) {
  const originals = [...new Map(candidates.map(source => [source.sourceId, source])).values()];
  const entries: Array<{ source: AIContextSource; start: number; end: number; text: string; time?: number }> = [];
  let unreadable = unavailableOriginals + Math.max(0, originals.length - LIMIT);
  for (const source of originals.slice(0, LIMIT)) {
    signal.throwIfAborted();
    try {
      const read = await readContextSource(context, { sourceId: source.sourceId, start: 0, length: Math.min(PREFIX, source.length) }, signal);
      if (read.source?.revision !== source.revision || read.start !== 0) throw new Error('对话原文修订已变化');
      const text = read.text ?? '';
      const headers = [...text.matchAll(HEADER)];
      const first = headers.findIndex(header => header[1] === '用户');
      if (first < 0) { if (source.length) unreadable++; continue; }
      const header = headers[first]!;
      const nextUser = headers.slice(first + 1).find(item => item[1] === '用户');
      const end = nextUser?.index ?? (text.length === source.length ? text.length : undefined);
      // Keep complete user evidence even if the assistant's answer is larger than the prefix/budget.
      const userEnd = headers[first + 1]?.index ?? end;
      const budgetEnd = end !== undefined && end - header.index <= characters && estimateAITokens(text.slice(header.index, end)) <= tokens ? end : userEnd;
      if (budgetEnd === undefined) { unreadable++; continue; }
      entries.push({ source, start: header.index, end: budgetEnd, text: text.slice(header.index, budgetEnd), time: timestamp(header[2]) });
    } catch (error) { signal.throwIfAborted(); if (isAbortError(error)) throw error; unreadable++; }
  }
  const dated = entries.filter(entry => entry.time !== undefined).sort((a, b) => a.time! - b.time! || a.start - b.start);
  const first = dated[0] ?? (entries.length === 1 ? entries[0] : undefined);
  if (!first) return { sources: [] as AIPreparedSource[], reply: '当前允许读取的对话原文中没有可定位的开头记录。请检查原文是否仍在当前书籍中，或指定要回查的对话存档。' };
  if (first.text.length > characters || estimateAITokens(first.text) > tokens) return { sources: [] as AIPreparedSource[], reply: '已定位到对话开头，但首条消息超过本轮预算。请从对应对话原文节点开头查看。' };
  const partial = unreadable > 0 || entries.some(entry => entry.time === undefined) && entries.length > 1;
  return { sources: [{ ...first.source, start: first.start, length: first.text.length, text: first.text,
    reason: 'conversation-memory', boundary: 'conversation-turn', complete: true } satisfies AIPreparedSource],
    reply: `${partial ? '在已核验时间的可读记录中，最早找到的一轮是' : '当前可访问的对话原文中，最早一轮是'}：\n\n${first.text.trim().split('\n').map(line => '> ' + line).join('\n')}\n\n[来源 1]` +
      (partial ? '\n部分存档未完成读取或没有时间标记，因此这不代表全部历史的绝对起点。' : '') };
}

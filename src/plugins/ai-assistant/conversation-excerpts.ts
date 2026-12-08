import { estimateAITokens, fitRangeEndToTokenBudget } from './evidence-boundaries.ts';
import { memoryTermOccurrences, MEMORY_STOP_TERMS } from './memory-terms.ts';

export interface Excerpt { start: number; text: string; score: number }
const MAX_CANDIDATES = 32;

export function conversationExcerptCandidates(text: string, prompt: string): Excerpt[] {
  const terms = [...new Set(memoryTermOccurrences(prompt).map(item => item.term))]
    .filter(term => !MEMORY_STOP_TERMS.has(term)).slice(-24);
  const result: Excerpt[] = [];
  const seen = new Set<string>();
  const add = (start: number, end: number) => {
    const raw = text.slice(start, end); const body = raw.trim();
    if (!body || seen.has(body)) return;
    seen.add(body);
    const lower = body.toLocaleLowerCase();
    const score = terms.filter(term => lower.includes(term)).length * 100 +
      (/必须|不得|禁止|确认|修改|改为|约定|唯一/u.test(body) ? 20 : 0) + 1 / (body.length + 1);
    result.push({ start: start + raw.indexOf(body), text: body, score });
    result.sort((a, b) => b.score - a.score || b.start - a.start);
    if (result.length > MAX_CANDIDATES) result.length = MAX_CANDIDATES;
  };
  for (const match of text.matchAll(/[^\r\n]+/gu)) {
    const line = match[0], start = match.index!;
    if (line.length <= 1_200) { add(start, start + line.length); continue; }
    for (const anchor of [0, Math.floor(line.length / 2), line.length - 640])
      add(start + Math.max(0, anchor), start + Math.min(line.length, Math.max(0, anchor) + 640));
    const lower = line.toLocaleLowerCase();
    for (const term of terms) {
      const anchor = lower.indexOf(term);
      if (anchor >= 0) add(start + Math.max(0, anchor - 160), start + Math.min(line.length, anchor + 640));
    }
  }
  return result;
}

export function fitConversationExcerpts(items: Excerpt[], characters: number, tokens: number): Excerpt[] {
  const selected: Excerpt[] = [];
  for (const item of items) {
    if (selected.length >= 4 || characters < 32 || tokens < 32) break;
    if (selected.some(previous => previous.text === item.text ||
      item.start < previous.start + previous.text.length && previous.start < item.start + item.text.length)) continue;
    const end = fitRangeEndToTokenBudget(item.text, 0, Math.min(characters, item.text.length), tokens);
    if (!end) continue;
    const text = item.text.slice(0, end);
    selected.push({ ...item, text }); characters -= text.length; tokens -= estimateAITokens(text) + 16;
  }
  return selected.sort((a, b) => a.start - b.start);
}

/** Exact excerpts, never a generated summary. Explicit gaps prevent a false full-text claim. */
export function longConversationMessage(text: string, prompt: string, tokenBudget: number): string {
  const limit = Math.max(64, Math.floor(tokenBudget));
  const excerpts = fitConversationExcerpts(conversationExcerptCandidates(text, prompt), Math.max(32, limit * 2), Math.max(32, limit - 120));
  const notice = '[该条历史有省略；以下为按问题回查的原文片段，不代表完整原文]';
  const render = () => notice + '\n' + excerpts.map(item => `[原文偏移 ${item.start}+${item.text.length}]\n${item.text}`).join('\n');
  while (excerpts.length && estimateAITokens(render()) + 8 > limit) excerpts.pop();
  return estimateAITokens(render()) + 8 <= limit ? render() : '';
}


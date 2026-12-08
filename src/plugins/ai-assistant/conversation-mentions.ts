import type { PluginContext } from '../../core/contracts.ts';
import type { AIContextSource, AIPreparedSource } from '../../protocols/ai.ts';
import { yieldToMainThread } from '../../services/async-control.ts';
import { readContextSource } from './context-source-reader.ts';
import { conversationMentionRanges } from './conversation-recall.ts';
import type { ConversationMentionQuery } from './conversation-mention-query.ts';

const CHUNK = 16_384;
const SCAN_LIMIT = 16 * 1024 * 1024;
const ORIGINAL_LIMIT = 50;
const IDENTITY_LIMIT = 32_768;
const SAMPLE_LIMIT = 8;

export async function countConversationMentions(context: PluginContext, originals: AIContextSource[], query: ConversationMentionQuery,
  sessions: ReadonlyMap<string, string>, signal: AbortSignal, unavailable = 0) {
  const candidates = [...new Map(originals.map(source => [source.sourceId, source])).values()];
  const stats = { userMessages: 0, assistantMessages: 0, userOccurrences: 0, assistantOccurrences: 0, originals: candidates.length + unavailable,
    originalsRead: 0, matchingTurns: 0, complete: unavailable === 0 && candidates.length <= ORIGINAL_LIMIT };
  const samples: AIPreparedSource[] = [];
  const identities = new Map<string, number>();
  const matchingTurns = new Set<string>();
  let remaining = SCAN_LIMIT - SAMPLE_LIMIT * 2 * CHUNK;
  let sampleBudget = 4_000;
  let reads = 0;
  const windows = new Map<string, string>();
  const read = async (source: AIContextSource, start: number, length: number) => {
    signal.throwIfAborted();
    const pieces: string[] = [];
    for (let cursor = start; cursor < start + length;) {
      const windowStart = Math.floor(cursor / CHUNK) * CHUNK;
      const key = `${source.sourceId}\u0000${source.revision}\u0000${windowStart}`;
      let text = windows.get(key);
      if (text === undefined) {
        const windowLength = Math.min(CHUNK, source.length - windowStart);
        const result = await readContextSource(context, { sourceId: source.sourceId, start: windowStart, length: windowLength }, signal);
        if (result.source?.revision !== source.revision || result.start !== windowStart || result.text?.length !== windowLength) throw new Error('统计期间对话原文已变化，请重试。');
        text = result.text;
        windows.set(key, text);
        if (windows.size > 2) windows.delete(windows.keys().next().value!);
        if (++reads % 4 === 0) await yieldToMainThread();
      }
      const end = Math.min(start + length, windowStart + text.length);
      pieces.push(text.slice(cursor - windowStart, end - windowStart));
      cursor = end;
    }
    return pieces.join('');
  };
  for (const original of candidates.slice(0, ORIGINAL_LIMIT)) {
    signal.throwIfAborted();
    if (original.length * 2 > remaining) { stats.complete = false; continue; }
    remaining -= original.length * 2;
    const directory = await conversationMentionRanges(context, original, signal);
    if (!directory.complete) { stats.complete = false; continue; }
    let originalComplete = true;
    const occurrencesInSource = new Map<string, number>();
    for (const range of directory.ranges) {
      let occurrences = 0;
      let firstMatch = -1;
      let carry = '';
      let header = '';
      let bodyStart = range.start;
      let hashA = 2_166_136_261;
      let hashB = 5381;
      let hashedLength = 0;
      let lastA = hashA;
      let lastB = hashB;
      let trimmedLength = 0;
      for (let position = range.start; position < range.start + range.length; position += CHUNK) {
        const text = await read(original, position, Math.min(CHUNK, range.start + range.length - position));
        const newline = text.indexOf('\n');
        const skip = position === range.start ? newline < 0 ? text.length : newline + 1 : 0;
        if (position === range.start) { header = text.slice(0, skip).trim(); bodyStart = position + skip; }
        const body = text.slice(skip);
        const combined = carry + body;
        for (let offset = combined.indexOf(query.topic); offset >= 0; offset = combined.indexOf(query.topic, offset + 1)) {
          occurrences++;
          if (firstMatch < 0) firstMatch = position + skip - carry.length + offset;
        }
        carry = query.topic.length > 1 ? combined.slice(-(query.topic.length - 1)) : '';
        // Hash a trimmed body incrementally; an archive ending with an extra newline is the same original message.
        for (let i = 0; i < body.length; i++) {
          const whitespace = /\s/u.test(body[i]!);
          if (!hashedLength && whitespace) continue;
          const code = body.charCodeAt(i);
          hashA = Math.imul(hashA ^ code, 16_777_619) >>> 0;
          hashB = (Math.imul(hashB, 33) ^ code) >>> 0;
          hashedLength++;
          if (!whitespace) { lastA = hashA; lastB = hashB; trimmedLength = hashedLength; }
        }
      }
      if (!occurrences) continue;
      const key = [sessions.get(original.sourceId) ?? original.sourceId, range.role, header, lastA, lastB, trimmedLength].join('\u0000');
      const ordinal = (occurrencesInSource.get(key) ?? 0) + 1;
      occurrencesInSource.set(key, ordinal);
      // Preserve repeated identical messages within one conversation; remove only corresponding snapshot copies.
      if (ordinal <= (identities.get(key) ?? 0)) continue;
      if (!identities.has(key) && identities.size >= IDENTITY_LIMIT) { stats.complete = false; originalComplete = false; break; }
      identities.set(key, ordinal);
      if (range.role === '用户') { stats.userMessages++; stats.userOccurrences += occurrences; }
      else { stats.assistantMessages++; stats.assistantOccurrences += occurrences; }
      const matchesRole = query.role === 'both' || query.role === (range.role === '用户' ? 'user' : 'assistant');
      if (matchesRole) matchingTurns.add(`${sessions.get(original.sourceId) ?? original.sourceId}\u0000${range.turn}`);
      if (matchesRole && samples.length < SAMPLE_LIMIT && sampleBudget > query.topic.length) {
        const whole = range.length <= Math.min(1_000, sampleBudget);
        const start = whole ? range.start : Math.max(bodyStart, firstMatch - 80);
        const length = whole ? range.length : Math.min(240, sampleBudget, range.start + range.length - start);
        const text = await read(original, start, length);
        samples.push({ ...original, start, length, text, reason: 'conversation-memory', complete: whole,
          boundary: whole ? 'conversation-turn' : 'range' });
        sampleBudget -= length;
      }
    }
    if (originalComplete) stats.originalsRead++;
  }
  stats.complete &&= stats.originalsRead === candidates.length;
  stats.matchingTurns = matchingTurns.size;
  const messages = query.role === 'user' ? stats.userMessages : query.role === 'assistant' ? stats.assistantMessages : stats.userMessages + stats.assistantMessages;
  const occurrences = query.role === 'user' ? stats.userOccurrences : query.role === 'assistant' ? stats.assistantOccurrences : stats.userOccurrences + stats.assistantOccurrences;
  const lowerBound = stats.complete ? '' : '至少';
  const headline = query.unit === 'occurrences' ? `共${lowerBound}出现 ${occurrences} 次，分布在 ${messages} 条消息中。` : `有${lowerBound} ${messages} 条消息提到${JSON.stringify(query.topic)}。`;
  const breakdown = query.role === 'both' ? `已核验记录中：你的消息 ${stats.userMessages} 条（${stats.userOccurrences} 处），我的回复 ${stats.assistantMessages} 条（${stats.assistantOccurrences} 处）。` : '';
  const noProof = !stats.complete && messages === 0;
  const reply = [
    noProof ? '本轮未能完整核验原文，不能确定提及次数，也不能据此断言没有提到过。' : `按原文字面统计（截至本次提问之前）：${headline}`,
    breakdown,
    `这些匹配分布在${lowerBound} ${stats.matchingTurns} 个对话轮次中。`,
    `已核验 ${stats.originalsRead}/${stats.originals} 份允许的对话原文，已去除同一会话的重复存档副本。`,
    !stats.complete && !noProof ? '覆盖尚未完成，以上是已核验的下限，不是完整总次数。' : '',
    '这里统计的是消息提及与字面出现，不把它等同于实际执行操作或独立讨论的次数。',
    ...samples.map((sample, i) => `${sample.complete ? '原文消息' : '匹配处摘录'}：\n${sample.text.trim().split('\n').map(line => '> ' + line).join('\n')}\n[来源 ${i + 1}]`),
  ].filter(Boolean).join('\n\n');
  // Revision-only guards cover originals not represented by a bounded sample as well.
  const sources: AIPreparedSource[] = [...samples, ...candidates.map(source => ({ ...source, start: 0, length: 0, text: '',
    reason: 'conversation-memory' as const, complete: true, boundary: 'range' as const }))];
  return { stats, sources, reply };
}

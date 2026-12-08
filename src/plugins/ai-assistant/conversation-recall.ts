import type { PluginContext } from '../../core/contracts.ts';
import type { AIContextSource, AISessionRecord, AIMemoryClaimRecord } from '../../protocols/ai.ts';
import { yieldToMainThread } from '../../services/async-control.ts';
import { readContextSource } from './context-source-reader.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { internalTranscriptSourceId } from './transcript-storage.ts';
import { CONVERSATION_FIELD, canonicalConversationField, conversationCorrection } from './conversation-corrections.ts';
import { appendConversationClaims } from './memory-indexing.ts';
import { memoryTermOccurrences, MEMORY_STOP_TERMS } from './memory-terms.ts';

const RANGE = 16_384;
const MAX_SCAN = 128 * RANGE;
const MAX_ENTRY = 12_000;
const MAX_DIRECTORY_ENTRIES = 16_384;
const HEADER = /^\[(用户|助手)(?:[ \t]*·[^\]\r\n]+)?\][ \t]*\r?$/gmu;
const FIELD = CONVERSATION_FIELD;
const CONFIRM = /(?:@(?:确认|修改)|确认(?:为|是)?|确定(?:为|是)?|定为|最终|决定(?:采用)?|改成|改为|就用)/u;
const SUGGEST = /建议|可以设为|可以是|不妨|候选/u;
const REPLACE = /@修改|改成|改为|换成|最终|取代|替换/u;
const DRAFT_TOPIC = /开头|开场|结局|结尾|摘要|提要|大纲|标题|文案|设定|简介|邮件|草稿/u;
const DRAFT_NUMBER = /第\s*([一二三四五六七八九1-9])\s*(?:个|份|版|种|案)/u;
const DRAFT_HEADING = /^[\t ]*(?:(?:#{1,6}|[-*])\s+)?(?:\*\*)?(?:第\s*([一二三四五六七八九1-9])\s*(?:个|份|版|种|案)|(?:版本|方案|草稿)\s*([一二三四五六七八九1-9]))(?:\*\*)?(?=[:：、。 .（(\r\n]|$)(?:[ \t]*[:：、]?[ \t]*)/gmu;
const NAMES = '一二三四五六七八九';
const draftNumber = (value: string) => /^[1-9]$/u.test(value) ? Number(value) : NAMES.indexOf(value) + 1;

interface DraftPart { position: number; start: number; length: number }
export interface ConversationDraftRequest { number?: number; topic?: string; keepFirstSentence: boolean; maxCharacters?: number }

export function conversationDraftRequest(prompt: string): ConversationDraftRequest | undefined {
  if (!/缩|压到|短|简化|精简|润色|改写|重写|扩写|保留|改成/u.test(prompt) || /(?:写进|写入|填入|替换到|画布|节点|卡片|@\[)/u.test(prompt)) return undefined;
  const number = DRAFT_NUMBER.exec(prompt)?.[1];
  if (!number && !/刚才那(?:个|版|份)|(?:确认|选中)的(?:那)?(?:一)?版|刚才选的/u.test(prompt)) return undefined;
  const maxCharacters = /(?:压到|缩到|不超过|最多|控制在|精简到)\s*(\d{1,5})\s*字/u.exec(prompt)?.[1];
  return { ...(number ? { number: draftNumber(number) } : {}), topic: DRAFT_TOPIC.exec(prompt)?.[0],
    keepFirstSentence: /(?:保留|原样留|别改|不要改|别动|不要动|保持)\s*(?:原来的?|原文)?\s*(?:第[一1]句|首句)|(?:第[一1]句|首句)\s*(?:保留|不变|照旧|别改|别动|不要动)/u.test(prompt),
    ...(maxCharacters ? { maxCharacters: Number(maxCharacters) } : {}) };
}

function draftParts(body: string, start: number, orderedList: boolean): DraftPart[] {
  const numbered = /^[\t ]*([1-9])[.、)）][\t ]*/gmu;
  const headings = [...body.matchAll(DRAFT_HEADING)];
  const matches = headings.length >= 2 ? headings : orderedList ? [...body.matchAll(numbered)] : [];
  if (matches.length < 2) return [];
  const parts = matches.flatMap((match, index) => {
    const from = match.index + match[0].length;
    const raw = body.slice(from, matches[index + 1]?.index ?? body.length);
    const trimmed = raw.trim();
    return trimmed ? [{ position: draftNumber(match[1] ?? match[2]!), start: start + from + raw.indexOf(trimmed), length: trimmed.length }] : [];
  });
  return parts.length >= 2 && new Set(parts.map(part => part.position)).size === parts.length ? parts : [];
}

interface Entry {
  start: number;
  length: number;
  turn: number;
  role: '用户' | '助手';
  field?: string;
  fields?: string[];
  terms?: Set<string>;
  claims?: AIMemoryClaimRecord[];
  subject?: string;
  kind?: 'confirmed' | 'suggestion';
  replaces?: number;
  value?: string;
  draftParts?: DraftPart[];
  draftTopic?: string;
  acceptedDraft?: { entryStart: number; position: number };
}

interface Directory {
  revision: number;
  length: number;
  entries: Entry[];
  previous: Map<string, number>;
  turn: number;
  topic?: string;
  expectsVariants: boolean;
  claims: AIMemoryClaimRecord[];
  appended?: { revision: number; length: number };
}

const directories = new WeakMap<PluginContext, Map<string, Directory>>();

export function noteConversationAppend(context: PluginContext, session: AISessionRecord, revision: number): void {
  if (session.transcriptSourceId) return;
  const cache = directories.get(context);
  const sourceId = internalTranscriptSourceId(session.id);
  const directory = cache?.get(sourceId);
  if (!directory) return;
  const previous = directory.appended ?? directory;
  if (revision === previous.revision && session.transcriptLength === previous.length) return;
  if (revision !== session.transcriptRevision || revision !== previous.revision + 1 ||
    session.transcriptLength === undefined || session.transcriptLength <= previous.length) {
    cache!.delete(sourceId);
    return;
  }
  directory.appended = { revision, length: session.transcriptLength };
}

export function invalidateConversationDirectories(context: PluginContext): void {
  directories.delete(context);
}

export function exactHistoryRequest(prompt: string): boolean {
  return /第\s*\d+\s*轮|(?:最早|之前|上次|以前)(?:\S{0,4})?(?:确认|决定|定下|定的|设定|建议)|按旧设定/u.test(prompt);
}

async function readRange(context: PluginContext, source: AIContextSource, start: number, length: number, signal: AbortSignal): Promise<string> {
  const result = await readContextSource(context, { sourceId: source.sourceId, start, length }, signal);
  if (result.source?.revision !== source.revision || result.start !== start || result.text?.length !== length) {
    throw new Error('对话原文在检索期间已变化，请重试。');
  }
  return result.text;
}

async function conversationDirectory(context: PluginContext, source: AIContextSource, signal: AbortSignal): Promise<{ directory?: Directory; reads: number }> {
  const cache = directories.get(context) ?? new Map<string, Directory>();
  directories.set(context, cache);
  const cached = cache.get(source.sourceId);
  if (cached?.revision === source.revision && cached.length === source.length) return { directory: cached, reads: 0 };
  const seed = cached?.appended?.revision === source.revision && cached.appended.length === source.length ? cached : undefined;
  const scanStart = seed?.length ?? 0;
  if (source.length - scanStart > MAX_SCAN) return { reads: 0 };
  const entries = seed?.entries.slice() ?? [];
  const previous = new Map(seed?.previous);
  let offset = scanStart;
  let pending = '';
  let pendingClipped = false;
  let turn = seed?.turn ?? 0;
  let reads = 0;
  let topic = seed?.topic;
  let expectsVariants = seed?.expectsVariants ?? false;
  const claims = seed?.claims.slice() ?? [];
  const add = (role: Entry['role'], rawBody: string, start: number, length: number, bodyStart: number) => {
    const body = rawBody.trim();
    const entryClaims = role === '用户' ? appendConversationClaims(rawBody, bodyStart, claims) : [];
    let acceptedDraft: Entry['acceptedDraft'];
    if (role === '用户') {
      turn++;
      topic = DRAFT_TOPIC.exec(body)?.[0];
      expectsVariants = /(?:给|写|列|生成|拟|出|提供|想).{0,10}?(?:[两二三四五2-5]\s*(?:个|种|版|份)|多(?:个|版|种))(?:.{0,20})/u.test(body);
      const selection = DRAFT_NUMBER.exec(body)?.[1];
      if (selection && /(?:留着|选用|就用|更好|采用|定了|确定用|我选|就它)/u.test(body) && !/不要|先别|如果|假如|[？?]\s*$/u.test(body)) {
        const position = draftNumber(selection);
        const previousDraft = entries.findLast(entry => (!topic || entry.draftTopic === topic) && entry.draftParts?.some(part => part.position === position));
        if (previousDraft) acceptedDraft = { position, entryStart: previousDraft.start };
      }
    }
    const parts = role === '助手' && length <= MAX_ENTRY ? draftParts(body, bodyStart + rawBody.indexOf(body), expectsVariants) : [];
    const mayCorrect = role === '用户' && /修改为|修改成|改为|改成|调整为|更新为/u.test(body);
    const replacedEntries = mayCorrect ? new Set(entries.flatMap(entry => entry.replaces === undefined ? [] : [entry.replaces])) : undefined;
    const correction = mayCorrect ? conversationCorrection(body,
      entries.filter(entry => entry.kind === 'confirmed' && !replacedEntries!.has(entry.start)).flatMap(entry =>
        entry.field && entry.value ? [{ subject: (entry.subject ?? '') + entry.field, value: entry.value }] : [])) : undefined;
    const field = FIELD.exec(body);
    const fieldName = field ? canonicalConversationField(field[0]) : undefined;
    const formal = entryClaims.findLast(claim => fieldName && claim.subject.replaceAll('的', '').endsWith(fieldName));
    const authority = role === '用户' ? CONFIRM.exec(body) : SUGGEST.exec(body);
    const kind = correction ? 'confirmed' as const : authority && !/[？?]\s*$/u.test(body) &&
      !/^(?:如果|假如|假设|请|帮我|还没|尚未|不要|先别)|未确认|没有确认|不确定|没有决定/u.test(body)
      ? role === '用户' ? 'confirmed' as const : 'suggestion' as const : undefined;
    const subject = formal && fieldName ? formal.subject.replaceAll('的', '').slice(0, -fieldName.length) : correction && fieldName ? correction.subject.slice(0, -fieldName.length) : field && /([\p{Letter}\d·_-]{1,24})(?:的)?$/u.exec(body.slice(0, field.index))?.[1]
      ?.replace(/^(?:记住|我|现在|正式|确认|确定|决定|最终|把|将|修改|建议|关于|给)+/u, '').replace(/的$/u, '');
    const key = fieldName ? (subject ?? '') + '\u0000' + fieldName : '';
    const replaces = kind === 'confirmed' && key && (correction || REPLACE.test(body)) ? previous.get(key) : undefined;
    const value = formal?.value ?? correction?.value ?? (field && body.slice(field.index + field[0].length).match(/^(?:\s*(?:是|为|[：:]))\s*([^\r\n。！!？?]+)/u)?.[1]?.trim());
    entries.push({ start, length, turn, role, ...(parts.length ? { draftParts: parts, draftTopic: topic } : {}), ...(acceptedDraft ? { acceptedDraft } : {}),
      ...(fieldName ? { field: fieldName } : {}), ...(subject ? { subject } : {}), ...(value ? { value } : {}),
      fields: [...new Set([...body.matchAll(new RegExp(FIELD.source, 'gu'))].map(match => canonicalConversationField(match[0])))],
      terms: new Set(memoryTermOccurrences(body.replaceAll('年纪', '年龄') + '\n' + entryClaims.map(claim => claim.subject).join('\n')).map(item => item.term)),
      ...(entryClaims.length ? { claims: entryClaims } : {}),
      ...(kind && field ? { kind } : {}), ...(replaces === undefined ? {} : { replaces }) });
    if (kind === 'confirmed' && key) previous.set(key, start);
  };
  for (let start = scanStart; start < source.length; start += RANGE) {
    signal.throwIfAborted();
    const end = Math.min(source.length, start + RANGE);
    const chunk = await readRange(context, source, start, end - start, signal);
    reads++;
    const text = pending + chunk;
    const headers = [...text.matchAll(HEADER)];
    if (pendingClipped) offset = start - pending.length;
    for (let index = 0; index < headers.length; index++) {
      const header = headers[index]!;
      const next = headers[index + 1]?.index ?? (end === source.length ? text.length : undefined);
      if (next === undefined) break;
      const bodyStart = header.index! + header[0].length;
      add(header[1] as Entry['role'], text.slice(bodyStart, Math.min(next, bodyStart + MAX_ENTRY)),
        offset + header.index!, next - header.index!, offset + bodyStart);
    }
    const tail = headers.at(-1);
    const keep = tail?.index ?? Math.max(0, text.length - 256);
    if (end === source.length) break;
    pendingClipped = Boolean(tail && text.length - keep > MAX_ENTRY);
    if (pendingClipped) {
      const bodyStart = tail!.index! + tail![0].length;
      add(tail![1] as Entry['role'], text.slice(bodyStart, bodyStart + MAX_ENTRY), offset + tail!.index!, MAX_ENTRY + 1, offset + bodyStart);
      pending = text.slice(-256);
      offset = end - pending.length;
    } else {
      pending = text.slice(keep);
      offset += keep;
    }
    if (entries.length > MAX_DIRECTORY_ENTRIES) return { reads };
    if (reads % 4 === 0) await yieldToMainThread();
  }
  if (entries.length > MAX_DIRECTORY_ENTRIES) return { reads };
  const directory: Directory = { revision: source.revision, length: source.length, entries, previous, turn, topic, expectsVariants, claims };
  if (directories.get(context) === cache && cache.get(source.sourceId) === cached) {
    if (seed?.appended && seed.appended.revision > source.revision) directory.appended = seed.appended;
    cache.delete(source.sourceId);
    cache.set(source.sourceId, directory);
    if (cache.size > 4) cache.delete(cache.keys().next().value!);
  }
  return { directory, reads };
}

export async function readConversationDraft(context: PluginContext, source: AIContextSource, request: ConversationDraftRequest,
  characters: number, tokens: number, signal: AbortSignal) {
  const { directory } = await conversationDirectory(context, source, signal);
  if (!directory) return { clarify: '这段对话超出本轮可回查的范围。请指明原文范围，或贴出要修改的草稿。' };
  const entries = directory.entries;
  const choices = entries.filter(entry => entry.draftParts?.length && (!request.topic || entry.draftTopic === request.topic) &&
    (!request.number || entry.draftParts.some(part => part.position === request.number)));
  const accepted = entries.findLast(entry => entry.acceptedDraft &&
    choices.some(choice => choice.start === entry.acceptedDraft!.entryStart))?.acceptedDraft;
  const latest = choices.find(entry => entry === entries.at(-1));
  const selected = latest ?? choices.find(entry => entry.start === accepted?.entryStart) ?? (choices.length === 1 ? choices[0] : undefined);
  if (!selected) return { clarify: choices.length ? '对话中有多组草稿。请补充主题或指明你要改写的那一轮。'
    : request.number ? '没有定位到要改的草稿。请指明是哪一轮，或贴出那一版原文。' : undefined };
  const part = selected.draftParts?.find(item => item.position === (request.number ?? (accepted?.entryStart === selected.start ? accepted.position : undefined)));
  if (!part) return { clarify: '你要修改这组草稿中的哪一版？' };
  if (part.length > characters) return { clarify: '这版草稿超过本轮可用范围，请指出要改写的段落。' };
  const text = await readRange(context, source, part.start, part.length, signal);
  const estimatedTokens = estimateAITokens(text);
  if (estimatedTokens > tokens) return { clarify: '这版草稿超过本轮可用范围，请指出要改写的段落。' };
  return { draft: { ...part, text, estimatedTokens } };
}

export async function recallConversation(
  context: PluginContext, source: AIContextSource, prompt: string, characters: number, tokens: number, signal: AbortSignal, previousVersion = false,
) {
  const { directory, reads } = await conversationDirectory(context, source, signal);
  const rawField = FIELD.exec(prompt)?.[0];
  const field = rawField && canonicalConversationField(rawField);
  const numbered = /第\s*(\d+)\s*轮/u.exec(prompt);
  const oldest = /最早|第一次/u.test(prompt);
  const suggestion = /(?:你|助手).{0,12}建议|最早建议/u.test(prompt);
  const applicable = (directory?.entries ?? []).filter(entry => !field || entry.field === field);
  let matches: Entry[];
  let competing = false;
  let ambiguousSubjects: string[] = [];
  if (numbered) matches = (directory?.entries ?? []).filter(entry => entry.turn === Number(numbered[1]));
  else {
    const candidates = applicable.filter(entry => entry.kind === (suggestion ? 'suggestion' : 'confirmed'));
    const subjectMatches = candidates.filter(entry => entry.subject && prompt.includes(entry.subject));
    const subjects = [...new Set(candidates.flatMap(entry => entry.subject ? [entry.subject] : []))];
    if (!subjectMatches.length && field && subjects.length > 1) ambiguousSubjects = subjects.slice(0, 5);
    const relevant = subjectMatches.length ? subjectMatches : ambiguousSubjects.length ? [] : candidates;
    const replaced = new Set(relevant.flatMap(entry => entry.replaces === undefined ? [] : [entry.replaces]));
    const active = oldest || suggestion ? relevant : relevant.filter(entry => !replaced.has(entry.start));
    // Retain competing confirmed decisions as evidence so the caller can ask the user to choose.
    competing = !oldest && !suggestion && active.length > 1;
    matches = previousVersion && active.length === 1 ? relevant.filter(entry => entry.start === active[0]!.replaces)
      : previousVersion ? [] : oldest ? active.slice(0, 1) : active.slice(suggestion ? -1 : -3);
  }
  const evidence = [];
  for (const entry of matches) {
    if (entry.length > characters || entry.length > MAX_ENTRY) continue;
    const text = await readRange(context, source, entry.start, entry.length, signal);
    const estimatedTokens = estimateAITokens(text);
    if (estimatedTokens > tokens) continue;
    evidence.push({ ...entry, text, estimatedTokens });
    characters -= entry.length;
    tokens -= estimatedTokens;
  }
  return { evidence, reads: reads + evidence.length, candidates: matches.length, boundedOut: !directory, competing, ambiguousSubjects };
}

export interface ConversationTopicQuery { topic: string; subject?: string; timeline: boolean }
export function conversationTopicRequest(prompt: string): ConversationTopicQuery | undefined {
  const text = prompt.trim().replace(/^(?:请问|请|帮我|查一下|查看|统计|回顾)\s*/u, '').replace(/[？?。！!]$/u, '');
  if (/^(?:把|将|新建|创建|删除|修改|写|生成|假如|如果)/u.test(text)) return undefined;
  let match = /^(.{1,30}?)(?:更换过|换过|改过|变更过|用过|使用过|持有过)(?:几次|多少次|哪些|什么)?(.{1,24}?)(?:一共)?$/u.exec(text);
  if (match) return { subject: match[1]!.replace(/的$/u, ''), topic: match[2]!.replaceAll('年纪', '年龄'), timeline: true };
  match = /^(.{1,30}?)的(.{1,24}?)(?:是|为)?(?:多少|几岁|什么|哪些|几次|哪种|哪个)(?:呢|呀)?$/u.exec(text);
  if (match) return { subject: match[1], topic: match[2]!.replace(/分别$/u, '').replaceAll('年纪', '年龄'), timeline: /哪些|几次/u.test(text) };
  match = /^(.{1,50}?)(?:[，,]\s*)?(?:我们)?(?:一共|总共)?(?:改了|修改了|改过)(?:几次|多少次)[\s\S]*$/u.exec(text);
  if (match) return { topic: match[1]!.replace(/[，,\s]/gu, ''), timeline: true };
  const field = FIELD.exec(text)?.[0];
  return field && /多少|几岁|是什么|是啥|哪个|哪些|原文|历史|记录/u.test(text)
    ? { topic: canonicalConversationField(field), timeline: /历史|记录|原文|几次|哪些/u.test(text) } : undefined;
}

/** All relevant versions, including discussions and revocations; no semantic top-k can omit a correction. */
export async function recallConversationTopic(context: PluginContext, source: AIContextSource, query: ConversationTopicQuery,
  characters: number, tokens: number, signal: AbortSignal) {
  const { directory, reads } = await conversationDirectory(context, source, signal);
  if (!directory || source.length > 0 && directory.entries.length === 0) return { evidence: [], reads, candidates: 0, complete: false };
  const terms = (text: string) => [...new Set(memoryTermOccurrences(text).map(item => item.term))]
    .filter(term => !/^\p{Script=Han}{3,}$/u.test(term) && !MEMORY_STOP_TERMS.has(term));
  const matches = (entry: Entry, text: string) => { const wanted = terms(text); return wanted.length > 0 && wanted.every(term => entry.terms?.has(term)); };
  const referential = /^(?:这|那|刚才|刚刚|上面|上述|它|他|她)/u.test(query.topic);
  const relevant = directory.entries.filter(entry => referential || matches(entry, query.topic) || query.subject && matches(entry, query.subject));
  const relevantTurns = new Set(relevant.map(entry => entry.turn));
  if (query.timeline) for (const entry of directory.entries) if (entry.role === '用户' && relevantTurns.has(entry.turn - 1) &&
    ['改成', '改为', '换成', '换为', '修改', '润色', '改写'].some(term => entry.terms?.has(term))) relevantTurns.add(entry.turn);
  // Include full exchanges, so an answer or a short follow-up correction retains its antecedent.
  const exchanges = directory.entries.filter(entry => relevantTurns.has(entry.turn));
  const evidence = [];
  // Admit user corrections first when budgets are tight, then all other user originals and assistant discussion.
  const prioritized = [...exchanges].sort((a, b) => Number(Boolean(b.claims?.some(claim => claim.kind === 'modify'))) - Number(Boolean(a.claims?.some(claim => claim.kind === 'modify'))) ||
    Number(b.role === '用户') - Number(a.role === '用户') || a.start - b.start);
  for (const entry of prioritized) {
    if (entry.length > characters || entry.length > MAX_ENTRY) continue;
    const text = await readRange(context, source, entry.start, entry.length, signal);
    const estimatedTokens = estimateAITokens(text);
    if (estimatedTokens > tokens) continue;
    evidence.push({ ...entry, text, estimatedTokens });
    characters -= entry.length;
    tokens -= estimatedTokens;
  }
  evidence.sort((a, b) => a.start - b.start);
  return { evidence, reads: reads + evidence.length, candidates: exchanges.length,
    complete: evidence.length === exchanges.length && !directory.entries.some(entry => entry.length > MAX_ENTRY) };
}

/** A literal-count reader reuses the directory but reads whole matching messages, independently of model context size. */
export async function conversationMentionRanges(context: PluginContext, source: AIContextSource, signal: AbortSignal) {
  const { directory } = await conversationDirectory(context, source, signal);
  if (!directory || source.length > 0 && !directory.entries.length) return { ranges: [], complete: false };
  return { complete: true, ranges: directory.entries.map((entry, index) => {
    const length = (directory.entries[index + 1]?.start ?? source.length) - entry.start;
    return { start: entry.start, length, role: entry.role, turn: entry.turn };
  }) };
}

import { assertNotAborted,yieldToMainThread } from '../../services/async-control.ts';
import { readUtf8TextChunks } from '../../services/text-streams.ts';

/** Counts transcript headings with constant space, even for a multi-MiB line. */
export class TranscriptTurnCounter {
  private state = 0;
  private name = '';
  private turns = 0;
  push(text: string) {
    for (const character of text) {
      const newline = /[\r\n\u2028\u2029]/u.test(character);
      if (this.state === 7) {
        if (newline) { this.turns++; this.state = 0; }
        else if (!/\s/u.test(character)) this.state = 8;
      } else if (this.state === 0) {
        if (character === '[') this.state = 1;
        else if (!newline) this.state = 8;
      } else if (this.state === 1) {
        this.name = character;
        this.state = character === '用' || character === '助' ? 2 : newline ? 0 : 8;
      } else if (this.state === 2) {
        this.state = this.name + character === '用户' || this.name + character === '助手' ? 3 : newline ? 0 : 8;
      } else if (this.state === 3 || this.state === 4) {
        if (character === ']' && this.state === 3) this.state = 7;
        else if (character === '·') this.state = 5;
        else if (/\s/u.test(character)) this.state = 4;
        else this.state = 8;
      } else if (this.state === 5) {
        this.state = character === ']' ? 8 : 6;
      } else if (this.state === 6) {
        if (character === ']') this.state = 7;
      } else if (newline) this.state = 0;
    }
  }
  finish() { return this.turns + (this.state === 7 ? 1 : 0); }
}

/** Retain only the metadata used by the existing index parser, not the whole TXT. */
export async function readMemoryIndexProjection(file: Blob, signal: AbortSignal, waitIfPaused: () => Promise<void>): Promise<string> {
  let pending = '', title = '', keywords: string | undefined, summary = '';
  let section = '', sawKeywords = false, sawSummary = false;
  const accept = (line: string) => {
    if (!title && line.startsWith('原文记忆：')) title = line;
    if (line === '关键词' && !sawKeywords) { section = 'keywords'; sawKeywords = true; return; }
    if (line === '目录摘要（仅用于定位，不是记忆原文）' && !sawSummary) { section = 'summary'; sawSummary = true; return; }
    if (section === 'summary' && line === '用户明确记忆指令') { section = ''; return; }
    if (section === 'keywords' && line.trim() && keywords === undefined) { keywords = line.trimStart(); section = ''; }
    if (section === 'summary' && summary.length < 1001) summary = (summary + ' ' + line).replace(/\s+/gu, ' ').trimStart().slice(0, 1001);
  };
  for await (const text of readUtf8TextChunks(file, signal, 64 * 1024 * 1024, undefined, waitIfPaused)) {
    pending += text;
    let end: number;
    while ((end = pending.search(/[\r\n]/u)) >= 0) {
      if (pending[end] === '\r' && end === pending.length - 1) break;
      accept(pending.slice(0, end));
      pending = pending.slice(end + (pending.slice(end, end + 2) === '\r\n' ? 2 : 1));
    }
    if (pending.length > 1024 * 1024) throw new Error('记忆索引的单行超过安全容量，未导入任何内容');
  }
  accept(pending.replace(/\r$/u, ''));
  return [title, '关键词', keywords ?? '', '目录摘要（仅用于定位，不是记忆原文）', summary.trim(), '用户明确记忆指令'].join('\n');
}

export async function findMemoryAnchor(chunks: readonly string[], term: string, signal: AbortSignal): Promise<number> {
  let carry = '', offset = 0, index = 0;
  for (const chunk of chunks) {
    assertNotAborted(signal);
    const text = carry + chunk;
    const found = text.indexOf(term);
    if (found >= 0) return offset - carry.length + found;
    carry = term.length > 1 ? text.slice(-(term.length - 1)) : '';
    offset += chunk.length;
    if (++index % 8 === 0) await yieldToMainThread();
  }
  return -1;
}

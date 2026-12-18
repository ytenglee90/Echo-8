import { StreamingGraphemeCounter,WritingUnitCounter } from './text-metrics.ts';

/** The same bounded grammar is used by writing, reading, counts and export. */
const INLINE = /\\[\\`*{}[\]()#+\-.!_>~]|(`+)([^\n]*?)\1(?!`)|\*\*(.+?)\*\*(?!\*)|(?<![\p{L}\p{N}])__(.+?)__(?![_\p{L}\p{N}])|~~(.+?)~~|\*([^*\n]+)\*|(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])|\[([^\]\n]+)\]\(([^\s)]+)\)/gu;
export function markdownInlineTokens(text: string) { return text.matchAll(INLINE); }
const MAX_LINE = 64 * 1024;
export interface MarkdownTextRange { start: number; end: number }

/** Streaming, source-offset-aware projection; never buffers an entire long document. */
export class MarkdownTextProjector {
  private buffer = '';
  private offset = 0;
  private continued = false;
  private fence: { marker: string; length: number } | undefined;
  private skipLine = false;
  private table = false;
  private pendingTableHeader: { text: string; offset: number; newline: boolean } | undefined;
  private readonly selection?: MarkdownTextRange;

  constructor(selection?: MarkdownTextRange) { this.selection = selection; }

  /** Copy bounded parser context without replaying an unchanged mounted prefix. */
  fork(): MarkdownTextProjector {
    const next = new MarkdownTextProjector(this.selection);
    next.buffer = this.buffer; next.offset = this.offset; next.continued = this.continued;
    next.fence = this.fence && { ...this.fence }; next.skipLine = this.skipLine;
    next.table = this.table;
    next.pendingTableHeader = this.pendingTableHeader && { ...this.pendingTableHeader };
    return next;
  }

  private isTableDivider(text: string): boolean {
    return text.includes('|') && text.trim().replace(/^\||\|$/gu, '').split('|').every(cell => /^\s*:?-{3,}:?\s*$/u.test(cell));
  }

  private flushTableHeader(table: boolean): string[] {
    const pending = this.pendingTableHeader;
    if (!pending) return [];
    this.pendingTableHeader = undefined;
    const offset = this.offset;
    this.offset = pending.offset;
    this.table = table;
    const projected = this.line(pending.text);
    this.offset = offset;
    return projected === undefined ? [] : [projected, pending.newline ? this.part('\n', pending.offset + pending.text.length) : ''];
  }

  private acceptLine(text: string, newline: boolean): string[] {
    const result = this.flushTableHeader(this.isTableDivider(text));
    if (!this.continued && !this.fence && !this.table && text.includes('|') &&
      !/^\s*(?:\||#|>|[-+*]\s|\d+[.)]\s|`{3,}|~{3,})/u.test(text) && !this.isTableDivider(text)) {
      this.pendingTableHeader = { text, offset: this.offset, newline };
      return result;
    }
    const projected = this.line(text);
    if (projected !== undefined) result.push(projected, newline ? this.part('\n', this.offset + text.length) : '');
    return result;
  }

  push(chunk: string): string[] {
    this.buffer += chunk;
    const result: string[] = [];
    while (this.buffer.length) {
      const newline = this.buffer.indexOf('\n');
      if (newline >= 0 && newline <= MAX_LINE) {
        const line = this.buffer.slice(0, newline);
        result.push(...this.acceptLine(line, true));
        this.offset += newline + 1;
        this.buffer = this.buffer.slice(newline + 1);
        this.continued = false;
        this.skipLine = false;
      } else if (this.buffer.length > MAX_LINE) {
        let boundary = MAX_LINE;
        // Keep complete ordinary inline constructs together at a storage boundary.
        for (const token of markdownInlineTokens(this.buffer.slice(0, MAX_LINE * 2))) {
          if (token.index < boundary && token.index + token[0].length > boundary) { boundary = token.index || MAX_LINE; break; }
        }
        if (boundary > 0 && /[\uD800-\uDBFF]/u.test(this.buffer[boundary - 1])) boundary -= 1;
        result.push(...this.flushTableHeader(false));
        const projected = this.line(this.buffer.slice(0, boundary));
        if (projected !== undefined) result.push(projected);
        this.offset += boundary;
        this.buffer = this.buffer.slice(boundary);
        this.continued = true;
      } else break;
    }
    return result.length ? [result.join('')] : [];
  }

  finish(): string[] {
    const result = this.acceptLine(this.buffer, false);
    result.push(...this.flushTableHeader(false));
    this.offset += this.buffer.length;
    this.buffer = '';
    return result;
  }

  private part(text: string, offset: number): string {
    if (!this.selection) return text;
    const start = Math.max(0, this.selection.start - offset);
    const end = Math.min(text.length, this.selection.end - offset);
    return end > start ? text.slice(start, end) : '';
  }

  private inline(text: string, offset: number, depth = 0): string {
    if (depth >= 6) return this.part(text, offset);
    const parts: string[] = [];
    let cursor = 0;
    for (const token of markdownInlineTokens(text)) {
      const image = token[8] !== undefined && token.index > cursor && text[token.index - 1] === '!';
      parts.push(this.part(text.slice(cursor, token.index - (image ? 1 : 0)), offset + cursor));
      if (token[0].startsWith('\\')) parts.push(this.part(token[0].slice(1), offset + token.index + 1));
      else {
        const inner = token[2] ?? token[3] ?? token[4] ?? token[5] ?? token[6] ?? token[7] ?? token[8];
        const prefix = token[1]?.length ?? (token[3] || token[4] || token[5] ? 2 : 1);
        parts.push(token[1] ? this.part(inner, offset + token.index + prefix) : this.inline(inner, offset + token.index + prefix, depth + 1));
      }
      cursor = token.index + token[0].length;
    }
    parts.push(this.part(text.slice(cursor), offset + cursor));
    return parts.join('');
  }

  private line(source: string): string | undefined {
    if (this.skipLine) return undefined;
    const delimiter = this.continued ? undefined : /^\s*(`{3,}|~{3,})(.*)$/u.exec(source);
    if (this.fence) {
      if (delimiter && delimiter[1][0] === this.fence.marker && delimiter[1].length >= this.fence.length && !delimiter[2].trim()) {
        this.fence = undefined; this.skipLine = true; return undefined;
      }
      return this.part(source, this.offset);
    }
    if (delimiter) {
      this.fence = { marker: delimiter[1][0], length: delimiter[1].length }; this.skipLine = true; return undefined;
    }
    let text = source;
    let offset = this.offset;
    if (!this.continued) {
      if (/^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/u.test(text)) return undefined;
      const prefix = /^(?:\s*>\s?)+(?:#{1,6}\s+|[-+*]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?|^\s*(?:#{1,6}\s+|[-+*]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/u.exec(text)?.[0] ?? '';
      text = text.slice(prefix.length); offset += prefix.length;
      const closing = /\s+#+\s*$/u.exec(text);
      if (/^\s*#{1,6}\s+/u.test(source) && closing) text = text.slice(0, closing.index);
    }
    if (this.isTableDivider(text)) { this.table = true; return undefined; }
    if (text.includes('|') && (this.table || /^\s*\|/u.test(text))) {
      this.table = true;
      const parts: string[] = [];
      let cursor = 0;
      for (let index = 0; index < text.length; index += 1) {
        if (text[index] !== '|' || index > 0 && text[index - 1] === '\\') continue;
        parts.push(this.inline(text.slice(cursor, index), offset + cursor));
        if ((cursor > 0 || index > 0) && index < text.length - 1 && !this.selection) parts.push('\t');
        cursor = index + 1;
      }
      parts.push(this.inline(text.slice(cursor), offset + cursor));
      return parts.join('').trim();
    }
    this.table = false;
    return this.inline(text, offset);
  }
}

export function markdownPlainText(text: string, selection?: MarkdownTextRange): string {
  if (selection && selection.start === selection.end) return '';
  const projector = new MarkdownTextProjector(selection);
  return [...projector.push(text), ...projector.finish()].join('');
}

export function countMarkdownCharacters(text: string, selection?: MarkdownTextRange): number {
  return measureMarkdownText(text, selection).characters;
}

export interface MarkdownTextMetrics { characters: number; writingUnits: number }

function measurePlainText(text: string): MarkdownTextMetrics {
  const writing = new WritingUnitCounter();
  const counter = new StreamingGraphemeCounter(value => writing.pushFeatures(value));
  counter.push(text);
  return { characters: counter.finish().nonWhitespaceGraphemes, writingUnits: writing.value };
}

/** One projection and one segmentation pass for both product-visible counts. */
export function measureMarkdownText(text: string, selection?: MarkdownTextRange): MarkdownTextMetrics {
  if (selection && selection.start === selection.end) return { characters: 0, writingUnits: 0 };
  const projector = new MarkdownTextProjector(selection);
  const writing = new WritingUnitCounter();
  const counter = new StreamingGraphemeCounter(value => writing.pushFeatures(value));
  for (const part of projector.push(text)) counter.push(part);
  for (const part of projector.finish()) counter.push(part);
  return { characters: counter.finish().nonWhitespaceGraphemes, writingUnits: writing.value };
}

/** Window-local cache. Recount only changed projected paragraphs, including Unicode joins. */
export class MarkdownWindowMetrics {
  private source?: string;
  private plain = '';
  private metrics: MarkdownTextMetrics = { characters: 0, writingUnits: 0 };
  private checkpoint?: { prefix: string; plain: string; parser: MarkdownTextProjector };

  measure(source: string): MarkdownTextMetrics {
    if (source === this.source) return this.metrics;
    const boundary = source.lastIndexOf('\n') + 1;
    const prefix = source.slice(0, boundary);
    const reused = this.checkpoint?.prefix === prefix;
    if (!reused) {
      const parser = new MarkdownTextProjector();
      this.checkpoint = { prefix, plain: parser.push(prefix).join(''), parser };
    }
    const checkpoint = this.checkpoint!;
    const tail = checkpoint.parser.fork();
    const plain = checkpoint.plain + [...tail.push(source.slice(boundary)), ...tail.finish()].join('');
    if (this.source === undefined) this.metrics = measurePlainText(plain);
    else if (plain !== this.plain) {
      let start = reused ? checkpoint.plain.length : 0, oldEnd = this.plain.length, newEnd = plain.length;
      while (start < oldEnd && start < newEnd && this.plain[start] === plain[start]) start++;
      while (oldEnd > start && newEnd > start && this.plain[oldEnd - 1] === plain[newEnd - 1]) { oldEnd--; newEnd--; }
      const from = start === 0 ? 0 : this.plain.lastIndexOf('\n', start - 1) + 1;
      const newline = this.plain.indexOf('\n', oldEnd);
      const to = newline < 0 ? this.plain.length : newline + 1;
      const before = measurePlainText(this.plain.slice(from, to));
      const after = measurePlainText(plain.slice(from, to + plain.length - this.plain.length));
      this.metrics = {
        characters: this.metrics.characters - before.characters + after.characters,
        writingUnits: this.metrics.writingUnits - before.writingUnits + after.writingUnits,
      };
    }
    this.source = source;
    this.plain = plain;
    return this.metrics;
  }
}

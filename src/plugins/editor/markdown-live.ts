import type { TextAssistDecoration } from '../../protocols/text-assist.ts';
import { markdownInlineTokens } from '../../services/markdown-text.ts';

type InlineKind = 'syntax' | 'bold' | 'italic' | 'strike' | 'code' | 'link';
interface InlineRange { start: number; end: number; kind: InlineKind }
export interface MarkdownLiveLine {
  start: number;
  end: number;
  kind: 'paragraph' | 'heading' | 'quote' | 'list' | 'task' | 'fence' | 'code' | 'divider';
  heading?: number;
  marker?: string;
  ranges: InlineRange[];
}

function inlineRanges(text: string, offset = 0, depth = 0): InlineRange[] {
  if (depth >= 6 || text.length > 16_384) return [];
  const ranges: InlineRange[] = [];
  const add = (start: number, end: number, kind: InlineKind) => {
    if (end > start) ranges.push({ start: offset + start, end: offset + end, kind });
  };
  for (const match of markdownInlineTokens(text)) {
    const start = match.index;
    const end = start + match[0].length;
    if (match[0].startsWith('\\')) { add(start, start + 1, 'syntax'); continue; }
    const markerLength = match[1]?.length ?? (match[3] || match[4] || match[5] ? 2 : 1);
    const inner = match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? match[7] ?? match[8];
    const innerStart = start + markerLength;
    const innerEnd = innerStart + inner.length;
    add(start, innerStart, 'syntax');
    add(innerEnd, end, 'syntax');
    const kind = match[1] ? 'code' : match[3] || match[4] ? 'bold' : match[5] ? 'strike' : match[6] || match[7] ? 'italic' : 'link';
    add(innerStart, innerEnd, kind);
    if (kind !== 'code') ranges.push(...inlineRanges(inner, offset + innerStart, depth + 1));
  }
  return ranges;
}

/** Plans only the mounted range. Raw source offsets and line boundaries stay authoritative. */
export function planLiveMarkdown(text: string): MarkdownLiveLine[] {
  let start = 0;
  let fence: { marker: string; length: number } | undefined;
  return text.split('\n').map(line => {
    const plan: MarkdownLiveLine = { start, end: start + line.length, kind: 'paragraph', ranges: [] };
    start = plan.end + 1;
    const delimiter = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (delimiter && delimiter[1][0] === fence.marker && delimiter[1].length >= fence.length && !delimiter[2].trim()) {
        plan.kind = 'fence'; fence = undefined;
        plan.ranges = [{ start: 0, end: line.length, kind: 'syntax' }];
      } else plan.kind = 'code';
      return plan;
    }
    if (delimiter) {
      fence = { marker: delimiter[1][0], length: delimiter[1].length };
      plan.kind = 'fence'; plan.ranges = [{ start: 0, end: line.length, kind: 'syntax' }];
      return plan;
    }
    const heading = /^(#{1,6})\s+/u.exec(line);
    const quote = /^\s*>\s?/u.exec(line);
    const task = /^\s*[-+*]\s+\[([ xX])\]\s+/u.exec(line);
    const list = /^\s*(?:([-+*])|(\d+)[.)])\s+/u.exec(line);
    let prefix = 0;
    if (heading) { plan.kind = 'heading'; plan.heading = heading[1].length; prefix = heading[0].length; }
    else if (/^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/u.test(line)) {
      plan.kind = 'divider'; prefix = line.length;
    } else if (quote) { plan.kind = 'quote'; prefix = quote[0].length; }
    else if (task) { plan.kind = 'task'; prefix = task[0].length; plan.marker = task[1] === ' ' ? '☐' : '☑'; }
    else if (list) { plan.kind = 'list'; prefix = list[0].length; plan.marker = list[2] ? `${list[2]}.` : '•'; }
    plan.ranges = inlineRanges(line.slice(prefix), prefix);
    if (prefix) plan.ranges.unshift({ start: 0, end: prefix, kind: 'syntax' });
    return plan;
  });
}

/** Revealing syntax is a view-only CSS change, with no DOM/text rewrite or history entry. */
export function syncLiveMarkdownSelection(root: HTMLDivElement, selection?: { start: number; end: number }): boolean {
  let changed = false;
  for (const block of root.children) {
    if (block.nodeType !== 1) continue;
    const start = Number(block.getAttribute('data-markdown-start'));
    const end = Number(block.getAttribute('data-markdown-end'));
    const active = Boolean(selection && (selection.start === selection.end
      ? selection.start >= start && selection.start <= end
      : selection.start <= end && selection.end > start));
    if (block.classList.contains('markdown-line-active') !== active) {
      block.classList.toggle('markdown-line-active', active); changed = true;
    }
  }
  return changed;
}

/** All original markers remain in text nodes so copy, deltas, IME and anchors keep raw offsets. */
export function writeLiveMarkdown(
  root: HTMLDivElement,
  text: string,
  windowStart: number,
  decorations: TextAssistDecoration[],
  selection?: { start: number; end: number },
): void {
  const fragment = root.ownerDocument.createDocumentFragment();
  for (const plan of planLiveMarkdown(text)) {
    const line = text.slice(plan.start, plan.end);
    const block = root.ownerDocument.createElement('div');
    block.className = `markdown-line markdown-line-${plan.kind}`;
    block.dataset.markdownStart = String(plan.start);
    block.dataset.markdownEnd = String(plan.end);
    if (plan.heading) block.dataset.markdownHeading = String(plan.heading);
    if (plan.marker) block.dataset.markdownMarker = plan.marker;
    const lineStart = windowStart + plan.start;
    const lineDecorations = decorations.filter(item => item.start < windowStart + plan.end && item.end > lineStart);
    const boundaries = new Set([0, line.length]);
    const rangeEvents = new Map<number, Array<[InlineKind, number]>>();
    for (const range of plan.ranges) {
      boundaries.add(range.start); boundaries.add(range.end);
      rangeEvents.set(range.start, [...(rangeEvents.get(range.start) ?? []), [range.kind, 1]]);
      rangeEvents.set(range.end, [...(rangeEvents.get(range.end) ?? []), [range.kind, -1]]);
    }
    for (const decoration of lineDecorations) {
      boundaries.add(Math.max(0, decoration.start - lineStart));
      boundaries.add(Math.min(line.length, decoration.end - lineStart));
    }
    const sorted = [...boundaries].sort((a, b) => a - b);
    const activeKinds = new Map<InlineKind, number>();
    if (!line) block.appendChild(root.ownerDocument.createElement('br'));
    for (let index = 0; index < sorted.length - 1; index += 1) {
      const start = sorted[index], end = sorted[index + 1];
      for (const [kind, delta] of rangeEvents.get(start) ?? []) activeKinds.set(kind, (activeKinds.get(kind) ?? 0) + delta);
      const span = root.ownerDocument.createElement('span');
      span.textContent = line.slice(start, end);
      const kinds = [...activeKinds].filter(([, count]) => count > 0).map(([kind]) => kind);
      for (const kind of kinds) span.classList.add(`markdown-${kind}`);
      if (!kinds.includes('syntax')) {
        const active = lineDecorations.filter(item => item.start <= lineStart + start && item.end >= lineStart + end);
        const correction = active.find(item => item.kind === 'correction');
        const reference = active.find(item => item.kind === 'node-reference');
        if (correction) {
          span.classList.add('text-assist-correction'); span.dataset.textAssistId = correction.id; span.title = correction.message;
        } else if (reference) {
          span.classList.add('text-assist-reference'); span.dataset.textAssistId = reference.id; span.title = `跳转到文字节点“${reference.title}”`;
        }
      }
      block.appendChild(span);
    }
    fragment.append(block);
  }
  root.replaceChildren(fragment);
  syncLiveMarkdownSelection(root, selection);
}

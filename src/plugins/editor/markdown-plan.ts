import { markdownInlineTokens } from '../../services/markdown-text.ts';

export type InlineKind = 'syntax' | 'bold' | 'italic' | 'strike' | 'code' | 'link';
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
type Fence = {marker: string; length: number} | undefined;
interface PlannedLine { text: string; plan: MarkdownLiveLine; fence: Fence }
export interface MarkdownPlanSnapshot { lines: PlannedLine[] }
export function replanLastMarkdownLine(previous: MarkdownPlanSnapshot, text: string): MarkdownPlanSnapshot {
  const before = previous.lines;
  const last = before.at(-1)!;
  const next = planLine(text, last.plan.start, before.at(-2)?.fence);
  return { lines: [...before.slice(0, -1), { text, ...next }] };
}
const sameFence = (a: Fence, b: Fence) => a?.marker === b?.marker && a?.length === b?.length;
function planLine(line: string, start: number, fence: Fence): {plan: MarkdownLiveLine; fence: Fence} {
    const plan: MarkdownLiveLine = { start, end: start + line.length, kind: 'paragraph', ranges: [] };
    
    const delimiter = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (delimiter && delimiter[1][0] === fence.marker && delimiter[1].length >= fence.length && !delimiter[2].trim()) {
        plan.kind = 'fence'; fence = undefined;
        plan.ranges = [{ start: 0, end: line.length, kind: 'syntax' }];
      } else plan.kind = 'code';
      return { plan, fence };
    }
    if (delimiter) {
      fence = { marker: delimiter[1][0], length: delimiter[1].length };
      plan.kind = 'fence'; plan.ranges = [{ start: 0, end: line.length, kind: 'syntax' }];
      return { plan, fence };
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
    return { plan, fence };
  }

/** Reuse syntax only when both source text and incoming fence state match. */
export function planMarkdownSnapshot(text: string, previous?: MarkdownPlanSnapshot): MarkdownPlanSnapshot {
  const source = text.split('\n');
  const before = previous?.lines ?? [];
  let prefix = 0, suffix = 0;
  while (prefix < source.length && prefix < before.length && source[prefix] === before[prefix].text) prefix++;
  while (suffix < source.length-prefix && suffix < before.length-prefix && source[source.length-1-suffix] === before[before.length-1-suffix].text) suffix++;
  const lines = before.slice(0, prefix);
  let start = prefix ? lines[prefix-1].plan.end+1 : 0;
  let fence = prefix ? lines[prefix-1].fence : undefined;
  for (let index=prefix;index<source.length;index++) {
    const oldIndex = index >= source.length-suffix ? before.length-source.length+index : -1;
    const old = oldIndex < 0 ? undefined : before[oldIndex];
    if (old && sameFence(fence, oldIndex ? before[oldIndex-1].fence : undefined)) {
      const plan = old.plan.start === start ? old.plan : {...old.plan, start, end:start+source[index].length};
      lines.push({text:source[index], plan, fence:old.fence});
      fence=old.fence;
    } else {
      const next=planLine(source[index],start,fence);
      lines.push({text:source[index],plan:next.plan,fence:next.fence});fence=next.fence;
    }
    start+=source[index].length+1;
  }
  return {lines};
}

export function planLiveMarkdown(text: string): MarkdownLiveLine[] { return planMarkdownSnapshot(text).lines.map(line=>line.plan); }

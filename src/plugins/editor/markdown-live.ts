import type { TextAssistDecoration } from '../../protocols/text-assist.ts';
import { planMarkdownSnapshot,replanLastMarkdownLine,type InlineKind,type MarkdownLiveLine,type MarkdownPlanSnapshot } from './markdown-plan.ts';

interface RenderedLine { text: string; plan: MarkdownLiveLine; decorationKey: string; node: HTMLDivElement; children: ChildNode[] }
interface LiveProjection {
  lines: RenderedLine[];
  active: Set<Element>;
  syntax: MarkdownPlanSnapshot;
  observer?: MutationObserver;
  dirty: Set<Node>;
  nativePlain: Set<Node>;
  nativeComplex: Set<Node>;
  rootDirty: boolean;
  text: string;
  hasDecorations: boolean;
}
const projections = new WeakMap<HTMLDivElement, LiveProjection>();

function markMutations(root: HTMLDivElement, projection: LiveProjection, records: MutationRecord[]) {
  for (const record of records) {
    let node: Node | null = record.target;
    while (node && node !== root && node.parentNode !== root) node = node.parentNode;
    if (!node || node === root) projection.rootDirty = true;
    else {
      projection.dirty.add(node);
      const parent = record.target.parentNode;
      if (record.type === 'characterData' && parent?.parentNode === node &&
        parent.nodeName === 'SPAN' && !(parent as Element).classList.length) projection.nativePlain.add(node);
      else projection.nativeComplex.add(node);
    }
  }
}

export function releaseLiveMarkdown(root: HTMLDivElement): void {
  projections.get(root)?.observer?.disconnect();
  projections.delete(root);
}


/** Revealing syntax is a view-only CSS change, with no DOM/text rewrite or history entry. */
export function syncLiveMarkdownSelection(root: HTMLDivElement, selection?: { start: number; end: number }): boolean {
  const projection = projections.get(root);
  if (projection) {
    const next = new Set<Element>();
    if (selection) {
      let low = 0, high = projection.lines.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (projection.lines[middle].plan.end < selection.start) low = middle + 1;
        else high = middle;
      }
      for (let index = low; index < projection.lines.length; index++) {
        const { plan, node } = projection.lines[index];
        if (plan.start > selection.end || selection.start !== selection.end && plan.start === selection.end) break;
        if (node.parentNode === root) next.add(node);
      }
    }
    let changed = false;
    for (const node of projection.active) if (!next.has(node)) { node.classList.remove('markdown-line-active'); changed = true; }
    for (const node of next) if (!projection.active.has(node)) { node.classList.add('markdown-line-active'); changed = true; }
    projection.active = next;
    return changed;
  }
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
  const previous = projections.get(root);
  if (previous?.observer) markMutations(root, previous, previous.observer.takeRecords());
  // Most typing changes a plain span in the final mounted paragraph. Validate
  // the entire raw source, reparse that line, and retain the native caret DOM.
  // Syntax/decoration changes and structural edits take the full planner path.
  const last = previous?.lines.at(-1);
  if (previous && last && !previous.rootDirty && !previous.hasDecorations && !decorations.length &&
    previous.dirty.size === 1 && previous.nativePlain.has(last.node) && !previous.nativeComplex.has(last.node)) {
    const line = last.node.textContent ?? '';
    if (previous.text.slice(0, last.plan.start) + line === text) {
      const syntax = replanLastMarkdownLine(previous.syntax, line);
      const plan = syntax.lines.at(-1)!.plan;
      if (sameLinePlan(last.plan, plan)) {
        last.text = line; last.plan = plan;
        last.node.dataset.markdownEnd = String(plan.end);
        previous.syntax = syntax; previous.text = text;
        previous.dirty.clear(); previous.nativePlain.clear(); previous.nativeComplex.clear();
        syncLiveMarkdownSelection(root, selection);
        return;
      }
    }
  }
  const syntax = planMarkdownSnapshot(text, previous?.syntax);
  const plans = syntax.lines.map(line => line.plan);
  const lines = syntax.lines.map(line => line.text);
  let prefix = 0, suffix = 0;
  while (previous && prefix < previous.lines.length && prefix < lines.length && previous.lines[prefix].text === lines[prefix]) prefix++;
  while (previous && suffix < previous.lines.length - prefix && suffix < lines.length - prefix &&
    previous.lines[previous.lines.length - suffix - 1].text === lines[lines.length - suffix - 1]) suffix++;
  const rendered = plans.map((plan, index): RenderedLine => {
    const line = lines[index];
    const lineStart = windowStart + plan.start;
    const lineDecorations = decorations.filter(item => item.start < windowStart + plan.end && item.end > lineStart);
    const decorationKey = JSON.stringify(lineDecorations.map(item => [item.kind, item.id, item.start - lineStart, item.end - lineStart,
    item.kind === 'correction' ? item.message : item.title]));
    const native = previous?.lines.length === lines.length && !previous.rootDirty &&
      previous.nativePlain.has(previous.lines[index].node) && !previous.nativeComplex.has(previous.lines[index].node);
    const oldIndex = index < prefix ? index : index >= lines.length - suffix ? previous!.lines.length - lines.length + index : native ? index : -1;
    const old = oldIndex < 0 ? undefined : previous?.lines[oldIndex];
    const untouched = old?.text === line && previous?.observer && !previous.dirty.has(old.node);
    const reusable = old && old.node.parentNode === root && old.decorationKey === decorationKey && sameLinePlan(old.plan, plan) &&
      (untouched || old.node.childNodes.length === old.children.length && old.children.every((child, at) => child === old.node.childNodes[at]) && old.node.textContent === line);
    const node = reusable ? old.node : createLine(root, plan, line, lineStart, lineDecorations);
    if (!reusable || old.plan.start !== plan.start) node.dataset.markdownStart = String(plan.start);
    if (!reusable || old.plan.end !== plan.end) node.dataset.markdownEnd = String(plan.end);
    return { text: line, plan, decorationKey, node, children: reusable ? old.children : [...node.childNodes] };
  });
  if (!previous) {
    const fragment = root.ownerDocument.createDocumentFragment();
    for (const { node } of rendered) fragment.append(node);
    root.replaceChildren(fragment);
  } else if (previous.rootDirty || rendered.length !== previous.lines.length || rendered.some((line, index) => line.node !== previous.lines[index].node)) {
    const retained = new Set<Node>(rendered.map(line => line.node));
    let cursor = root.firstChild;
    for (const { node } of rendered) {
      while (cursor && !retained.has(cursor)) { const next = cursor.nextSibling; cursor.remove(); cursor = next; }
      if (node === cursor) cursor = cursor.nextSibling;
      else root.insertBefore(node, cursor);
    }
    while (cursor) { const next = cursor.nextSibling; cursor.remove(); cursor = next; }
  }
  const projection: LiveProjection = previous ?? { lines: [], active: new Set(), syntax, dirty: new Set(), nativePlain: new Set(), nativeComplex: new Set(), rootDirty: false, text, hasDecorations: false };
  projection.lines = rendered;
  projection.syntax = syntax;
  projection.text = text;
  projection.hasDecorations = decorations.length > 0;
  if (!projection.observer) {
    const Observer = root.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      projection.observer = new Observer(records => markMutations(root, projection, records));
      projection.observer.observe(root, { childList: true, characterData: true, subtree: true });
    }
  }
  projection.observer?.takeRecords();
  projection.dirty.clear();
  projection.nativePlain.clear();
  projection.nativeComplex.clear();
  projection.rootDirty = false;
  projections.set(root, projection);
  syncLiveMarkdownSelection(root, selection);
}

function sameLinePlan(left: MarkdownLiveLine, right: MarkdownLiveLine): boolean {
  return left.kind === right.kind && left.heading === right.heading && left.marker === right.marker &&
    left.ranges.length === right.ranges.length && left.ranges.every((range, index) => {
      const other = right.ranges[index];
      return range.start === other.start && range.end === other.end && range.kind === other.kind;
    });
}

function createLine(root: HTMLDivElement, plan: MarkdownLiveLine, line: string, lineStart: number, lineDecorations: TextAssistDecoration[]): HTMLDivElement {
  const block = root.ownerDocument.createElement('div');
  block.className = `markdown-line markdown-line-${plan.kind}`;
  if (plan.heading) block.dataset.markdownHeading = String(plan.heading);
  if (plan.marker) block.dataset.markdownMarker = plan.marker;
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
  return block;
}

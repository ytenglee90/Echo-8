import type { EditorMarkdownAction } from '../../protocols/editor.ts';
import type { TextDelta } from './text-edit.ts';

export interface MarkdownEdit {
  delta: TextDelta;
  selection: { start: number; end: number };
}

/** Plans one range edit in the mounted window; never reads the whole document. */
export function planMarkdownEdit(
  text: string,
  selection: { start: number; end: number },
  action: EditorMarkdownAction,
): MarkdownEdit | undefined {
  const start = Math.max(0, Math.min(text.length, selection.start));
  const end = Math.max(start, Math.min(text.length, selection.end));
  const selected = text.slice(start, end);
  const longestBackticks = () => {
    let longest = 0;
    for (const match of selected.matchAll(/`+/gu)) longest = Math.max(longest, match[0].length);
    return longest;
  };
  const edit = (from: number, to: number, insert: string, anchor: number, head = anchor): MarkdownEdit => ({
    delta: { start: from, deleteCount: to - from, deletedText: text.slice(from, to), insert },
    selection: { start: anchor, end: head },
  });
  const wrap = (marker: string, placeholder: string) => {
    if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2) {
      const inner = selected.slice(marker.length, -marker.length);
      return edit(start, end, inner, start, start + inner.length);
    }
    if (text.slice(start - marker.length, start) === marker && text.slice(end, end + marker.length) === marker) {
      return edit(start - marker.length, end + marker.length, selected, start - marker.length, end - marker.length);
    }
    const inner = selected || placeholder;
    return edit(start, end, marker + inner + marker, start + marker.length, start + marker.length + inner.length);
  };
  if (action === 'bold') return wrap('**', '加粗文字');
  if (action === 'italic') return wrap('*', '斜体文字');
  if (action === 'strike') return wrap('~~', '删除文字');
  if (action === 'code') {
    const existing = /^(`+)([^]*?)\1$/u.exec(selected);
    if (existing) return edit(start, end, existing[2], start, start + existing[2].length);
    const longest = longestBackticks();
    return wrap('`'.repeat(longest + 1), '代码');
  }
  if (action === 'link') {
    const label = selected || '链接文字';
    const prefix = `[${label}](`;
    return edit(start, end, `${prefix}https://)`, start + prefix.length, start + prefix.length + 8);
  }
  if (action === 'divider' || action === 'code-block') {
    const before = start > 0 && text[start - 1] !== '\n' ? '\n\n' : '';
    const after = end < text.length && text[end] !== '\n' ? '\n\n' : '\n';
    if (action === 'divider') return edit(start, end, `${before}---${after}`, start + before.length + 3 + after.length);
    const longest = Math.max(2, longestBackticks());
    const fence = '`'.repeat(longest + 1);
    const inner = selected || '代码';
    const prefix = `${before}${fence}\n`;
    return edit(start, end, `${prefix}${inner}\n${fence}${after}`, start + prefix.length, start + prefix.length + inner.length);
  }
  if (action === 'preview') return undefined;
  const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  // A selection ending at the next line's beginning excludes that next line.
  const probe = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const newline = text.indexOf('\n', probe);
  const lineEnd = newline < 0 ? text.length : newline;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const heading = action.startsWith('heading-') ? Number(action.slice(-1)) : 0;
  const pattern = heading ? /^#{1,6}\s+/u
    : action === 'quote' ? /^>\s?/u
    : action === 'ordered-list' ? /^\d+[.)]\s+/u
    : action === 'task-list' ? /^[-*+]\s+\[[ xX]\]\s+/u
    : /^[-*+]\s+/u;
  const prefix = (index: number) => heading ? `${'#'.repeat(heading)} `
    : action === 'quote' ? '> '
    : action === 'ordered-list' ? `${index + 1}. `
    : action === 'task-list' ? '- [ ] ' : '- ';
  const remove = lines.every(line => heading ? line.startsWith(prefix(0)) : pattern.test(line));
  const insert = lines.map((line, index) => remove ? line.replace(pattern, '') : prefix(index) + line.replace(pattern, '')).join('\n');
  const collapsed = start === end;
  const firstChange = insert.split('\n')[0].length - lines[0].length;
  return edit(lineStart, lineEnd, insert,
    collapsed ? Math.max(lineStart, start + firstChange) : lineStart,
    collapsed ? Math.max(lineStart, start + firstChange) : lineStart + insert.length);
}

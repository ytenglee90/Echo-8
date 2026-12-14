'use client';

import { createElement, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { markdownInlineTokens } from '../../services/markdown-text.ts';

/** No HTML injection, image fetches or executable URL schemes in document previews. */
export function safeMarkdownHref(value: string): string | undefined {
  return /^(?:https?:\/\/|mailto:|#)/iu.test(value) && !/[\u0000-\u0020\u007f]/u.test(value) ? value : undefined;
}

function inline(text: string, depth = 0): ReactNode {
  if (depth >= 6 || text.length > 16_384) return text;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of markdownInlineTokens(text)) {
    nodes.push(text.slice(cursor, match.index));
    const key = match.index;
    if (match[0].startsWith('\\')) nodes.push(match[0].slice(1));
    else if (match[1]) nodes.push(<code key={key}>{match[2]}</code>);
    else if (match[3] || match[4]) nodes.push(<strong key={key}>{inline(match[3] ?? match[4], depth + 1)}</strong>);
    else if (match[5]) nodes.push(<del key={key}>{inline(match[5], depth + 1)}</del>);
    else if (match[6] || match[7]) nodes.push(<em key={key}>{inline(match[6] ?? match[7], depth + 1)}</em>);
    else {
      const href = safeMarkdownHref(match[9]);
      nodes.push(href ? <a key={key} href={href} target="_blank" rel="noopener noreferrer">{inline(match[8], depth + 1)}</a> : match[0]);
    }
    cursor = match.index + match[0].length;
  }
  nodes.push(text.slice(cursor));
  return nodes;
}

const listPattern = /^\s*(?:([-+*])|(\d+)[.)])\s+(.*)$/u;
const startsBlock = (line: string) => /^(?:#{1,6}\s|\s*>|\s*`{3,}|\s*~{3,}|\s*(?:[-*_]\s*){3,}$)/u.test(line) || listPattern.test(line);
const cells = (line: string) => line.trim().replace(/^\||\|$/gu, '').split('|').map(value => value.trim());
const tableDivider = (line: string) => line.includes('|') && cells(line).every(cell => /^:?-{3,}:?$/u.test(cell));

function blocks(text: string, depth = 0): ReactNode[] {
  const lines = text.split('\n');
  const output: ReactNode[] = [];
  for (let index = 0; index < lines.length;) {
    const key = index;
    const line = lines[index];
    // Cap rich DOM expansion while retaining the rest as literal source text.
    if (output.length >= 1500 || depth >= 6) {
      output.push(<pre key={key}>{lines.slice(index).join('\n')}</pre>);
      break;
    }
    if (!line.trim()) { index += 1; continue; }
    const fence = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`, 'u').test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      output.push(<pre key={key}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*$/u.exec(line);
    if (heading) {
      output.push(createElement(`h${heading[1].length}`, { key }, inline(heading[2])));
      index += 1; continue;
    }
    if (/^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/u.test(line)) {
      output.push(<hr key={key} />); index += 1; continue;
    }
    if (/^\s*>/u.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/u.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/u, ''));
      output.push(<blockquote key={key}>{blocks(quote.join('\n'), depth + 1)}</blockquote>); continue;
    }
    if (index + 1 < lines.length && line.includes('|') && tableDivider(lines[index + 1])) {
      const headers = cells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) rows.push(cells(lines[index++]));
      output.push(<div className="markdown-table-scroll" key={key}><table><thead><tr>{headers.map((cell, i) => <th key={i}>{inline(cell)}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{headers.map((_, j) => <td key={j}>{inline(row[j] ?? '')}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    const list = listPattern.exec(line);
    if (list) {
      const ordered = Boolean(list[2]);
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const item = listPattern.exec(lines[index]);
        if (!item || Boolean(item[2]) !== ordered) break;
        const task = /^\[([ xX])\]\s+(.*)$/u.exec(item[3]);
        items.push(<li key={index} className={task ? 'markdown-task' : undefined}>{task
          ? <><input type="checkbox" checked={task[1] !== ' '} readOnly tabIndex={-1} aria-label={task[1] === ' ' ? '未完成' : '已完成'} />{inline(task[2])}</>
          : inline(item[3])}</li>);
        index += 1;
      }
      output.push(ordered ? <ol key={key} start={Number(list[2])}>{items}</ol> : <ul key={key}>{items}</ul>); continue;
    }
    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !startsBlock(lines[index]) && !(index + 1 < lines.length && tableDivider(lines[index + 1]))) paragraph.push(lines[index++]);
    output.push(<p key={key}>{inline(paragraph.join('\n'))}</p>);
  }
  return output;
}

export function MarkdownPreview({ body, label, onWindowBoundary }: {
  body: string;
  label: string;
  onWindowBoundary?: (direction: 'previous' | 'next') => boolean;
}) {
  const content = useMemo(() => blocks(body), [body]);
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingBoundary = useRef<'previous' | 'next' | undefined>(undefined);
  useEffect(() => {
    const root = rootRef.current;
    if (root && pendingBoundary.current) {
      root.scrollTop = pendingBoundary.current === 'next' ? 8 : Math.max(0, root.scrollHeight - root.clientHeight - 8);
      pendingBoundary.current = undefined;
    }
  }, [body]);
  return <div ref={rootRef} className="editor-markdown-preview" role="region" aria-label={`${label} Markdown 预览`} tabIndex={0}
    onScroll={(event) => {
      if (!onWindowBoundary || pendingBoundary.current) return;
      const root = event.currentTarget;
      if (root.scrollHeight <= root.clientHeight + 2) return;
      const direction = root.scrollTop <= 2 ? 'previous' : root.scrollHeight - root.clientHeight - root.scrollTop <= 2 ? 'next' : undefined;
      if (direction) {
        pendingBoundary.current = direction;
        if (!onWindowBoundary(direction)) pendingBoundary.current = undefined;
      }
    }}>
    {body ? content : <p className="markdown-empty">写下第一行 Markdown，预览会显示在这里。</p>}
  </div>;
}

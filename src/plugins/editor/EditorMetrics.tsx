'use client';

import type { WritingMetricsSnapshot } from '../../protocols/editor.ts';
import { ProcessingLabel } from '../../ui/ProcessingIndicator.tsx';

export function EditorMetrics({
  totalCharacters,
  totalCharactersPending,
  selectionCharacters,
  metric,
  now,
}: {
  totalCharacters: number;
  totalCharactersPending?: boolean;
  selectionCharacters: number;
  metric?: WritingMetricsSnapshot;
  now: number;
}) {
  const activeMs = metric ? metric.activeMs + Math.min(
    Math.max(0, now - metric.lastActivityAt),
    metric.idleTimeoutMs,
  ) : 0;
  return (
    <footer className="editor-metrics">
      <span title="按 Markdown 可读文字统计：排除格式符号、链接地址、代码围栏及空白；包含标点和组合 Emoji，代码内容仍计入。">
        {totalCharactersPending
          ? <ProcessingLabel size={9}>字数统计中…</ProcessingLabel>
          : <>字数 {formatInteger(totalCharacters)}</>}
      </span>
      <span title="选区使用相同的 Markdown 可读文字口径，选中的格式符号不计字数。">
        选中 {formatInteger(selectionCharacters)}
      </span>
      <span>码字 {formatDuration(activeMs)}</span>
      <span>速度 {formatSpeed(metric?.typedGraphemes ?? 0, activeMs)}</span>
    </footer>
  );
}

function formatDuration(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatSpeed(characters: number, activeMs: number): string {
  if (activeMs < 1000 || characters === 0) return '—';
  return `${Math.round(characters / (activeMs / 60_000))} 字符/分`;
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value);
}

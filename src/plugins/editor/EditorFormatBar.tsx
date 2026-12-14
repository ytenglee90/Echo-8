'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { EditorMarkdownAction } from '../../protocols/editor.ts';
import {
  DEFAULT_TEXT_ASSIST_SETTINGS,
  type TextAssistResourceStatus,
  type TextAssistSettings,
} from '../../protocols/text-assist.ts';
import { scrollHorizontalOverflow } from '../../ui/horizontal-overflow.ts';
import { IconButton } from '../../ui/Icon.tsx';
import { useNonPassiveWheel } from '../../ui/use-non-passive-wheel.ts';

export interface TextAssistRuntime {
  available: boolean;
  settings: TextAssistSettings;
  resources?: TextAssistResourceStatus;
}

export function FormatBar({
  client,
  nodeId,
  preview,
  textAssist,
  onEnterImmersive,
}: {
  client: ViewClient;
  nodeId: string;
  preview: boolean;
  textAssist: TextAssistRuntime;
  onEnterImmersive: () => void;
}) {
  const stripRef = useRef<HTMLFieldSetElement>(null);
  useNonPassiveWheel(stripRef, (event) => {
    const strip = stripRef.current;
    if (strip && scrollHorizontalOverflow(strip, event)) event.preventDefault();
  });
  const apply = (action: EditorMarkdownAction) => void client.dispatch('editor.markdown@1', { id: nodeId, action }).catch(() => undefined);
  return (
    <fieldset
      ref={stripRef}
      className="format-strip markdown-toolbar"
      aria-label="Markdown 快捷工具栏"
    >
      <legend>选中文字应用 Markdown 语法；未选中时插入示例文字</legend>
      <span className="markdown-mode-label" title="Markdown 写作">M↓</span>
      <select aria-label="Markdown 标题" title="设置当前行的标题级别" value="" disabled={preview}
        onChange={(event) => apply(event.target.value as EditorMarkdownAction)}>
        <option value="" disabled>标题</option>
        {[1, 2, 3, 4, 5, 6].map(level => <option key={level} value={`heading-${level}`}>H{level}</option>)}
      </select>
      <span className="markdown-tools" role="group" aria-label="Markdown 格式">
        {MARKDOWN_TOOLS.map(([action, label, glyph]) => (
          <button type="button" className={`markdown-tool markdown-tool-${action}`} key={action}
            aria-label={label} title={label} disabled={preview}
            onPointerDown={(event) => event.preventDefault()} onClick={() => apply(action)}>{glyph}</button>
        ))}
      </span>
      {textAssist.available && (
        <span className="format-assist-actions" aria-label="文本辅助开关">
          <IconButton
            icon="spellcheck"
            label={correctionStatusLabel(textAssist)}
            className={`icon-button text-assist-toggle ${textAssist.settings.correctionEnabled ? 'active' : ''} ${resourceStatusClass(textAssist.resources)}`}
            busy={resourceStatusClass(textAssist.resources) === 'rules-loading'}
            aria-pressed={textAssist.settings.correctionEnabled}
            onClick={() => void client.dispatch('textAssist.toggleCorrection').catch(() => undefined)}
          />
          <IconButton
            icon="autocomplete"
            label={textAssist.settings.completionEnabled ? '文字补全已开启，点击关闭' : '文字补全已关闭，点击开启'}
            className={`icon-button text-assist-toggle ${textAssist.settings.completionEnabled ? 'active' : ''}`}
            aria-pressed={textAssist.settings.completionEnabled}
            onClick={() => void client.dispatch('textAssist.toggleCompletion').catch(() => undefined)}
          />
        </span>
      )}
      <span className="format-immersive-action">
        <IconButton
          icon="maximize"
          label="进入沉浸式写作"
          className="icon-button immersive-button"
          onClick={onEnterImmersive}
        />
      </span>
    </fieldset>
  );
}

export function useTextAssistRuntime(client: ViewClient): TextAssistRuntime {
  const capabilityVersion = useSyncExternalStore(
    client.subscribeCapabilities,
    client.getCapabilityVersion,
    () => 0,
  );
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [runtime, setRuntime] = useState<TextAssistRuntime>({
    available: false,
    settings: { ...DEFAULT_TEXT_ASSIST_SETTINGS },
  });
  useEffect(
    () => client.subscribeSignal('text.assist.settings.changed', () => {
      setSettingsRevision((value) => value + 1);
    }),
    [client],
  );
  useEffect(
    () => client.subscribeSignal('text.assist.resources.status', () => {
      setSettingsRevision((value) => value + 1);
    }),
    [client],
  );
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      client.request<TextAssistSettings>('text.assist.settings@1', undefined, controller.signal),
      client.request<TextAssistResourceStatus>('text.assist.resources@3', undefined, controller.signal),
    ]).then(
      ([settings, resources]) => {
        if (!controller.signal.aborted) setRuntime({ available: true, settings, resources });
      },
      () => {
        if (!controller.signal.aborted) setRuntime({
          available: false,
          settings: { ...DEFAULT_TEXT_ASSIST_SETTINGS },
        });
      },
    );
    return () => controller.abort();
  }, [capabilityVersion, client, settingsRevision]);
  return runtime;
}

function correctionStatusLabel(runtime: TextAssistRuntime): string {
  const action = runtime.settings.correctionEnabled ? '点击关闭纠错' : '点击开启纠错';
  const status = runtime.resources;
  if (!status) return `文本纠错状态未知；${action}`;
  if (status.association.state === 'unassociated') {
    return status.ready
      ? `基础纠错规则已加载，完整 TXT 尚未导入；${action}`
      : `完整纠错规则尚未导入；${action}`;
  }
  if (status.usingLastValid) return `规则更新有问题，正在使用上一次有效版本；${action}`;
  if (!status.ready) return `纠错规则正在加载；${action}`;
  return `纠错规则已加载，共 ${status.correctionCount.toLocaleString()} 条固定纠错；${action}`;
}

function resourceStatusClass(status: TextAssistResourceStatus | undefined): string {
  if (!status || status.association.state === 'unassociated' || status.usingLastValid) return 'rules-warning';
  return status.ready ? 'rules-ready' : 'rules-loading';
}

const MARKDOWN_TOOLS: ReadonlyArray<readonly [EditorMarkdownAction, string, string]> = [
  ['bold', 'Markdown 加粗', 'B'], ['italic', 'Markdown 斜体', 'I'], ['strike', 'Markdown 删除线', 'S'],
  ['quote', 'Markdown 引用', '❞'], ['unordered-list', 'Markdown 无序列表', '≡'],
  ['ordered-list', 'Markdown 有序列表', '1.'], ['task-list', 'Markdown 待办列表', '☑'],
  ['link', 'Markdown 链接', '↗'], ['code', 'Markdown 行内代码', '</>'],
  ['code-block', 'Markdown 代码块', '{ }'], ['divider', 'Markdown 分隔线', '—'],
];

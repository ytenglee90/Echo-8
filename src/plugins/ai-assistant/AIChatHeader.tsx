'use client';
import {LOCAL_COMMAND_PROVIDER,LOCAL_COMMAND_LABEL} from './local-provider.ts';


import type {
  AIMemoryCatalogSnapshot,
  AIProviderCatalog,
  AIProviderOption,
} from '../../protocols/ai.ts';
import type { ViewClient } from '../../core/contracts.ts';
import { IconButton } from '../../ui/Icon.tsx';


export function AIChatHeader({
  providerSelectionAvailable,
  providerCatalog,
  selectedProviderId,
  selectedProvider,
  webSearchEnabled,
  onSelectProvider,
  onToggleWebSearch,
}: {
  client: ViewClient;
  assistantId: string;
  providerSelectionAvailable: boolean;
  providerCatalog: AIProviderCatalog;
  selectedProviderId: string;
  selectedProvider?: AIProviderOption;
  webSearchEnabled: boolean;
  memoryCatalog: AIMemoryCatalogSnapshot;
  selectedMemorySourceIds: ReadonlySet<string>;
  contextMode: 'automatic' | 'explicit-only';
  hasSkills: boolean;
  onSelectProvider: (resourceId: string) => void;
  onToggleWebSearch: () => void;
}) {
  const local=selectedProviderId===LOCAL_COMMAND_PROVIDER||!selectedProvider;
  const modelLabel = local?LOCAL_COMMAND_LABEL:selectedProvider
    ? selectedProvider.model || '未填写模型'
    : providerCatalog.options.length ? '请选择模型' : '模型未配置';

  return (
    <div className="ai-chat-topbar">
      <div className="ai-model-controls">
        <label className="ai-model-selector">
          <span className="sr-only">大模型</span>
          <span className="ai-model-selector-size" aria-hidden="true">{modelLabel}</span>
          <select
            value={local?LOCAL_COMMAND_PROVIDER:selectedProviderId}
            aria-label="当前模型平台"
            title={`切换模型：${modelLabel}`}
            disabled={!providerSelectionAvailable}
            onChange={(event) => onSelectProvider(event.target.value)}
          >
            <option value={LOCAL_COMMAND_PROVIDER}>{LOCAL_COMMAND_LABEL}</option>
            {providerCatalog.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.model || '未填写模型'}
              </option>
            ))}
          </select>
        </label>
        <IconButton
          icon="globe"
          label={webSearchEnabled
            ? `关闭联网（当前：${selectedProvider?.webSearchLabel ?? '模型平台原生搜索'}）`
            : selectedProvider?.webSearchSupported
              ? `开启联网（${selectedProvider.webSearchLabel ?? '模型平台原生搜索'}）`
              : '当前模型连接不支持已验证的原生联网搜索'}
          aria-pressed={webSearchEnabled}
          className={`icon-button ai-web-search-toggle${webSearchEnabled ? ' is-active' : ''}`}
          disabled={!selectedProvider || (!selectedProvider.webSearchSupported && !webSearchEnabled)}
          onClick={onToggleWebSearch}
        />
      </div>
    </div>
  );
}

export type LocalSemanticIndexStatus = 'disabled' | 'idle' | 'dirty' | 'downloading' | 'indexing' | 'ready' | 'error';
export type LocalSemanticModelId = 'small' | 'base' | 'large' | 'small-en';
export const LOCAL_SEMANTIC_MODELS = {
  small: { label: 'BGE Small 中文 v1.5（默认）', asset: 'bge-small-zh-v1.5', model: 'Xenova/bge-small-zh-v1.5', revision: '75c43b0', cacheKey: 'bge-small-zh-v1.5-index@1', dimensions: 512, downloadMB: 38, maxModelMiB: 32 },
  base: { label: 'BGE Base 中文 v1.5', asset: 'bge-base-zh-v1.5', model: 'Xenova/bge-base-zh-v1.5', revision: '71e50dc', cacheKey: 'bge-base-zh-v1.5-index@1', dimensions: 768, downloadMB: 117, maxModelMiB: 110 },
  large: { label: 'BGE Large 中文 v1.5', asset: 'bge-large-zh-v1.5', model: 'Xenova/bge-large-zh-v1.5', revision: 'a48549b', cacheKey: 'bge-large-zh-v1.5-index@1', dimensions: 1024, downloadMB: 342, maxModelMiB: 320 },
  'small-en': { label: 'BGE Small 英文 v1.5', asset: 'bge-small-en-v1.5', model: 'Xenova/bge-small-en-v1.5', revision: 'ea104da', cacheKey: 'bge-small-en-v1.5-index@1', dimensions: 384, downloadMB: 49, maxModelMiB: 34 },
} as const;
export const isLocalSemanticModelId = (value: unknown): value is LocalSemanticModelId =>
  typeof value === 'string' && Object.hasOwn(LOCAL_SEMANTIC_MODELS, value);

export interface LocalSemanticProviderConfiguration {
  /** User-controlled and workspace-local; it is never written into the canvas document. */
  enabled: boolean;
  modelId?: LocalSemanticModelId;
}

export interface LocalSemanticProviderPanelState {
  enabled: boolean;
  modelLoaded: boolean;
  modelId?: LocalSemanticModelId;
  cache: {
    status: LocalSemanticIndexStatus;
    indexedSources: number;
    indexedChunks: number;
    totalSources: number;
    partialSources: number;
    lastBuiltAt?: number;
    error?: string;
    download?: {
      current: number;
      total: number;
      label: string;
    };
  };
}

export const LOCAL_SEMANTIC_PROVIDER_COMMANDS = {
  setEnabled: 'localSemanticProvider.setEnabled',
  setModel: 'localSemanticProvider.model.set@1',
  rebuild: 'localSemanticProvider.index.rebuild',
  cancelIndex: 'localSemanticProvider.index.cancel',
  clearRuntimeCache: 'localSemanticProvider.index.clearRuntimeCache',
} as const;

export const LOCAL_SEMANTIC_PROVIDER_STATE_QUERY = 'localSemanticProvider.state';
export const LOCAL_SEMANTIC_PROVIDER_CHANGED_SIGNAL = 'local.semantic.provider.changed';

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'localSemanticProvider.index.cancel': CommandContract<undefined, { cancelled: boolean }>;
    'localSemanticProvider.model.set@1': CommandContract<{ modelId: LocalSemanticModelId }, { modelId: LocalSemanticModelId }>;
  }
}

import {
  isRecord,
  type PluginContext,
  type PluginDefinition,
  type TaskHandle,
} from '../../core/contracts.ts';
import type { LocalModelAsset } from '../../protocols/network.ts';
import type { PersonalTextAssetRecord } from '../../protocols/personal-assets.ts';
import { isAbortError } from '../../services/abort.ts';
import type { LocalLanguageRequest, LocalLanguageResult } from '../../protocols/local-language.ts';
import { assertNotAborted, yieldToMainThread } from '../../services/async-control.ts';
import {
  type AIContextSearchContribution,
  type AIContextSearchRequest,
  type AIContextSource,
  validateAIContextSearchRequest,
} from '../../protocols/ai.ts';
import {
  LOCAL_SEMANTIC_PROVIDER_CHANGED_SIGNAL,
  LOCAL_SEMANTIC_PROVIDER_COMMANDS,
  LOCAL_SEMANTIC_PROVIDER_STATE_QUERY,
  LOCAL_SEMANTIC_MODELS,
  isLocalSemanticModelId,
  type LocalSemanticModelId,
  type LocalSemanticProviderConfiguration,
  type LocalSemanticProviderPanelState,
} from '../../protocols/local-semantic.ts';
import { SEMANTIC_BLOCK_LENGTH } from '../../services/semantic-blocks.ts';
import {
  readSemanticCatalog,
  sampleSemanticSource,
  semanticPreview,
} from '../../services/semantic-source-sampling.ts';
import {
  searchSemanticVectorCache,
  semanticVectorCacheStats,
  type SemanticVectorChunk,
} from '../../services/semantic-vector-search.ts';
import { localSemanticProviderManifest, LOCAL_SEMANTIC_PROVIDER_NAMESPACE } from './manifest.ts';
import {
  LOCAL_SEMANTIC_DECODE_CACHE_JOB,
  LOCAL_SEMANTIC_DISPOSE_MODEL_JOB,
  LOCAL_SEMANTIC_EMBED_JOB,
  LOCAL_SEMANTIC_ENCODE_CACHE_JOB,
  LOCAL_SEMANTIC_LOAD_MODEL_JOB,
  type LocalSemanticCacheSource,
  type LocalSemanticDecodeCacheResult,
  type LocalSemanticEmbedResult,
  type LocalSemanticEncodeCacheResult,
} from './worker-protocol.ts';

export { LOCAL_SEMANTIC_PROVIDER_NAMESPACE } from './manifest.ts';

const MAX_SOURCES = 10_000;
const EMBED_BATCH_SIZE = 8;
const PERSISTED_CACHE_PAYLOAD_BUDGET = 14 * 1024 * 1024;
const LOCAL_MODEL_DOWNLOAD_STEPS: ReadonlyArray<{ asset: LocalModelAsset; label: string }> = [
  { asset: 'onnxruntime-web.wasm-runtime', label: 'ONNX 运行时入口' },
  { asset: 'onnxruntime-web.wasm-backend', label: 'ONNX Web 后端' },
  { asset: 'onnxruntime-web.wasm-binary', label: 'ONNX WASM 引擎' },
];

interface CachedChunk extends SemanticVectorChunk {
  fingerprint: string;
}

interface PersistentCacheSnapshot {
  available: boolean;
  sources: Map<string, LocalSemanticCacheSource>;
}

export function createLocalSemanticProviderPlugin(panel?: unknown): PluginDefinition {
  let cacheBySource = new Map<string, CachedChunk[]>();
  let indexTask: TaskHandle<void> | undefined;
  let modelLoaded = false;
  let cacheState: LocalSemanticProviderPanelState['cache'] = emptyCache('idle');
  const cancelIndex = () => {
    indexTask?.cancel();
    indexTask = undefined;
  };
  const clearCache = (status: LocalSemanticProviderPanelState['cache']['status']) => {
    cancelIndex();
    cacheBySource.clear();
    cacheState = emptyCache(status);
  };

  return {
    manifest: localSemanticProviderManifest,

    start(context) {
      modelLoaded = false;
      clearCache(readConfiguration(context).enabled ? 'idle' : 'disabled');
      const notify = (reason: string, detail: Record<string, unknown> = {}) => {
        context.signals.emit(LOCAL_SEMANTIC_PROVIDER_CHANGED_SIGNAL, { reason, ...detail });
      };
      const enabled = () => readConfiguration(context).enabled;
      const activeModel = () => readConfiguration(context).modelId ?? 'small';
      let modelLoading: { result: Promise<void>; controller: AbortController } | undefined;
      const readState = (): LocalSemanticProviderPanelState => ({
        enabled: enabled(),
        modelId: activeModel(),
        modelLoaded,
        cache: { ...cacheState },
      });
      const disposeModel = async () => {
        modelLoading?.controller.abort();
        if (!modelLoaded) return;
        modelLoaded = false;
        if (!context.workers.available()) return;
        try {
          await context.workers.run(LOCAL_SEMANTIC_DISPOSE_MODEL_JOB);
        } catch (error) {
          context.diagnostics.warn('释放本地语义模型失败', error);
        }
      };
      const loadModel = async (modelId: LocalSemanticModelId, signal: AbortSignal, report: (progress: number) => void) => {
        if (modelLoaded) return;
        if (!context.workers.available()) throw new Error('当前环境无法启动本地语义 Worker');
        const modelAsset = LOCAL_SEMANTIC_MODELS[modelId].asset;
        const steps: typeof LOCAL_MODEL_DOWNLOAD_STEPS = [
          { asset: `${modelAsset}.model`, label: modelId === 'small-en' ? '英文语义模型' : '中文语义模型' },
          { asset: `${modelAsset}.tokenizer`, label: modelId === 'small-en' ? '英文分词器' : '中文分词器' },
          { asset: `${modelAsset}.tokenizer-config`, label: '分词配置' },
          ...LOCAL_MODEL_DOWNLOAD_STEPS,
        ];
        const download = async (asset: LocalModelAsset) => {
          const current = steps.findIndex((step) => step.asset === asset) + 1;
          const step = steps[current - 1];
          cacheState = {
            ...cacheState,
            status: 'downloading',
            error: undefined,
            download: { current, total: steps.length, label: step.label },
          };
          notify('model-download-progress', { asset, current, total: steps.length });
          const result = await context.network.downloadLocalModelAsset(asset, signal);
          report(0.12 * current / steps.length);
          return result;
        };
        cacheState = {
          ...cacheState,
          status: 'downloading',
          error: undefined,
          download: { current: 1, total: steps.length, label: steps[0].label },
        };
        notify('model-downloading');
        const model = await download(`${modelAsset}.model`);
        const tokenizer = await download(`${modelAsset}.tokenizer`);
        const tokenizerConfig = await download(`${modelAsset}.tokenizer-config`);
        const runtimeModule = await download('onnxruntime-web.wasm-runtime');
        const runtimeBackend = await download('onnxruntime-web.wasm-backend');
        const runtimeWasm = await download('onnxruntime-web.wasm-binary');
        const decoder = new TextDecoder();
        await context.workers.run(
          LOCAL_SEMANTIC_LOAD_MODEL_JOB,
          {
            modelId,
            model: model.data,
            tokenizer: decoder.decode(tokenizer.data),
            tokenizerConfig: decoder.decode(tokenizerConfig.data),
            runtimeModule: decoder.decode(runtimeModule.data),
            runtimeBackend: decoder.decode(runtimeBackend.data),
            runtimeWasm: runtimeWasm.data,
          },
          signal,
          [model.data, tokenizer.data, tokenizerConfig.data, runtimeModule.data, runtimeBackend.data, runtimeWasm.data],
        );
        assertNotAborted(signal);
        modelLoaded = true;
        cacheState = { ...cacheState, status: 'indexing', download: undefined };
        notify('model-ready');
      };
      const ensureModel = async (modelId: LocalSemanticModelId, signal: AbortSignal, report: (progress: number) => void) => {
        if (modelLoaded) return;
        if (modelLoading?.controller.signal.aborted) {
          const stale = modelLoading;
          await stale.result.catch(() => undefined);
          if (modelLoading === stale) modelLoading = undefined;
        }
        assertNotAborted(signal);
        if (!enabled() || activeModel() !== modelId) throw new Error('本地语言模型配置已变化，请重新发送');
        if (!modelLoading) {
          const controller = new AbortController();
          const entry = { result: loadModel(modelId, AbortSignal.any([signal, controller.signal]), report), controller };
          modelLoading = entry;
          void entry.result.then(() => { if (modelLoading === entry) modelLoading = undefined; },
            () => { if (modelLoading === entry) modelLoading = undefined; });
        }
        await modelLoading.result;
        assertNotAborted(signal);
        if (!enabled() || activeModel() !== modelId) throw new Error('本地语言模型配置已变化，请重新发送');
      };
      const scheduleIndex = (force = false): TaskHandle<void> => {
        if (indexTask) return indexTask;
        if (!enabled()) throw new Error('本地语义检索已关闭');
        const modelId = activeModel();
        cacheState = { ...cacheState, status: 'indexing', error: undefined };
        notify('indexing');
        const task = context.tasks.schedule<void>({
          category: 'ai.local-semantic.index',
          label: '正在建立本地语义检索索引',
          priority: 19,
          noticeAfterMs: 650,
          timeoutMs: 20 * 60_000,
          estimatedCost: 6,
          run: async (signal, report, control) => {
            try {
              await buildIndex(context, {
                force,
                modelId,
                signal,
                report,
                waitIfPaused: control.waitIfPaused,
                ensureModel: (signal, report) => ensureModel(modelId, signal, report),
                readCache: () => cacheBySource,
                writeCache: (next) => { assertNotAborted(signal); cacheBySource = next; },
                updateState: (next) => {
                  assertNotAborted(signal);
                  cacheState = { ...cacheState, ...next };
                  notify('index-progress');
                },
              });
              assertNotAborted(signal);
              const stats = semanticVectorCacheStats(cacheBySource.values());
              cacheState = {
                ...cacheState,
                status: 'ready',
                indexedSources: cacheBySource.size,
                indexedChunks: stats.chunks,
                partialSources: stats.partialSources,
                lastBuiltAt: Date.now(),
                error: undefined,
              };
              notify('index-ready');
            } catch (error) {
              if (signal.aborted || isAbortError(error)) throw error;
              cacheState = {
                ...cacheState,
                status: 'error',
                error: error instanceof Error ? error.message : String(error),
                download: undefined,
              };
              notify('index-error');
              throw error;
            }
          },
        });
        indexTask = task;
        const release = () => { if (indexTask === task) indexTask = undefined; };
        void task.result.then(release, release);
        return task;
      };
      const markDirty = () => {
        if (!enabled() || (!indexTask && cacheBySource.size === 0 && cacheState.status !== 'ready')) return;
        cancelIndex();
        cacheState = {
          ...cacheState,
          status: modelLoaded || cacheBySource.size > 0 ? 'dirty' : 'idle',
          error: undefined,
          download: undefined,
        };
        notify('dirty');
      };

      context.commands.register<{ enabled: boolean }>({
        type: LOCAL_SEMANTIC_PROVIDER_COMMANDS.setEnabled,
        validate: (value): value is { enabled: boolean } => isRecord(value) && typeof value.enabled === 'boolean',
        handle: async ({ enabled: nextEnabled }) => {
          if (!nextEnabled) {
            clearCache('disabled');
            await disposeModel();
          } else if (cacheState.status === 'disabled') {
            cacheState = emptyCache('idle');
          }
          notify(nextEnabled ? 'enabled' : 'disabled');
          return {
            transaction: {
              label: nextEnabled ? '启用本地语义检索' : '关闭本地语义检索',
              history: false,
              patches: [{
                op: 'set', domain: 'workspace', namespace: LOCAL_SEMANTIC_PROVIDER_NAMESPACE,
                key: 'configuration', value: { ...readConfiguration(context), enabled: nextEnabled } satisfies LocalSemanticProviderConfiguration,
              }],
              events: [{ type: 'local.semantic.provider.configuration.changed', payload: { enabled: nextEnabled } }],
            },
          };
        },
      });
      context.commands.register<{ modelId: LocalSemanticModelId }>({
        type: LOCAL_SEMANTIC_PROVIDER_COMMANDS.setModel,
        validate: (value): value is { modelId: LocalSemanticModelId } => isRecord(value) && isLocalSemanticModelId(value.modelId),
        handle: async ({ modelId }) => {
          if (modelId === activeModel()) return { result: { modelId } };
          if (indexTask || modelLoading) throw new Error('请等待本地模型或索引准备完成，或先取消当前任务。');
          await disposeModel();
          clearCache(enabled() ? 'idle' : 'disabled');
          return { result: { modelId }, transaction: {
            label: '切换本地语义模型',
            history: false,
            patches: [{ op: 'set', domain: 'workspace', namespace: LOCAL_SEMANTIC_PROVIDER_NAMESPACE,
              key: 'configuration', value: { ...readConfiguration(context), modelId } satisfies LocalSemanticProviderConfiguration }],
            events: [{ type: 'local.semantic.provider.configuration.changed', payload: { modelId } }],
          } };
        },
      });
      context.events.subscribe('local.semantic.provider.configuration.changed', () => notify('configuration'));
      context.commands.register<{ force?: boolean }>({
        type: LOCAL_SEMANTIC_PROVIDER_COMMANDS.rebuild,
        validate: (value): value is { force?: boolean } => value === undefined ||
          (isRecord(value) && (value.force === undefined || typeof value.force === 'boolean')),
        handle: (payload = {}) => ({ result: { taskId: scheduleIndex(payload.force ?? true).id } }),
      });
      context.commands.register({
        type: LOCAL_SEMANTIC_PROVIDER_COMMANDS.cancelIndex,
        handle: () => {
          if (!indexTask) return { result: { cancelled: false } };
          cancelIndex();
          cacheState = {
            ...cacheState,
            status: cacheBySource.size > 0 ? 'dirty' : 'idle',
            error: undefined,
            download: undefined,
          };
          notify('index-cancelled');
          return { result: { cancelled: true } };
        },
      });
      context.commands.register({
        type: LOCAL_SEMANTIC_PROVIDER_COMMANDS.clearRuntimeCache,
        handle: async () => {
          clearCache(enabled() ? 'idle' : 'disabled');
          await disposeModel();
          notify('cache-cleared');
          return { result: { cleared: true } };
        },
      });
      context.queries.register({ type: LOCAL_SEMANTIC_PROVIDER_STATE_QUERY, handle: readState });
      context.capabilities.provide<LocalLanguageRequest, LocalLanguageResult>({ key: 'language.embed@1',
        invoke: async (input, signal) => {
          if (!isRecord(input) || Object.keys(input).some(key => key !== 'texts') || !Array.isArray(input.texts) ||
            !input.texts.length || input.texts.length > 16 || input.texts.some(text => typeof text !== 'string' || !text.trim() || text.length > 2000)) {
            throw new Error('本地语言输入需要 1 到 16 段、不超过 2000 字符的文字');
          }
          if (!enabled()) return { ready: false, reason: 'disabled' };
          const modelId = activeModel();
          // The classifier heads were trained only for these two embedding spaces.
          if (modelId !== 'small' && modelId !== 'base') return { ready: false, reason: 'unavailable' };
          try {
            // No canvas catalog, index build, cloud embedding or child scheduler task.
            await ensureModel(modelId, signal ?? new AbortController().signal, () => undefined);
            if (!indexTask && cacheState.status === 'indexing') cacheState = { ...cacheState, status: 'idle' };
            const vectors = await embedTexts(context, input.texts, signal);
            assertNotAborted(signal);
            if (!enabled() || activeModel() !== modelId) return { ready: false, reason: 'unavailable' };
            return { ready: true, modelId, vectors };
          } catch (error) {
            if (isAbortError(error)) throw error;
            context.diagnostics.warn('本地指令理解暂不可用', error);
            if (!indexTask) cacheState = { ...cacheState, status: 'error', download: undefined, error: '本地语言模型准备失败，请重试或检查模型资源连接。' };
            return { ready: false, reason: 'unavailable' };
          }
        },
      });
      for (const key of ['context.semanticSearch@1', 'context.localSemanticSearch@1', 'context.localSemanticSearch@2'] as const) context.capabilities.provide<AIContextSearchRequest, AIContextSearchContribution>({
        key,
        priority: 24,
        invoke: async (input, signal) => {
          validateAIContextSearchRequest(input);
          if (key === 'context.localSemanticSearch@2' && (!enabled() || !modelLoaded || cacheState.status !== 'ready')) return { ...emptyContribution(), ready: false };
          if (!enabled()) return emptyContribution();
          const modelId = activeModel();
          try {
            if (key !== 'context.localSemanticSearch@2') await scheduleIndex(false).result;
            assertNotAborted(signal);
            if (!enabled() || activeModel() !== modelId || !modelLoaded) return key === 'context.localSemanticSearch@2' ? { ...emptyContribution(modelId), ready: false } : emptyContribution(modelId);
            const query = input.query?.trim() || input.terms.join(' ');
            const [vector] = await embedTexts(context, [query], signal);
            const result = vector && enabled() && activeModel() === modelId
              ? searchSemanticVectorCache(
                  cacheBySource.values(),
                  vector,
                  input,
                  `local-${LOCAL_SEMANTIC_MODELS[modelId].asset}`,
                )
              : emptyContribution(modelId);
            return key === 'context.localSemanticSearch@2' ? { ...result, ready: cacheState.status === 'ready' } : result;
          } catch (error) {
            if (isAbortError(error)) throw error;
            context.diagnostics.warn('本地语义检索不可用，已保留 BM25 结果', error);
            return key === 'context.localSemanticSearch@2' ? { ...emptyContribution(modelId), ready: false } : emptyContribution(modelId);
          }
        },
      });
      for (const event of ['content.changed', 'nodes.deleted', 'node.created', 'node.renamed'] as const) {
        context.events.subscribe(event, markDirty);
      }
      context.events.subscribe('document.replaced', () => {
        // Source IDs and revisions are only unique within a book. A new book
        // can reuse the model and fingerprint cache, never the live source map.
        if (!enabled()) return;
        clearCache(modelLoaded ? 'dirty' : 'idle');
        notify('document-replaced');
      });
      if (panel) {
        context.ui.contribute({
          id: 'local-semantic-provider.settings',
          slot: 'ai.retrieval',
          kind: 'view',
          label: '本地语义检索',
          component: panel,
          // This is the recommended retrieval path. Keep it immediately
          // before the optional cloud retrieval alternative.
          priority: 85,
        });
      }
    },

    async stop(context) {
      clearCache('idle');
      if (modelLoaded && context.workers.available()) {
        try {
          await context.workers.run(LOCAL_SEMANTIC_DISPOSE_MODEL_JOB);
        } catch {
          // Worker disposal is best-effort while plugin resources are shutting down.
        }
      }
      modelLoaded = false;
    },
  };
}

async function buildIndex(
  context: PluginContext,
  options: {
    force: boolean;
    modelId: LocalSemanticModelId;
    signal: AbortSignal;
    report(progress: number): void;
    waitIfPaused(): Promise<void>;
    ensureModel(signal: AbortSignal, report: (progress: number) => void): Promise<void>;
    readCache(): Map<string, CachedChunk[]>;
    writeCache(next: Map<string, CachedChunk[]>): void;
    updateState(next: Partial<LocalSemanticProviderPanelState['cache']>): void;
  },
): Promise<void> {
  const catalog = await readSemanticCatalog(context, options.signal);
  if (catalog.length > MAX_SOURCES) throw new Error(`当前画布有 ${catalog.length} 个可检索来源，超过单次本地语义索引上限 ${MAX_SOURCES}`);
  const persistent = await readPersistentCache(context, options.modelId, options.signal, options.force);
  const liveIds = new Set(catalog.map((source) => source.sourceId));
  const currentCache = options.readCache();
  const staged = new Map([...currentCache].filter(([sourceId]) => liveIds.has(sourceId)));
  const stale = options.force ? catalog : catalog.filter((source) => {
    const chunks = staged.get(source.sourceId);
    return !chunks?.length || chunks[0].source.revision !== source.revision;
  });
  options.updateState({ totalSources: catalog.length });
  if (stale.length === 0) {
    if (staged.size !== currentCache.size) await persistCache(context, options.modelId, staged, persistent.available, options.signal);
    options.writeCache(staged);
    options.report(1);
    return;
  }
  await options.ensureModel(options.signal, options.report);
  const sampled = [] as Awaited<ReturnType<typeof sampleSemanticSource>>[];
  for (let index = 0; index < stale.length; index += 1) {
    assertNotAborted(options.signal);
    await options.waitIfPaused();
    sampled.push(await sampleSemanticSource(context, stale[index], options.signal));
    if (index % 12 === 11) await yieldToMainThread();
    options.report(0.12 + 0.2 * (index + 1) / stale.length);
  }
  const nextChunks = new Map<string, CachedChunk[]>();
  const pending = new Map<string, Array<{ source: AIContextSource; start: number; text: string; fingerprint: string; coverage: 'full' | 'sampled' }>>();
  for (const sample of sampled) {
    const previous = new Map((staged.get(sample.source.sourceId) ?? []).map((chunk) => [chunk.fingerprint, chunk]));
    const retained = new Map(
      (persistent.sources.get(sample.source.sourceId)?.chunks ?? []).map((chunk) => [chunk.fingerprint, chunk]),
    );
    const chunks: CachedChunk[] = [];
    for (const block of sample.samples) {
      const existing = previous.get(block.fingerprint);
      if (existing) {
        chunks.push({
          ...existing,
          source: { ...sample.source },
          start: block.start,
          length: block.text.length,
          preview: semanticPreview(block.text),
          coverage: sample.coverage,
        });
        continue;
      }
      const retainedChunk = retained.get(block.fingerprint);
      if (retainedChunk) {
        chunks.push({
          source: { ...sample.source },
          start: block.start,
          length: block.text.length,
          fingerprint: block.fingerprint,
          preview: semanticPreview(block.text),
          vector: retainedChunk.vector,
          coverage: sample.coverage,
        });
        continue;
      }
      const group = pending.get(block.fingerprint) ?? [];
      group.push({ source: sample.source, ...block, coverage: sample.coverage });
      pending.set(block.fingerprint, group);
    }
    nextChunks.set(sample.source.sourceId, chunks);
  }
  const representatives = [...pending.values()].map((group) => group[0]);
  for (let offset = 0; offset < representatives.length; offset += EMBED_BATCH_SIZE) {
    assertNotAborted(options.signal);
    await options.waitIfPaused();
    const batch = representatives.slice(offset, offset + EMBED_BATCH_SIZE);
    const vectors = await embedTexts(context, batch.map((entry) => `${entry.source.title}\n${entry.text}`.slice(0, SEMANTIC_BLOCK_LENGTH + 240)), options.signal);
    if (vectors.length !== batch.length) throw new Error('本地语义模型返回的向量数量不一致');
    batch.forEach((representative, index) => {
      for (const entry of pending.get(representative.fingerprint) ?? [representative]) {
        const chunks = nextChunks.get(entry.source.sourceId) ?? [];
        chunks.push({
          source: { ...entry.source }, start: entry.start, length: entry.text.length,
          fingerprint: entry.fingerprint, preview: semanticPreview(entry.text), vector: vectors[index], coverage: entry.coverage,
        });
        nextChunks.set(entry.source.sourceId, chunks);
      }
    });
    const completed = Math.min(representatives.length, offset + batch.length);
    options.report(0.32 + 0.68 * completed / Math.max(1, representatives.length));
    const stagedStats = semanticVectorCacheStats(staged.values());
    const nextStats = semanticVectorCacheStats(nextChunks.values());
    options.updateState({
      indexedSources: staged.size + nextChunks.size,
      indexedChunks: stagedStats.chunks + nextStats.chunks,
      partialSources: stagedStats.partialSources + nextStats.partialSources,
    });
  }
  for (const source of stale) staged.delete(source.sourceId);
  for (const [sourceId, chunks] of nextChunks) staged.set(sourceId, chunks);
  await persistCache(context, options.modelId, staged, persistent.available, options.signal);
  options.writeCache(staged);
  options.report(1);
}

async function readPersistentCache(
  context: PluginContext,
  modelId: LocalSemanticModelId,
  signal: AbortSignal,
  ignoreStored: boolean,
): Promise<PersistentCacheSnapshot> {
  let asset: PersonalTextAssetRecord | undefined;
  try {
    asset = await context.queries.ask<PersonalTextAssetRecord | undefined>('system.personalAssets.get', {
      key: LOCAL_SEMANTIC_MODELS[modelId].cacheKey,
    });
  } catch {
    return { available: false, sources: new Map() };
  }
  assertNotAborted(signal);
  if (ignoreStored || !asset?.text) return { available: true, sources: new Map() };
  try {
    const decoded = await context.workers.run<LocalSemanticDecodeCacheResult>(
      LOCAL_SEMANTIC_DECODE_CACHE_JOB,
      { text: asset.text, modelId },
      signal,
    );
    return {
      available: true,
      sources: new Map(decoded.sources.map((source) => [source.sourceId, source])),
    };
  } catch (error) {
    if (isAbortError(error)) throw error;
    context.diagnostics.warn('已忽略损坏或不兼容的本地语义缓存', error);
    return { available: true, sources: new Map() };
  }
}

async function persistCache(
  context: PluginContext,
  modelId: LocalSemanticModelId,
  cache: Map<string, CachedChunk[]>,
  available: boolean,
  signal: AbortSignal,
): Promise<void> {
  if (!available) return;
  assertNotAborted(signal);
  try {
    const selected = selectPersistentSources(cache);
    const encoded = await context.workers.run<LocalSemanticEncodeCacheResult>(
      LOCAL_SEMANTIC_ENCODE_CACHE_JOB,
      { sources: selected.sources, modelId },
      signal,
    );
    assertNotAborted(signal);
    await context.commands.dispatch('system.personalAssets.set', {
      key: LOCAL_SEMANTIC_MODELS[modelId].cacheKey,
      asset: {
        schemaVersion: 1,
        text: encoded.text,
        fileName: 'Echo-8-local-semantic-index-v1.json',
        updatedAt: Date.now(),
      } satisfies PersonalTextAssetRecord,
    });
    if (selected.truncated || encoded.truncated) {
      context.diagnostics.info('本地语义持久缓存达到上限，未缓存的向量将在需要时重建', {
        retainedSources: encoded.retainedSources,
        retainedChunks: encoded.retainedChunks,
      });
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    context.diagnostics.warn('本地语义索引可用，但设备缓存写入失败', error);
  }
}

function selectPersistentSources(cache: Map<string, CachedChunk[]>): {
  sources: LocalSemanticCacheSource[];
  truncated: boolean;
} {
  const sources: LocalSemanticCacheSource[] = [];
  let estimatedLength = 128;
  let truncated = false;
  for (const [sourceId, chunks] of [...cache].sort(([left], [right]) => left.localeCompare(right))) {
    const estimatedSourceLength = 96 + sourceId.length + chunks.reduce((total, chunk) =>
      total + 176 + chunk.fingerprint.length + 4 * Math.ceil(chunk.vector.byteLength / 3), 0);
    if (estimatedLength + estimatedSourceLength > PERSISTED_CACHE_PAYLOAD_BUDGET) {
      truncated = true;
      continue;
    }
    sources.push({
      sourceId,
      revision: chunks[0]?.source.revision ?? 0,
      chunks: chunks.map((chunk) => ({
        start: chunk.start,
        length: chunk.length,
        fingerprint: chunk.fingerprint,
        coverage: chunk.coverage,
        vector: chunk.vector,
      })),
    });
    estimatedLength += estimatedSourceLength;
  }
  return { sources, truncated };
}

async function embedTexts(context: PluginContext, texts: string[], signal?: AbortSignal): Promise<Float32Array[]> {
  const result = await context.workers.run<LocalSemanticEmbedResult>(LOCAL_SEMANTIC_EMBED_JOB, { texts }, signal);
  if (!result || !Array.isArray(result.vectors) || result.vectors.some((vector) => !(vector instanceof Float32Array))) {
    throw new Error('本地语义模型返回了无效向量');
  }
  return result.vectors;
}

function readConfiguration(context: PluginContext): LocalSemanticProviderConfiguration {
  const value = context.store.readValue(LOCAL_SEMANTIC_PROVIDER_NAMESPACE, 'configuration');
  return isRecord(value) && typeof value.enabled === 'boolean'
    ? { enabled: value.enabled, modelId: isLocalSemanticModelId(value.modelId) ? value.modelId : 'small' }
    : { enabled: true };
}

function emptyCache(status: LocalSemanticProviderPanelState['cache']['status']): LocalSemanticProviderPanelState['cache'] {
  return { status, indexedSources: 0, indexedChunks: 0, totalSources: 0, partialSources: 0 };
}

function emptyContribution(modelId: LocalSemanticModelId = 'small'): AIContextSearchContribution {
  return { provider: `local-${LOCAL_SEMANTIC_MODELS[modelId].asset}`, hits: [], scanned: 0 };
}

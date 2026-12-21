import { isRecord,type PluginContext } from '../../core/contracts.ts';
import type { CollaborationGraph,CollaborationRun } from '../../protocols/ai-collaboration.ts';
import type { AIAssistantAccessScope,AIContextAccessContribution,AIMemoryIndexRecord } from '../../protocols/ai.ts';
import type { AssistantContentOrigin } from '../../protocols/content.ts';
import type { KnownCapabilityType } from '../../protocols/messages.ts';
import { internalTranscriptSessionId } from './transcript-storage.ts';

/** One request-local facade. No mutable global "current assistant" or cross-document cache. */
interface AccessBinding {
  base: PluginContext;
  scope: AIAssistantAccessScope;
  memories: Record<string, AIMemoryIndexRecord>;
  explicit: Set<string>;
  origins: Map<string, AssistantContentOrigin>;
  usedMemories: Set<string>;
  memoryCache?: { revision: number; records: Record<string, AIMemoryIndexRecord> };
  grantCache?: { revision: string; ids: string[] };
  metadata?: { revision: string; memories: Record<string, AIMemoryIndexRecord>; outputs: Map<string, Set<string>> };
}
const bindings = new WeakMap<PluginContext, AccessBinding>();

function namespace<T>(context: PluginContext, name: string): Record<string, T> {
  return context.store?.readNamespace?.<Record<string, T>>(name) ?? {};
}

export function assistantMemoryGrants(context: PluginContext, sessionId: string, fallback: readonly string[] = []): string[] {
  const base = bindings.get(context)?.base ?? context;
  const windows = base.store?.readValue?.<Array<{ sessionId: string; memorySourceIds?: string[] }>>('aiAssistantUI', 'assistants');
  const window = Array.isArray(windows) ? windows.find(item => item.sessionId === sessionId) : undefined;
  const settings = base.store?.readValue?.<Record<string, { memorySourceIds?: string[] }>>('aiAssistantUI', 'sessionSettings');
  const card = base.store?.readValue?.<CollaborationGraph>('aiCollaboration', 'graph')?.cards?.find(item => item.sessionId === sessionId);
  const ids = window ? window.memorySourceIds ?? settings?.[sessionId]?.memorySourceIds ?? []
    : settings?.[sessionId] ? settings[sessionId].memorySourceIds ?? [] : card ? card.memorySourceIds : fallback;
  return [...new Set(ids)].sort();
}

export function allowedAssistantMemories(indexes: Record<string, AIMemoryIndexRecord>, sessionId: string | undefined,
  grants: readonly string[] = []): Record<string, AIMemoryIndexRecord> {
  const selected = new Set(grants);
  return Object.fromEntries(Object.entries(indexes).filter(([id, memory]) =>
    memory.enabled !== false && (memory.sessionId === sessionId || selected.has(id))));
}

export function assertAssistantAccessCurrent(context: PluginContext): void {
  const binding = bindings.get(context);
  if (!binding) return;
  const revision = ['aiAssistantUI', 'aiCollaboration'].map(name => binding.base.store?.revision?.(name) ?? '').join(':');
  const current = typeof binding.base.store?.revision === 'function' && binding.grantCache?.revision === revision ? binding.grantCache.ids
    : assistantMemoryGrants(binding.base, binding.scope.sessionId, binding.scope.memorySourceIds);
  binding.grantCache = { revision, ids: current };
  if (JSON.stringify(current) !== JSON.stringify(binding.scope.memorySourceIds)) {
    throw new Error('助手的记忆授权已变化，请重新发送；本轮旧上下文已停止使用');
  }
  const memories = memoryRecords(binding);
  for (const id of binding.usedMemories) {
    const memory = memories[id];
    if (!memory || memory.enabled === false || memory.sessionId !== binding.scope.sessionId && !current.includes(id)) {
      throw new Error('本轮使用的记忆已删除、暂停或撤销授权，请重新发送');
    }
  }
}

function memoryRecords(binding: AccessBinding): Record<string, AIMemoryIndexRecord> {
  if (typeof binding.base.store?.readNamespace !== 'function') return binding.memories;
  const revision = binding.base.store.revision?.('aiMemoryIndex');
  if (revision !== undefined && binding.memoryCache?.revision === revision) return binding.memoryCache.records;
  const records = namespace<AIMemoryIndexRecord>(binding.base, 'aiMemoryIndex');
  if (revision !== undefined) binding.memoryCache = { revision, records };
  return records;
}

function sourceMetadata(binding: AccessBinding): NonNullable<AccessBinding['metadata']> {
  const { base } = binding;
  const revision = ['aiMemoryIndex', 'aiCollaboration'].map(name => base.store?.revision?.(name) ?? '').join(':');
  if (typeof base.store?.revision === 'function' && binding.metadata?.revision === revision) return binding.metadata;
  const result: NonNullable<AccessBinding['metadata']> = { revision, memories: memoryRecords(binding), outputs: new Map() };
  const output = (id: string, owner: string) => { const owners = result.outputs.get(id) ?? new Set<string>(); owners.add(owner); result.outputs.set(id, owners); };
  const graph = base.store?.readValue?.<CollaborationGraph>('aiCollaboration', 'graph');
  for (const card of graph?.cards ?? []) for (const id of [...card.outputNodeIds ?? [], ...card.hiddenOutputNodeIds ?? []]) output(id, card.sessionId);
  const runs = base.store?.readPrefix?.<Record<string, unknown>>('aiCollaboration', 'run:') ?? namespace<unknown>(base, 'aiCollaboration');
  for (const run of Object.values(runs)) {
    if (!isRecord(run) || !isRecord(run.tasks) || !isRecord(run.graph)) continue;
    const record = run as unknown as CollaborationRun;
    for (const task of Object.values(record.tasks)) {
      const owner = record.graph.cards.find(card => card.id === task.cardId)?.sessionId;
      if (owner) for (const source of [...task.outputs ?? [], ...task.sequence?.completed.flatMap(item => item.outputs) ?? []]) output(source.id, owner);
    }
  }
  binding.metadata = result;
  return result;
}

function sourceAccess(context: PluginContext, sourceId: string): 'owned' | 'granted' | 'public' | 'denied' {
  const binding = bindings.get(context);
  if (!binding) return 'public'; // User-facing file management/export is outside model execution.
  assertAssistantAccessCurrent(context);
  const { scope } = binding;
  const metadata = sourceMetadata(binding);
  const internal = internalTranscriptSessionId(sourceId);
  if (internal) return internal === scope.sessionId ? 'owned' : 'denied';
  // A grant is for the saved original only, never the live transcript or sibling memories.
  for (const memory of Object.values(metadata.memories)) {
    if ([memory.sourceId, memory.indexNodeId, memory.hubNodeId].includes(sourceId)) {
      return memory.enabled === false ? 'denied' : memory.sessionId === scope.sessionId ? 'owned'
        : scope.memorySourceIds.includes(memory.sourceId) ? 'granted' : 'denied';
    }
  }
  const owners = metadata.outputs.get(sourceId);
  const origin = binding.origins.get(sourceId);
  if (origin) return origin.sessionId === scope.sessionId ? 'owned' : binding.explicit.has(sourceId) ? 'granted' : 'denied';
  return owners?.has(scope.sessionId) ? 'owned' : binding.explicit.has(sourceId) ? 'granted' : owners?.size ? 'denied' : 'public';
}

export function canReadAssistantSource(context: PluginContext, sourceId: string): boolean {
  return sourceAccess(context, sourceId) !== 'denied';
}

export function assertAssistantSourceAccess(context: PluginContext, sourceId: string): void {
  const binding = bindings.get(context);
  if (!binding) return;
  const access = sourceAccess(context, sourceId);
  if (access === 'denied') {
    throw new Error('此来源不属于当前助手；请勾选对应记忆卡，或明确引用、连接本次输入成果');
  }
  for (const memory of Object.values(sourceMetadata(binding).memories)) if ([memory.sourceId, memory.indexNodeId, memory.hubNodeId].includes(sourceId)) binding.usedMemories.add(memory.sourceId);
}

async function loadSourceOrigins(context: PluginContext, sourceIds: readonly string[], signal?: AbortSignal): Promise<void> {
  const binding = bindings.get(context);
  if (!binding?.base.store || typeof binding.base.capabilities.requestAll !== 'function') return;
  assertAssistantAccessCurrent(context);
  const ids = [...new Set(sourceIds)];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    let contributions: AIContextAccessContribution[][];
    try { contributions = await binding.base.capabilities.requestAll('context.access@1', { sourceIds: batch }, signal); }
    catch (error) {
      if (!(error instanceof Error) || !/Capability unavailable:|No provider for capability/u.test(error.message)) throw error;
      contributions = [];
    }
    for (const entry of contributions.flat()) if (entry.handled && entry.assistantOrigin && batch.includes(entry.sourceId)) {
      if (entry.assistantOrigin.version !== 1 || typeof entry.assistantOrigin.sessionId !== 'string') throw new Error('来源归属版本无效，已停止读取');
      binding.origins.set(entry.sourceId, entry.assistantOrigin);
    }
  }
  assertAssistantAccessCurrent(context);
}

export async function assertAssistantSourceReads(context: PluginContext, sourceIds: readonly string[], signal?: AbortSignal): Promise<void> {
  await loadSourceOrigins(context, sourceIds, signal);
  for (const id of sourceIds) assertAssistantSourceAccess(context, id);
}

function assertSourceWrite(context: PluginContext, sourceId: string): void {
  assertAssistantSourceAccess(context, sourceId);
  const binding = bindings.get(context);
  if (!binding) return;
  for (const memory of Object.values(memoryRecords(binding))) if ([memory.sourceId, memory.indexNodeId, memory.hubNodeId].includes(sourceId) &&
    memory.sessionId !== binding.scope.sessionId) throw new Error('勾选记忆卡仅授权读取，不能修改其他助手的记忆');
}

/** Filters at the model boundary as defence in depth; originals are checked again before every read. */
function projectDirectory(context: PluginContext, value: string): string {
  return value.replace(/<untrusted-canvas-objects>\n([\s\S]*?)\n<\/untrusted-canvas-objects>/gu, (whole, json: string) => {
    try { return '<untrusted-canvas-objects>\n' + JSON.stringify(project(context, JSON.parse(json))).replaceAll('<', '\\u003c') + '\n</untrusted-canvas-objects>'; }
    catch { return whole; }
  });
}

function project(context: PluginContext, value: unknown): unknown {
  if (Array.isArray(value)) return value.filter(item => {
    if (!isRecord(item)) return true;
    const source = isRecord(item.source) ? item.source.sourceId : item.sourceId ?? item.id;
    const origin = isRecord(item.source) ? item.source.assistantOrigin : item.assistantOrigin;
    if (origin !== undefined && (!isRecord(origin) || origin.version !== 1 || typeof origin.sessionId !== 'string')) return false;
    if (typeof source === 'string' && isRecord(origin) && origin.version === 1 && typeof origin.sessionId === 'string') {
      bindings.get(context)?.origins.set(source, { version: 1, sessionId: origin.sessionId });
    }
    return typeof source !== 'string' || canReadAssistantSource(context, source);
  }).map(item => project(context, item));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key === 'objectDirectory' && typeof item === 'string' ? projectDirectory(context, item) : project(context, item)]));
}

export function scopeAssistantContext(context: PluginContext, options: {
  sessionId: string;
  memorySourceIds?: readonly string[];
  memoryIndexes?: Record<string, AIMemoryIndexRecord>;
  explicitSourceIds?: readonly string[];
  scope?: AIAssistantAccessScope;
}): PluginContext {
  const previous = bindings.get(context);
  if (previous && previous.scope.sessionId === options.sessionId) {
    options.explicitSourceIds?.forEach(id => previous.explicit.add(id));
    assertAssistantAccessCurrent(context);
    return context;
  }
  const base = previous?.base ?? context;
  const scope = options.scope ?? { version: 1 as const, sessionId: options.sessionId,
    memorySourceIds: assistantMemoryGrants(base, options.sessionId, options.memorySourceIds) };
  if (scope.version !== 1 || scope.sessionId !== options.sessionId) throw new Error('助手读取权限身份无效');
  const binding: AccessBinding = { base, scope, memories: options.memoryIndexes ?? {}, explicit: new Set(options.explicitSourceIds), origins: new Map(), usedMemories: new Set() };
  const prepareInput = async (key: string, input: unknown, signal?: AbortSignal): Promise<unknown> => {
    assertAssistantAccessCurrent(scoped);
    if (isRecord(input)) {
      if (typeof input.sessionId === 'string' && input.sessionId !== scope.sessionId && key.startsWith('canvasControl.')) throw new Error('画布读取不能切换到其他助手的会话身份');
      const sourceId = input.sourceId ?? input.nodeId ?? (key.startsWith('canvasControl.agentRead@') ? input.id : undefined);
      if (typeof sourceId === 'string') await assertAssistantSourceReads(scoped, [sourceId], signal);
    }
    if (isRecord(input) && isRecord(input.plan) && Array.isArray(input.plan.actions)) {
      for (const action of input.plan.actions) if (isRecord(action)) {
        if (typeof action.id === 'string') { await assertAssistantSourceReads(scoped, [action.id], signal); assertSourceWrite(scoped, action.id); }
        if (Array.isArray(action.ids)) for (const id of action.ids) if (typeof id === 'string') assertSourceWrite(scoped, id);
      }
    }
    if (isRecord(input) && key.startsWith('content.') && /(?:Plan|replace|write|delta)/u.test(key) && typeof input.nodeId === 'string') assertSourceWrite(scoped, input.nodeId);
    if (/^context\.(?:search|localSemanticSearch|remoteSemanticSearch|semanticSearch)@/u.test(key)) {
      const allowed = allowedAssistantMemories(memoryRecords(binding), scope.sessionId, scope.memorySourceIds);
      const ids = new Set([...Object.keys(allowed), ...binding.explicit]);
      const requested = isRecord(input) && Array.isArray(input.sourceIds) ? new Set(input.sourceIds) : undefined;
      return { ...(isRecord(input) ? input : {}), sourceIds: [...ids].filter(id => (!requested || requested.has(id)) && canReadAssistantSource(scoped, id)).slice(0, 100) };
    }
    if (isRecord(input) && Array.isArray(input.nodeIds)) return { ...input, nodeIds: input.nodeIds.filter(id => typeof id === 'string' && canReadAssistantSource(scoped, id)) };
    return input;
  };
  const emptySearch = (key: string, input: unknown): boolean => /^context\.(?:search|localSemanticSearch|remoteSemanticSearch|semanticSearch)@/u.test(key) &&
    isRecord(input) && Array.isArray(input.sourceIds) && input.sourceIds.length === 0;
  const projectSearch = (value: unknown, input: unknown): unknown => {
    if (!isRecord(input) || !Array.isArray(input.sourceIds)) return project(scoped, value);
    const ids = new Set(input.sourceIds);
    const visit = (entry: unknown): unknown => {
      if (Array.isArray(entry)) return entry.map(visit);
      if (!isRecord(entry)) return entry;
      if (Array.isArray(entry.hits)) return { ...entry, hits: entry.hits.filter(hit =>
        isRecord(hit) && isRecord(hit.source) && ids.has(hit.source.sourceId)).map(hit => project(scoped, hit)) };
      return Object.fromEntries(Object.entries(entry).map(([key, item]) => [key, visit(item)]));
    };
    return visit(value);
  };
  const loadResultOrigins = async (value: unknown, signal?: AbortSignal, directory = false): Promise<void> => {
    const ids = new Set<string>();
    const collect = (entry: unknown) => {
      if (Array.isArray(entry)) entry.forEach(collect);
      else if (isRecord(entry)) {
        const id = entry.sourceId ?? entry.id; if (typeof id === 'string') ids.add(id);
        for (const [key, item] of Object.entries(entry)) {
          if (key === 'objectDirectory' && typeof item === 'string') collectDirectory(item);
          else if (typeof item !== 'string') collect(item);
        }
      }
    };
    const collectDirectory = (text: string) => { const match = /<untrusted-canvas-objects>\n([\s\S]*?)\n<\/untrusted-canvas-objects>/u.exec(text);
      if (match) { try { collect(JSON.parse(match[1])); } catch { /* Only application directory envelopes are interpreted. */ } } };
    if (directory && typeof value === 'string') collectDirectory(value); else collect(value);
    await loadSourceOrigins(scoped, [...ids], signal);
  };
  // All entry points share the same checks, including typed and dynamic calls.
  const requestScoped = async <T>(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<T> => {
      const bounded = await prepareInput(key, input, signal);
      if (emptySearch(key, bounded)) return (key.startsWith('context.semanticSearch@')
        ? { contributions: [], mode: 'local', attempted: [], matched: [], warnings: [] }
        : { provider: 'assistant-access', hits: [], scanned: 0, ready: true }) as T;
      const result = await base.capabilities.requestDynamic(key, bounded, signal);
      assertAssistantAccessCurrent(scoped);
      if (key.startsWith('canvasControl.agentQuery@') && isRecord(bounded) && bounded.sessionId === scope.sessionId && isRecord(result) && Array.isArray(result.createdIds)) {
        for (const id of result.createdIds) if (typeof id === 'string') binding.explicit.add(id);
      }
      if (/^(?:content\.(?:summaries|canvasSummariesById|catalog|search)|context.catalog|canvasControl\.(?:agentQuery|context))/u.test(key)) await loadResultOrigins(result, signal, key.startsWith('canvasControl.context@'));
      if (key.startsWith('canvasControl.context@') && typeof result === 'string') return projectDirectory(scoped, result) as T;
      return (/^(?:content\.(?:summaries|canvasSummariesById|catalog|search)|context\.|canvasControl\.(?:agentQuery|context))/u.test(key) ? projectSearch(result, bounded) : result) as T;
    };
  const requestAllScoped = async <T>(key: KnownCapabilityType, input?: unknown, signal?: AbortSignal): Promise<T[]> => {
      const bounded = await prepareInput(key, input, signal);
      if (emptySearch(key, bounded)) return [];
      const result = await base.capabilities.requestAllDynamic(key, bounded, signal);
      assertAssistantAccessCurrent(scoped);
      return projectSearch(result, bounded) as T[];
    };
  const scoped: PluginContext = { ...base, capabilities: { ...base.capabilities,
    request: requestScoped,
    requestAll: requestAllScoped,
    requestDynamic: requestScoped,
    requestAllDynamic: requestAllScoped,
  } };
  bindings.set(scoped, binding);
  return scoped;
}

export function assistantAccessScope(context: PluginContext): AIAssistantAccessScope | undefined {
  return bindings.get(context)?.scope;
}

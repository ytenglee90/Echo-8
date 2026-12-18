import { isRecord } from '../../core/contracts.ts';
import type { AIProviderPreferences,AIProviderProfile } from '../../protocols/ai-provider-requests.ts';
import type {
AIChatToolCall,
AIFinishReason,
AIGenerateRequest,
AIGenerateResult,
AIGenerateStreamEvent,
} from '../../protocols/ai.ts';
import { AssistantFault,DAILY_PROVIDER_QUOTA_HELP,isDailyProviderQuotaMessage } from '../../protocols/assistant-fault.ts';
import { tokenCount } from '../../services/ai-token-usage.ts';
import { abortableDelay,assertNotAborted } from '../../services/async-control.ts';
import { networkRequestWasNotSent } from '../../services/network-request-error.ts';
import { normalizeGeminiJSONFunction } from './gemini-json-function.ts';
import { assertGeminiResponse,inspectGeminiResponse,mergeGeminiResponse,throwGeminiResponseFault,type GeminiResponseState } from './gemini-response-state.ts';
import { EmbeddedReasoningStream } from './reasoning-stream.ts';

const MAX_AI_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_AI_STREAM_LINE_CHARACTERS = 1024 * 1024;
const MAX_AI_SSE_EVENT_CHARACTERS = 2 * 1024 * 1024;

export function validateGenerateRequest(input: AIGenerateRequest): void {
  if (!input || !Array.isArray(input.messages) || input.messages.length < 1 || input.messages.length > 64 ||
    (input.dispatchGuard!==undefined&&(!isRecord(input.dispatchGuard)||input.dispatchGuard.version!==1||typeof input.dispatchGuard.beforeSend!=='function')) ||
    (input.transportPolicy !== undefined && (!isRecord(input.transportPolicy) || input.transportPolicy.version !== 1 || input.transportPolicy.maxAttempts !== 1 || Object.keys(input.transportPolicy).some(key=>!['version','maxAttempts'].includes(key)))) ||
    (input.responseSchema !== undefined && (!isRecord(input.responseSchema) || JSON.stringify(input.responseSchema).length > 24_000)) ||
    (input.usageContext !== undefined && (!isRecord(input.usageContext) || typeof input.usageContext.taskId !== 'string' || input.usageContext.taskId.length > 200 || typeof input.usageContext.sessionId !== 'string' || input.usageContext.sessionId.length > 200 ||
      !['answer', 'plan', 'tool-roundtrip', 'format-correction', 'continuation', 'memory-extraction', 'context-compaction', 'goal-verification', 'compatibility-retry', 'retry', 'repeat'].includes(input.usageContext.purpose) ||
      (input.usageContext.outputKind !== undefined && !['answer', 'plan', 'memory'].includes(input.usageContext.outputKind)) ||
      (input.usageContext.inputBreakdown !== undefined && (!isRecord(input.usageContext.inputBreakdown) || Object.entries(input.usageContext.inputBreakdown).some(([key, value]) => !['baseRules', 'operationProtocol', 'history', 'references', 'objectDirectory', 'tools', 'userRequest', 'taskState'].includes(key) || tokenCount(value) === undefined))))) ||
    input.messages.some((message) => !isValidChatMessage(message)) ||
    (input.providerId !== undefined && (typeof input.providerId !== 'string' || input.providerId.length > 200)) ||
    (input.inspection !== undefined && (!isRecord(input.inspection) || typeof input.inspection.sessionId !== 'string' || input.inspection.sessionId.length > 200 || !Number.isSafeInteger(input.inspection.userTurn) || (input.inspection.workflow?input.inspection.userTurn!==0||!isRecord(input.inspection.workflow)||input.inspection.workflow.version!==1||['runId','cardId','attempt','requestId'].some(key=>typeof input.inspection!.workflow![key as 'runId']!=='string'||input.inspection!.workflow![key as 'runId']!.length>200):input.inspection.userTurn<1))) ||
    (input.webSearch !== undefined && typeof input.webSearch !== 'boolean') ||
    (input.tools !== undefined && (!Array.isArray(input.tools) || input.tools.length > 16 ||
      input.tools.some((tool) => !isValidToolDefinition(tool)))) ||
    !Number.isFinite(input.temperature) || input.temperature < 0 || input.temperature > 2 ||
    !Number.isInteger(input.maxOutputTokens) || input.maxOutputTokens < 64 || input.maxOutputTokens > 16_384) {
    throw new Error('AI 生成请求格式不正确');
  }
}

function isValidChatMessage(value: unknown): value is AIGenerateRequest['messages'][number] {
  if (!isRecord(value) || !['system', 'user', 'assistant', 'tool'].includes(String(value.role)) ||
    typeof value.content !== 'string' || value.content.length > 200_000) return false;
  if (value.providerContinuation !== undefined && (value.role !== 'assistant' || !isRecord(value.providerContinuation) ||
    value.providerContinuation.version !== 1 || typeof value.providerContinuation.reasoningContent !== 'string' ||
    value.providerContinuation.reasoningContent.length > 100_000)) return false;
  const toolCallId = value.toolCallId;
  if (toolCallId !== undefined && (typeof toolCallId !== 'string' || toolCallId.length < 1 || toolCallId.length > 240)) {
    return false;
  }
  if (value.role === 'tool' && !toolCallId) return false;
  if (value.role !== 'tool' && toolCallId !== undefined) return false;
  if (value.toolCalls === undefined) return true;
  return value.role === 'assistant' && Array.isArray(value.toolCalls) && value.toolCalls.length > 0 &&
    value.toolCalls.length <= 16 && value.toolCalls.every(isValidToolCall);
}

function isValidToolCall(value: unknown): value is AIChatToolCall {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 240 &&
    typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 120 &&
    typeof value.arguments === 'string' && value.arguments.length <= 128_000;
}

function isValidToolDefinition(value: unknown): boolean {
  return isRecord(value) && value.type === 'function' && isRecord(value.function) &&
    typeof value.function.name === 'string' && value.function.name.length > 0 && value.function.name.length <= 120 &&
    typeof value.function.description === 'string' && value.function.description.length <= 2_000 &&
    isRecord(value.function.parameters);
}

function resolveEndpoint(endpoint: string): string {
  const base = typeof location === 'undefined' ? 'http://localhost'
    : location.origin === 'null' ? location.href : location.origin;
  return new URL(endpoint, base).toString();
}

export function buildProviderRequest(
  profile: AIProviderProfile,
  apiKey: string,
  input: AIGenerateRequest,
  stream: boolean,
): { endpoint: string; init: RequestInit } {
  const webSearchMode = resolveWebSearchMode(profile);
  if (input.webSearch && webSearchMode === 'unsupported') {
    throw new Error('当前模型连接没有 Echo-8 已验证的原生联网搜索；请关闭联网，或改用 Gemini、通义千问，或 OpenAI 联网搜索模型');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream, application/x-ndjson, application/json' : 'application/json',
  };
  if (profile.authentication === 'bearer') headers.Authorization = `Bearer ${apiKey}`;
  if (profile.authentication === 'api-key') headers['x-goog-api-key'] = apiKey;
  if (profile.apiStyle === 'gemini') {
    if (input.tools?.length) {
      throw new Error('当前 Gemini 原生连接暂不支持 Echo-8 的本地记忆工具；已继续使用常规记忆检索');
    }
    const systemText = input.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const contents = input.messages.filter(message => message.role !== 'system' && message.content.trim())
      .map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] }));
    // App correction rounds can end with assistant + system. Gemini no longer
    // accepts model prefills; keep both intact and request the next decision.
    if (contents.at(-1)?.role === 'model') contents.push({ role: 'user', parts: [{ text: '请根据本轮系统指令和实际工具结果，继续完成用户的原任务。' }] });
    const legacySampling = /^gemini-(?:1(?:\.|-)|2(?:\.|-)|3(?:\.0)?(?:-|$)|3\.1(?:-|$))/iu.test(profile.model);
    return {
      endpoint: resolveGeminiEndpoint(profile.endpoint, profile.model, stream),
      init: {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents,
          ...(input.agentToolTransport==='json'&&!input.webSearch?{toolConfig:{functionCallingConfig:{mode:'NONE'}}}:{}),
          generationConfig: {
            ...(legacySampling ? { temperature: input.temperature } : {}),
            maxOutputTokens: input.maxOutputTokens,
            ...geminiThinkingConfig(profile,input),
            ...(input.responseSchema ? { responseMimeType: 'application/json', responseJsonSchema: input.responseSchema } : {}),
          },
          ...(input.webSearch ? { tools: [{ google_search: {} }] } : {}),
        }),
      },
    };
  }
  const endpoint = resolveEndpoint(profile.endpoint);
  const deepSeek = new URL(endpoint).hostname === 'api.deepseek.com';
  const toolConversation = Boolean(input.tools?.length || input.canvasAgentTransport || input.agentToolTransport || input.messages.some(message => message.toolCalls?.length || message.role === 'tool'));
  return {
    endpoint,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: profile.model,
        messages: input.messages.map(message => ({
          role: message.role,
          content: message.toolCalls?.length && !message.content ? null : message.content,
          ...(deepSeek && profile.reasoningMode === 'enabled' && message.role === 'assistant'
            ? { reasoning_content: message.providerContinuation?.reasoningContent ?? '' } : {}),
          ...(message.toolCalls?.length ? { tool_calls: message.toolCalls.map(call => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.arguments },
          })) } : {}),
          ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
        })),
        ...(deepSeek && (profile.reasoningMode === 'enabled' || profile.reasoningMode === 'disabled' || toolConversation || input.usageContext?.purpose === 'plan')
          ? { thinking: { type: profile.reasoningMode === 'enabled' ? 'enabled' : 'disabled' } } : {}),
        temperature: input.temperature,
        max_tokens: input.maxOutputTokens,
        ...(input.webSearch && webSearchMode === 'qwen' ? { enable_search: true } : {}),
        ...(input.webSearch && webSearchMode === 'openai-web-search'
          ? { web_search_options: { search_context_size: 'medium' } }
          : {}),
        ...(input.tools?.length ? { tools: input.tools, ...(deepSeek ? {} : { tool_choice: 'auto' }) } : {}),
        ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
      }),
    },
  };
}

type WebSearchMode = 'gemini' | 'qwen' | 'openai-web-search' | 'unsupported';

function resolveWebSearchMode(profile: AIProviderProfile): WebSearchMode {
  if (profile.apiStyle === 'gemini') return 'gemini';
  let hostname: string;
  try {
    hostname = new URL(resolveEndpoint(profile.endpoint)).hostname.toLocaleLowerCase();
  } catch {
    return 'unsupported';
  }
  const model = profile.model.toLocaleLowerCase();
  if (hostname === 'dashscope.aliyuncs.com' || hostname.endsWith('.maas.aliyuncs.com')) {
    return 'qwen';
  }
  if (hostname === 'api.openai.com' && model === 'gpt-5-search-api') {
    return 'openai-web-search';
  }
  return 'unsupported';
}

export function webSearchCatalogFields(profile: AIProviderProfile): {
  webSearchSupported: boolean;
  webSearchLabel?: string;
} {
  const mode = resolveWebSearchMode(profile);
  if (mode === 'gemini') return { webSearchSupported: true, webSearchLabel: 'Google Search' };
  if (mode === 'qwen') return { webSearchSupported: true, webSearchLabel: '百炼联网搜索' };
  if (mode === 'openai-web-search') return { webSearchSupported: true, webSearchLabel: 'OpenAI Web Search' };
  return { webSearchSupported: false };
}

function resolveGeminiEndpoint(endpoint: string, model: string, stream: boolean): string {
  const url = new URL(resolveEndpoint(endpoint));
  const method = stream ? ':streamGenerateContent' : ':generateContent';
  const modelId = encodeURIComponent(model.replace(/^models\//u, ''));
  if (/\/models\/[^/]+$/u.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\/models\/[^/]+$/u, `/models/${modelId}${method}`);
  } else {
    const prefix = url.pathname.replace(/\/$/u, '').replace(/\/models$/u, '');
    const versioned = /\/v1(?:beta)?$/u.test(prefix) ? prefix : `${prefix}/v1beta`;
    url.pathname = `${versioned}/models/${modelId}${method}`;
  }
  if (stream) url.searchParams.set('alt', 'sse');
  else if (url.searchParams.get('alt') === 'sse') url.searchParams.delete('alt');
  return url.toString();
}

/** Auto tool rounds favor a usable action; an explicit enabled setting retains deeper reasoning. */
function geminiThinkingConfig(profile:AIProviderProfile,input:AIGenerateRequest):{thinkingConfig?:{thinkingLevel?:string;thinkingBudget?:number}}{
  const tools=Boolean(input.agentToolTransport||input.canvasAgentTransport||input.tools?.length);
  if((profile.reasoningMode??'auto')==='auto'&&!tools)return {};
  if(/^gemini-(?:3(?:\.\d+)?|4)(?:-|$)/iu.test(profile.model)){
    const minimal=/^gemini-(?:3\.5-flash-lite|3\.1-flash-lite(?:-preview)?|3-flash-preview|3\.6-flash)(?:$|-)/iu.test(profile.model);
    return {thinkingConfig:{thinkingLevel:profile.reasoningMode==='enabled'?'HIGH':minimal?'MINIMAL':'LOW'}};
  }
  if(/^gemini-2\.5-(?:flash|pro)(?:-|$)/iu.test(profile.model))return {thinkingConfig:{thinkingBudget:profile.reasoningMode==='enabled'?1024:/^gemini-2\.5-pro/iu.test(profile.model)?128:0}};
  return {};
}

export async function fetchWithInitialRetry(
  fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  endpoint: string,
  init: RequestInit,
  signal: AbortSignal,
  onRequest?: (endpoint: string, init: RequestInit) => void,
  maxAttempts: 1 | 2 = 2,
): Promise<Response> {
  let lastError: unknown;
  let requestInit = init;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      assertNotAborted(signal);
      onRequest?.(endpoint, requestInit);
      const response = await fetcher(endpoint, requestInit);
      if (response.ok) return response;
      const quota=response.status===429?await describeProviderHttpError(response):undefined;
      if(quota?.dailyQuota)throw new AssistantFault('provider-quota-daily','模型平台每日请求配额已用尽（HTTP 429）。'+DAILY_PROVIDER_QUOTA_HELP+' 原始错误：'+quota.message,'unavailable','stop');
      if (attempt + 1 < maxAttempts && [408, 425, 429, 500, 502, 503, 504].includes(response.status)) {
        await abortableDelay(450, signal);
        continue;
      }
      const detail = (quota??await describeProviderHttpError(response)).message;
      if (attempt + 1 < maxAttempts && [400, 422].includes(response.status) && /stream_options|include_usage/iu.test(detail) && typeof requestInit.body === 'string') {
        const body: unknown = JSON.parse(requestInit.body);
        if (isRecord(body) && body.stream === true && isRecord(body.stream_options) && body.stream_options.include_usage === true) {
          const compatibleBody = { ...body };
          delete compatibleBody.stream_options;
          requestInit = { ...requestInit, body: JSON.stringify(compatibleBody) };
          continue;
        }
      }
      const hint = response.status === 404 && new URL(resolveEndpoint(endpoint)).hostname === 'generativelanguage.googleapis.com'
        ? '；Gemini 模型不可用或不支持此接口，请在“模型设置”选择账号当前可用的模型并保存连接。'
        : '';
      throw new AssistantFault('provider-http-'+response.status,`${detail}${hint}`,response.status===401||response.status===403?'scope-denied':[408,429,500,502,503,504].includes(response.status)?'transient':'invalid-arguments',response.status===401||response.status===403?'stop':[408,429,500,502,503,504].includes(response.status)?'retry-read':'correct-arguments');
    } catch (error) {
      if(networkRequestWasNotSent(error))throw error;
      assertNotAborted(signal);
      lastError = error;
      if (attempt + 1 < maxAttempts && error instanceof TypeError) {
        await abortableDelay(450, signal);
        continue;
      }
      break;
    }
  }
  if (lastError instanceof TypeError) {
    throw new AssistantFault('provider-network-unavailable','无法连接模型服务：请检查接口地址、网络，以及平台是否允许浏览器跨域访问','transient','stop');
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function describeProviderHttpError(response: Response): Promise<{message:string;dailyQuota:boolean}> {
  const prefix = `模型服务返回 HTTP ${response.status}`;
  const plain={message:prefix,dailyQuota:false};
  if (!response.body) return plain;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 64 * 1024) return plain;
      parts.push(decoder.decode(chunk.value, { stream: true }));
    }
    parts.push(decoder.decode());
  } catch {
    return plain;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const body = parts.join('').trim();
  if (!body) return plain;
  let detail: string | undefined;
  try {
    detail = providerErrorMessage(JSON.parse(body) as unknown,65536);
  } catch {
    const compact = body.replace(/\s+/gu, ' ').trim();
    if (compact && !/[<>]/u.test(compact)) detail = compact;
  }
  return {message:detail?`${prefix}：${detail.slice(0,500)}`:prefix,dailyQuota:response.status===429&&!!detail&&isDailyProviderQuotaMessage(detail)};
}

export function parseCompletion(payload: unknown): Omit<AIGenerateResult, 'provider' | 'model'> {
  const providerError = providerErrorMessage(payload);
  if (providerError) throw new Error(providerError);
  if (!isRecord(payload) || !Array.isArray(payload.choices) || !isRecord(payload.choices[0]) ||
    !isRecord(payload.choices[0].message)) {
    throw new Error('模型响应格式不是兼容的 Chat Completions 结构');
  }
  const message = payload.choices[0].message;
  const content = readMessageText(message.content);
  const separated = separateReasoning(
    content,
    readReasoningText(message),
  );
  const finalized = finalizeReasonedContent(separated);
  const text = finalized.text;
  const toolCalls = readToolCalls(message.tool_calls);
  if (!text && toolCalls.length === 0) {
    if (finalized.reasoning) throw new Error('模型只返回了思考过程，没有返回最终答案；本轮未完成，请重试或切换模型');
    throw new Error('模型返回了空内容');
  }
  if (text.length > 100_000) throw new Error('模型返回内容超过当前提案上限');
  const usage = providerTokenUsage(payload);
  const finishReason = normalizeFinishReason(payload.choices[0].finish_reason);
  return {
    text,
    ...(finalized.reasoning ? { reasoning: finalized.reasoning } : {}),
    ...(typeof message.reasoning_content === 'string' ? { providerContinuation: { version: 1 as const, reasoningContent: message.reasoning_content } } : {}),
    usage,
    ...(finishReason ? { finishReason } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  };
}

export function parseGeminiCompletion(payload: unknown,jsonToolCompatibility=false): Omit<AIGenerateResult, 'provider' | 'model'> {
  payload=normalizeGeminiJSONFunction(payload,jsonToolCompatibility);
  const candidate = isRecord(payload) && Array.isArray(payload.candidates)
    ? payload.candidates.find(isRecord)
    : undefined;
  const finalized = finalizeReasonedContent(geminiContent(payload));
  const text = finalized.text;
  if (!text) {
    throwGeminiResponseFault(inspectGeminiResponse(payload,geminiTokenUsage(isRecord(payload)&&isRecord(payload.usageMetadata)?payload.usageMetadata:undefined)),Boolean(finalized.reasoning));
  }
  if (text.length > 100_000) throw new Error('模型返回内容超过当前提案上限');
  const usageRecord = isRecord(payload) && isRecord(payload.usageMetadata) ? payload.usageMetadata : undefined;
  const finishReason = normalizeFinishReason(candidate?.finishReason);
  return {
    text,
    ...(finalized.reasoning ? { reasoning: finalized.reasoning } : {}),
    usage: geminiTokenUsage(usageRecord),
    ...(finishReason ? { finishReason } : {}),
  };
}

export async function* readCompletionEvents(
  response: Response,
  release: () => void,
  apiStyle: AIProviderPreferences['apiStyle'],
  jsonToolCompatibility=false,
): AsyncGenerator<AIGenerateStreamEvent> {
  try {
    const contentType = response.headers.get('content-type')?.toLocaleLowerCase() ?? '';
    await assertResponseSize(response);
    if (contentType.includes('application/json') && !contentType.includes('ndjson')) {
      const parsed = apiStyle === 'gemini'
        ? parseGeminiCompletion(await readLimitedJson(response),jsonToolCompatibility)
        : parseCompletion(await readLimitedJson(response));
      if (parsed.reasoning) yield { type: 'delta', channel: 'reasoning', delta: parsed.reasoning };
      if (parsed.text) yield { type: 'delta', channel: 'answer', delta: parsed.text };
      for (const [index, call] of (parsed.toolCalls ?? []).entries()) {
        yield {
          type: 'tool-call', index, id: call.id, name: call.name, argumentsDelta: call.arguments,
        };
      }
      yield { type: 'complete', usage: parsed.usage, finishReason: parsed.finishReason, providerContinuation: parsed.providerContinuation };
      return;
    }
    if (!response.body) throw new Error('模型流式响应没有可读取的正文');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const sse = contentType.includes('text/event-stream');
    let buffer = '';
    let eventData: string[] = [];
    let eventDataCharacters = 0;
    let emittedCharacters = 0;
    let hasAnswer = false;
    let hasReasoning = false;
    let emittedToolFragments = 0;
    let usage: AIGenerateResult['usage'];
    let finishReason: AIFinishReason | undefined;
    let completed = false;
    let responseBytes = 0;
    let providerReasoning = '';
    let hasProviderReasoning = false;
    let geminiState:GeminiResponseState|undefined;
    const embeddedReasoning = new EmbeddedReasoningStream();

    const parseData = (raw: string): AIGenerateStreamEvent[] => {
      const data = raw.trim();
      if (!data) return [];
      if (data === '[DONE]') {
        completed = true;
        return [];
      }
      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        throw new Error('模型流式响应包含无法解析的数据');
      }
      if(apiStyle==='gemini'){
        payload=normalizeGeminiJSONFunction(payload,jsonToolCompatibility);
        geminiState=mergeGeminiResponse(geminiState,inspectGeminiResponse(payload,geminiTokenUsage(isRecord(payload)&&isRecord(payload.usageMetadata)?payload.usageMetadata:undefined)));
        assertGeminiResponse(geminiState);
      }
      const parsed = parseStreamPayload(payload, apiStyle);
      if (parsed.providerReasoningDelta !== undefined) {
        hasProviderReasoning = true;
        providerReasoning += parsed.providerReasoningDelta;
        if (providerReasoning.length > 100_000) throw new Error('平台续轮状态超过长度限制');
      }
      if (parsed.usage) usage = apiStyle==='gemini'?geminiState?.usage:parsed.usage;
      if (parsed.finishReason) finishReason = parsed.finishReason;
      const rawDeltas: AIGenerateStreamEvent[] = [
        ...(parsed.reasoningDelta ? [{ type: 'delta' as const, channel: 'reasoning' as const, delta: parsed.reasoningDelta }] : []),
        ...(parsed.answerDelta ? [{ type: 'delta' as const, channel: 'answer' as const, delta: parsed.answerDelta }] : []),
        ...(parsed.toolCallDeltas ?? []).map((toolCall) => ({ type: 'tool-call' as const, ...toolCall })),
      ];
      const deltas: AIGenerateStreamEvent[] = rawDeltas.flatMap((event): AIGenerateStreamEvent[] => {
        if (event.type !== 'delta' || event.channel !== 'answer') return [event];
        return embeddedReasoning.push(event.delta).map((item): AIGenerateStreamEvent => ({
          type: 'delta', channel: item.channel, delta: item.delta,
        }));
      });
      if (deltas.length === 0) return [];
      emittedCharacters += deltas.reduce((total, item) => total +
        (item.type === 'delta' ? item.delta.length : 0), 0);
      emittedToolFragments += deltas.filter((item) => item.type === 'tool-call').length;
      hasAnswer ||= deltas.some(item=>item.type==='delta'&&item.channel==='answer'&&Boolean(item.delta.trim()));
      hasReasoning ||= deltas.some(item=>item.type==='delta'&&item.channel==='reasoning'&&Boolean(item.delta.trim()));
      if (emittedCharacters > 100_000) throw new Error('模型返回内容超过当前提案上限');
      return deltas;
    };

    const flushLine = (line: string): AIGenerateStreamEvent[] => {
      if (!sse) return parseData(line);
      if (line === '') {
        const events = parseData(eventData.join('\n'));
        eventData = [];
        eventDataCharacters = 0;
        return events;
      }
      if (line.startsWith('data:')) {
        const data = line.slice(5).trimStart();
        eventData.push(data);
        eventDataCharacters += data.length;
        if (eventDataCharacters > MAX_AI_SSE_EVENT_CHARACTERS) {
          throw new Error('模型流式响应的单个事件超过安全上限');
        }
      }
      return [];
    };

    try {
      while (!completed) {
        const chunk = await reader.read();
        if (chunk.done) break;
        responseBytes += chunk.value.byteLength;
        if (responseBytes > MAX_AI_RESPONSE_BYTES) throw new Error('模型响应体超过 8 MB 安全上限');
        buffer += decoder.decode(chunk.value, { stream: true });
        if (buffer.length > MAX_AI_STREAM_LINE_CHARACTERS && !buffer.includes('\n')) {
          throw new Error('模型流式响应的单行数据超过安全上限');
        }
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          const line = buffer.slice(0, newline).replace(/\r$/u, '');
          if (line.length > MAX_AI_STREAM_LINE_CHARACTERS) {
            throw new Error('模型流式响应的单行数据超过安全上限');
          }
          buffer = buffer.slice(newline + 1);
          for (const event of flushLine(line)) yield event;
          if (completed) break;
          newline = buffer.indexOf('\n');
        }
      }
      buffer += decoder.decode();
      if (buffer.length > MAX_AI_STREAM_LINE_CHARACTERS) {
        throw new Error('模型流式响应的单行数据超过安全上限');
      }
      if (!completed && buffer) {
        for (const event of flushLine(buffer.replace(/\r$/u, ''))) yield event;
      }
      if (!completed && sse && eventData.length > 0) {
        for (const event of parseData(eventData.join('\n'))) yield event;
      }
      const finalDeltas = embeddedReasoning.flush();
      emittedCharacters += finalDeltas.reduce((total, item) => total + item.delta.length, 0);
      hasAnswer ||= finalDeltas.some(item=>item.channel==='answer'&&Boolean(item.delta.trim()));
      hasReasoning ||= finalDeltas.some(item=>item.channel==='reasoning'&&Boolean(item.delta.trim()));
      if (emittedCharacters > 100_000) throw new Error('模型返回内容超过当前提案上限');
      for (const event of finalDeltas) yield event;
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    if(apiStyle==='gemini'&&!hasAnswer&&emittedToolFragments===0)throwGeminiResponseFault(geminiState??inspectGeminiResponse(undefined),hasReasoning);
    if (emittedCharacters === 0 && emittedToolFragments === 0) {
      throw new Error('模型返回了空内容');
    }
    if (!completed && !finishReason && emittedToolFragments > 0) throw new Error('模型工具调用流中断，未收到结束标记，未提交工具');
    if (!completed && !finishReason) finishReason = 'length';
    yield { type: 'complete', usage, finishReason,
      ...(hasProviderReasoning ? { providerContinuation: { version: 1 as const, reasoningContent: providerReasoning } } : {}) };
  } finally {
    release();
  }
}

async function assertResponseSize(response: Response): Promise<void> {
  const raw = response.headers.get('content-length');
  if (!raw) return;
  const length = Number(raw);
  if (Number.isFinite(length) && length > MAX_AI_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('模型响应体超过 8 MB 安全上限');
  }
}

export async function readLimitedJson(response: Response): Promise<unknown> {
  await assertResponseSize(response);
  if (!response.body) throw new Error('模型响应没有可读取的正文');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_AI_RESPONSE_BYTES) throw new Error('模型响应体超过 8 MB 安全上限');
      parts.push(decoder.decode(chunk.value, { stream: true }));
    }
    parts.push(decoder.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  try {
    return JSON.parse(parts.join('')) as unknown;
  } catch {
    throw new Error('模型响应不是有效的 JSON');
  }
}

function parseStreamPayload(
  payload: unknown,
  apiStyle: AIProviderPreferences['apiStyle'],
): {
  answerDelta?: string;
  reasoningDelta?: string;
  providerReasoningDelta?: string;
  toolCallDeltas?: Array<{
    index: number;
    id?: string;
    name?: string;
    argumentsDelta?: string;
  }>;
  usage?: AIGenerateResult['usage'];
  finishReason?: AIFinishReason;
} {
  if (!isRecord(payload)) throw new Error('模型流式响应格式不正确');
  const providerError = providerErrorMessage(payload);
  if (providerError) throw new Error(providerError);
  if (apiStyle === 'gemini') return parseGeminiStreamPayload(payload);
  const choice = Array.isArray(payload.choices) && isRecord(payload.choices[0])
    ? payload.choices[0]
    : undefined;
  const deltaRecord = choice && isRecord(choice.delta) ? choice.delta : undefined;
  const answerDelta = typeof deltaRecord?.content === 'string'
    ? deltaRecord.content
    : typeof choice?.text === 'string'
      ? choice.text
      : undefined;
  const reasoningDelta = typeof deltaRecord?.reasoning_content === 'string'
    ? deltaRecord.reasoning_content
    : typeof deltaRecord?.reasoning === 'string'
      ? deltaRecord.reasoning
      : undefined;
  const toolCallDeltas = readToolCallDeltas(deltaRecord?.tool_calls);
  const usage = providerTokenUsage(payload);
  return {
    answerDelta,
    reasoningDelta,
    providerReasoningDelta: typeof deltaRecord?.reasoning_content === 'string' ? deltaRecord.reasoning_content : undefined,
    ...(toolCallDeltas.length > 0 ? { toolCallDeltas } : {}),
    usage,
    finishReason: normalizeFinishReason(choice?.finish_reason),
  };
}

function providerErrorMessage(payload: unknown,limit=500): string | undefined {
  if (!isRecord(payload)) return undefined;
  const error = payload.error;
  if (typeof error === 'string' && error.trim()) return error.trim().slice(0, limit);
  if (!isRecord(error)) return undefined;
  const message = [error.message, error.detail, error.code]
    .find((value) => typeof value === 'string' && value.trim());
  return typeof message === 'string' ? message.trim().slice(0, limit) : undefined;
}

function readToolCalls(value: unknown): AIChatToolCall[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 16) throw new Error('模型单步返回超过16项工具记录，未执行任何调用');
  const calls: AIChatToolCall[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isRecord(item.function) ||
      typeof item.function.name !== 'string' || typeof item.function.arguments !== 'string') continue;
    const call = { id: item.id, name: item.function.name, arguments: item.function.arguments };
    if (isValidToolCall(call)) calls.push(call);
  }
  return calls;
}

function readToolCallDeltas(value: unknown): Array<{
  index: number;
  id?: string;
  name?: string;
  argumentsDelta?: string;
}> {
  if (!Array.isArray(value)) return [];
  const deltas: Array<{ index: number; id?: string; name?: string; argumentsDelta?: string }> = [];
  for (const item of value) {
    if (!isRecord(item) || !Number.isInteger(item.index) || Number(item.index) < 0) continue;
    if (Number(item.index) >= 16) throw new Error('模型单步返回超过16项工具记录，未执行任何调用');
    const fn = isRecord(item.function) ? item.function : undefined;
    const id = typeof item.id === 'string' && item.id.length <= 240 ? item.id : undefined;
    const name = typeof fn?.name === 'string' && fn.name.length <= 120 ? fn.name : undefined;
    const argumentsDelta = typeof fn?.arguments === 'string' && fn.arguments.length <= 8_000
      ? fn.arguments
      : undefined;
    if (id || name || argumentsDelta) deltas.push({ index: Number(item.index), id, name, argumentsDelta });
  }
  return deltas;
}

function parseGeminiStreamPayload(payload: Record<string, unknown>): {
  answerDelta?: string;
  reasoningDelta?: string;
  usage?: AIGenerateResult['usage'];
  finishReason?: AIFinishReason;
} {
  const usageRecord = isRecord(payload.usageMetadata) ? payload.usageMetadata : undefined;
  const candidate = Array.isArray(payload.candidates)
    ? payload.candidates.find(isRecord)
    : undefined;
  const content = geminiContent(payload);
  return {
    answerDelta: content.text || undefined,
    reasoningDelta: content.reasoning || undefined,
    usage: geminiTokenUsage(usageRecord),
    finishReason: normalizeFinishReason(candidate?.finishReason),
  };
}

function geminiTokenUsage(usage: Record<string, unknown> | undefined): AIGenerateResult['usage'] {
  if (!usage) return undefined;
  const input = tokenCount(usage.promptTokenCount), output = tokenCount(usage.candidatesTokenCount);
  return {
    inputTokens: input === undefined ? undefined : tokenCount(input + (tokenCount(usage.toolUsePromptTokenCount) ?? 0)),
    outputTokens: output === undefined ? undefined : tokenCount(output + (tokenCount(usage.thoughtsTokenCount) ?? 0)),
    ...(tokenCount(usage.thoughtsTokenCount) === undefined ? {} : { reasoningTokens: tokenCount(usage.thoughtsTokenCount) }),
    ...(tokenCount(usage.cachedContentTokenCount) === undefined ? {} : { cachedInputTokens: tokenCount(usage.cachedContentTokenCount) }),
  };
}

function normalizeFinishReason(value: unknown): AIFinishReason | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const normalized = value.trim().toLocaleLowerCase();
  if (normalized === 'stop' || normalized === 'end_turn') return 'stop';
  if (normalized === 'length' || normalized === 'max_tokens' || normalized === 'max_output_tokens') {
    return 'length';
  }
  if (normalized.includes('safety') || normalized.includes('content_filter') || normalized === 'recitation') {
    return 'content-filter';
  }
  if (normalized.includes('tool')) return 'tool-calls';
  return 'other';
}

function geminiContent(payload: unknown): { text: string; reasoning: string } {
  if (!isRecord(payload)) return { text: '', reasoning: '' };
  assertGeminiResponse(inspectGeminiResponse(payload,geminiTokenUsage(isRecord(payload.usageMetadata)?payload.usageMetadata:undefined)));
  const candidate = Array.isArray(payload.candidates)?payload.candidates.find(isRecord):undefined;
  if (!candidate || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) {
    return { text: '', reasoning: '' };
  }
  const parts = candidate.content.parts.filter(isRecord);
  return {
    text: parts.filter((part) => part.thought !== true).map((part) => typeof part.text === 'string' ? part.text : '').join(''),
    reasoning: parts.filter((part) => part.thought === true).map((part) => typeof part.text === 'string' ? part.text : '').join(''),
  };
}

function separateReasoning(text: string, explicitReasoning?: string): { text: string; reasoning: string } {
  let answer = text;
  const embedded: string[] = [];
  answer = answer.replace(/<(?:think|analysis)>([\s\S]*?)<\/(?:think|analysis)>/giu, (_match, body: string) => {
    if (body.trim()) embedded.push(body.trim());
    return '';
  });
  return {
    text: answer.trim(),
    reasoning: [explicitReasoning?.trim() ?? '', ...embedded].filter(Boolean).join('\n\n'),
  };
}

function readMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(isRecord).map((part) => {
    if (typeof part.text === 'string') return part.text;
    if (isRecord(part.text) && typeof part.text.value === 'string') return part.text.value;
    return '';
  }).join('');
}

function readReasoningText(message: Record<string, unknown>): string | undefined {
  const direct = [message.reasoning_content, message.reasoning]
    .find((value) => typeof value === 'string');
  if (typeof direct === 'string' && direct.trim()) return direct;
  if (!Array.isArray(message.reasoning_details)) return undefined;
  const text = message.reasoning_details.filter(isRecord).map((part) =>
    typeof part.text === 'string' ? part.text : typeof part.summary === 'string' ? part.summary : '').join('');
  return text || undefined;
}

function finalizeReasonedContent(content: { text: string; reasoning: string }): {
  text: string;
  reasoning: string;
} {
  const text = content.text.trim();
  const reasoning = content.reasoning.trim();
  return { text, reasoning };
}

/** Provider totals are cumulative snapshots; details are subsets, never added twice. */
export function providerTokenUsage(payload: unknown): AIGenerateResult['usage'] {
  if (!isRecord(payload)) return undefined;
  if (isRecord(payload.usageMetadata)) return geminiTokenUsage(payload.usageMetadata);
  if (!isRecord(payload.usage)) return undefined;
  const usage = payload.usage;
  const completion = isRecord(usage.completion_tokens_details) ? usage.completion_tokens_details : {};
  const prompt = isRecord(usage.prompt_tokens_details) ? usage.prompt_tokens_details : {};
  return { inputTokens: tokenCount(usage.prompt_tokens ?? usage.input_tokens), outputTokens: tokenCount(usage.completion_tokens ?? usage.output_tokens),
    ...(tokenCount(completion.reasoning_tokens) === undefined ? {} : { reasoningTokens: tokenCount(completion.reasoning_tokens) }),
    ...(tokenCount(usage.prompt_cache_hit_tokens ?? prompt.cached_tokens) === undefined ? {} : { cachedInputTokens: tokenCount(usage.prompt_cache_hit_tokens ?? prompt.cached_tokens) }),
    ...(tokenCount(usage.prompt_cache_miss_tokens) === undefined ? {} : { cacheMissInputTokens: tokenCount(usage.prompt_cache_miss_tokens) }),
  };
}

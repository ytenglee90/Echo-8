import { isRecord, type PluginContext } from '../../core/contracts.ts';
import type { AIChatMessage, AIChatToolCall, AIPreparedContext, AIToolDefinition } from '../../protocols/ai.ts';
import { admittedRoleCapabilities, allowsAutomationTool } from './role-access.ts';
import { workflowAutomationCapabilities } from './automation-capabilities.ts';
import { admittedCanvasRoleTools } from './role-canvas-tools.ts';
import { rankSkillCatalog } from './skill-selection.ts';
import { turnAssembly } from './turn-route.ts';

export const SKILL_DISCOVERY_PAGE_SIZE = 8;
export interface OnDemandTools {
  version?: 2;
  available: AIToolDefinition[];
  initial: Set<string>;
  loaded: Map<string, AIToolDefinition>;
  current?: Set<string>;
  configured?: boolean;
  catalogQueries?: Set<string>;
}

export const LIST_SKILLS_TOOL: AIToolDefinition = { type: 'function', function: {
  name: 'list_skills', description: '按名称或用途查询本轮已准入的其余技能目录，每页最多8项。仅返回名称、用途和修订；需要正文再load_skill，不扩大权限。',
  parameters: { type: 'object', additionalProperties: false, properties: {
    query: { type: 'string', maxLength: 200 }, cursor: { type: 'integer', minimum: 0, maximum: 128 },
  } },
} };

export function loadToolsDefinition(available: AIToolDefinition[], version: 1 | 2 = 1): AIToolDefinition {
  return { type: 'function', function: {
    name: 'load_tools', description: version === 2 ? '用names选择当前步骤工具并替换旧定义；不知名称时用query查目录。profile=full读取完整参数说明。加载不执行操作。' : '按需加载本轮已授权工具的参数定义，下一轮可调用；加载本身不执行操作，不增加权限。已提供的工具无需重复加载。',
    parameters: { type: 'object', additionalProperties: false, required: version === 2 ? ['version'] : ['names'], properties: {
      ...version === 2 ? { version: { type: 'integer', enum: [2] }, profile: { type: 'string', enum: ['compact', 'full'] }, query: { type: 'string', maxLength: 200 }, cursor: { type: 'integer', minimum: 0, maximum: 128 } } : {},
      names: { type: 'array', minItems: 1, maxItems: 4, uniqueItems: true,
        items: version === 2 ? { type: 'string', maxLength: 100 } : { type: 'string', enum: available.map(tool => tool.function.name) } },
    } },
  } };
}

/** Keep the complete accepted schema; omit prose documentation only. Full definitions remain discoverable. */
export function compactToolDefinition(tool: AIToolDefinition): AIToolDefinition {
  if (tool.function.name === 'read_collaboration') return { type: 'function', function: {
    name: tool.function.name, description: '读取真实流程修订、预算和分页概览；summary不含任务正文，需要完整配置用view=detail。',
    parameters: { type: 'object', additionalProperties: false, required: ['version'], properties: {
      version: { type: 'integer', enum: [2] }, cursor: { type: 'integer', minimum: 0 }, view: { type: 'string', enum: ['summary', 'detail'] },
    } },
  } };
  const maps = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas']);
  const arrays = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
  const schemas = new Set(['items', 'additionalItems', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames', 'unevaluatedItems', 'unevaluatedProperties']);
  const strip = (value: unknown): unknown => !isRecord(value) ? value : Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'description').map(([key, child]) => [key,
    maps.has(key) && isRecord(child) ? Object.fromEntries(Object.entries(child).map(([name, schema]) => [name, strip(schema)])) :
      arrays.has(key) && Array.isArray(child) ? child.map(strip) : schemas.has(key) ? Array.isArray(child) ? child.map(strip) : strip(child) : child,
  ]));
  return { ...tool, function: { ...tool.function, parameters: strip(tool.function.parameters) as Record<string, unknown> } };
}

export function stepToolDefinitions(state: OnDemandTools): AIToolDefinition[] {
  return [loadToolsDefinition(state.available, 2), ...[...state.current ?? state.initial].flatMap(name => {
    const tool = state.loaded.get(name) ?? state.available.find(tool => tool.function.name === name);
    return tool ? [state.loaded.has(name) ? tool : compactToolDefinition(tool)] : [];
  })];
}

export async function executeLoadTools(context: PluginContext, prepared: AIPreparedContext, call: AIChatToolCall, signal: AbortSignal): Promise<AIChatMessage> {
  if (call.arguments.length > 2000) throw new Error('工具加载参数过长');
  const input: unknown = JSON.parse(call.arguments), assembly = turnAssembly(prepared), state = assembly.onDemandTools;
  if (!state || !isRecord(input) || Object.keys(input).some(key => !['names', 'version', 'profile', 'query', 'cursor'].includes(key)) ||
    input.version !== undefined && input.version !== 2 || input.profile !== undefined && !['compact', 'full'].includes(String(input.profile)) ||
    input.version === 2 && state.version !== 2) throw new Error('只能加载本轮已准入的工具，每次1至4个');
  const querying = input.version === 2 && typeof input.query === 'string' && input.query.length <= 200 && input.names === undefined && input.profile === undefined;
  if (querying ? input.cursor !== undefined && (!Number.isSafeInteger(input.cursor) || Number(input.cursor) < 0 || Number(input.cursor) > 128) :
    input.query !== undefined || input.cursor !== undefined || !Array.isArray(input.names) || input.names.length < 1 || input.names.length > 4 ||
      new Set(input.names).size !== input.names.length || input.names.some(name => typeof name !== 'string' || !state.available.some(tool => tool.function.name === name))) throw new Error('只能加载本轮已准入的工具，每次1至4个；查询时仅提供query和可选cursor');
  const capabilities = workflowAutomationCapabilities(await admittedRoleCapabilities(context, prepared.agentOptions, signal, prepared.sessionId));
  signal.throwIfAborted();
  const canvas = admittedCanvasRoleTools(capabilities);
  const utilities = new Set(['load_skill', 'read_skill_resource', 'list_skills', 'update_task_plan', 'read_tool_result', 'run_skill_script', 'search_memory']);
  const admitted = state.available.filter(tool => utilities.has(tool.function.name) || allowsAutomationTool(capabilities, tool.function.name) || canvas.some(item => item.function.name === tool.function.name));
  if (querying) {
    const ranked = rankSkillCatalog(admitted.map(tool => ({ version: 1, id: tool.function.name, name: tool.function.name, description: tool.function.description, provider: 'local', revision: 1 })), String(input.query), []);
    const cursor = Number(input.cursor ?? 0), tools = ranked.slice(cursor, cursor + 8).map(tool => ({ name: tool.id, description: tool.description }));
    const signature = JSON.stringify([input.query, cursor, tools]);state.catalogQueries ??= new Set();const unchanged = state.catalogQueries.has(signature);state.catalogQueries.add(signature);
    return { role: 'tool', toolCallId: call.id, content: JSON.stringify({ version: 2, tools, cursor, total: ranked.length, unchanged, ...cursor + tools.length < ranked.length ? { nextCursor: cursor + tools.length } : {} }) };
  }
  const names = input.names as string[];
  if (names.some(name => !admitted.some(tool => tool.function.name === name))) throw new Error('工具权限已撤销，不能加载或执行');
  const added = names.filter(name => !state.initial.has(name) && !state.loaded.has(name));
  let changed = input.version === 2 && JSON.stringify([...state.current ?? []].sort()) !== JSON.stringify([...names].sort());
  for (const name of names) {
    const tool = state.available.find(tool => tool.function.name === name)!;
    const projected = input.version === 2 && input.profile !== 'full' ? compactToolDefinition(tool) : tool;
    changed ||= JSON.stringify(state.loaded.get(name) ?? (state.version === 2 ? compactToolDefinition(tool) : tool)) !== JSON.stringify(projected);
    state.loaded.set(name, projected);
  }
  if (state.version === 2) state.current = input.version === 2 ? new Set(names) : new Set([...state.current ?? [], ...names]);
  assembly.automationToolNames = [...new Set([...(assembly.automationToolNames ?? []), ...added])];
  return { role: 'tool', toolCallId: call.id, content: JSON.stringify({ version: input.version === 2 ? 2 : 1, loaded: input.names, unchanged: !added.length && !changed,
    note: '仅加载参数定义，尚未执行操作。下一轮按实际工具定义调用；所有者仍核对当前权限、修订和用户范围。' }) };
}

export function executeListSkills(prepared: AIPreparedContext, call: AIChatToolCall, signal: AbortSignal): AIChatMessage {
  signal.throwIfAborted();
  if (call.arguments.length > 2000) throw new Error('技能查询参数过长');
  const input: unknown = JSON.parse(call.arguments), state = turnAssembly(prepared).skills;
  if (!state?.discovery || !isRecord(input) || Object.keys(input).some(key => !['query', 'cursor'].includes(key)) ||
    input.query !== undefined && (typeof input.query !== 'string' || input.query.length > 200) ||
    input.cursor !== undefined && (!Number.isSafeInteger(input.cursor) || Number(input.cursor) < 0 || Number(input.cursor) > 128)) throw new Error('技能目录查询参数无效或本轮未提供发现入口');
  const query = String(input.query ?? ''), cursor = Number(input.cursor ?? 0);
  const ranked = query.trim() ? rankSkillCatalog(state.catalog, query, []) : state.catalog;
  const skills = ranked.slice(cursor, cursor + SKILL_DISCOVERY_PAGE_SIZE).map(({ id, name, description, revision }) => ({ id, name, description, revision }));
  const signature = JSON.stringify([query, cursor, skills]);
  state.catalogReads ??= new Set(); const unchanged = state.catalogReads.has(signature); state.catalogReads.add(signature);
  return { role: 'tool', toolCallId: call.id, content: JSON.stringify({ version: 1, skills, total: ranked.length, cursor,
    ...(cursor + skills.length < ranked.length ? { nextCursor: cursor + skills.length } : {}), unchanged,
    scope: '本轮目录快照；新安装的技能不进入当前任务。正文与资料须显式加载，来源权限保持原授权。' }).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e') };
}

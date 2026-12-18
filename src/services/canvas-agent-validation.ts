import { isRecord } from '../core/contracts.ts';
import type { CanvasAgentQuery,CanvasAgentSubmissionV2,CanvasRelativePlacement } from '../protocols/canvas-agent.ts';
import { parseCanvasControlPlan } from './canvas-control-validation.ts';

/** Shared JSON admission for tool callers and the canvas owner. */
export function parseCanvasAgentQuery(query: unknown): CanvasAgentQuery {
  if (!isRecord(query) || (query.mode !== 'state' && query.mode !== 'selection' && query.mode !== 'recent' && query.mode !== 'search' && query.mode !== 'all' && query.mode !== 'relations') ||
    Object.keys(query).some(key => !['mode', 'query', 'ids', 'cursor'].includes(key)) ||
    (query.query !== undefined && (typeof query.query !== 'string' || !query.query.trim() || query.query.length > 300)) ||
    (query.ids !== undefined && (!Array.isArray(query.ids) || query.ids.length > 12 || query.ids.some(id => typeof id !== 'string' || id.length > 200))) ||
    (query.cursor !== undefined && (!Number.isSafeInteger(query.cursor) || Number(query.cursor) < 0 || Number(query.cursor) > 1_000_000))) {
    throw new Error('画布查询参数无效');
  }
  return { mode: query.mode,
    ...(typeof query.query === 'string' ? { query: query.query } : {}),
    ...(Array.isArray(query.ids) ? { ids: query.ids.map(id => String(id)) } : {}),
    ...(typeof query.cursor === 'number' ? { cursor: query.cursor } : {}) };
}

export function parseCanvasAgentRead(value: unknown): { id: string; start?: number; length?: number } {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || value.id.length > 200 ||
    Object.keys(value).some(key => !['id', 'start', 'length'].includes(key)) ||
    value.start !== undefined && (typeof value.start !== 'number' || !Number.isSafeInteger(value.start) || value.start < 0) ||
    value.length !== undefined && (typeof value.length !== 'number' || !Number.isSafeInteger(value.length) || value.length < 1 || value.length > 8192)) {
    throw new Error('正文读取参数无效');
  }
  return { id: value.id, ...(typeof value.start === 'number' ? { start: value.start } : {}),
    ...(typeof value.length === 'number' ? { length: value.length } : {}) };
}

export function parseCanvasRelativePlacements(value: unknown): CanvasRelativePlacement[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20 || value.some(item => !isRecord(item) ||
    Object.keys(item).some(key => !['nodeId', 'anchorId', 'side', 'gap'].includes(key)) ||
    typeof item.nodeId !== 'string' || typeof item.anchorId !== 'string' || item.nodeId === item.anchorId ||
    !['above', 'below', 'left', 'right'].includes(String(item.side)) ||
    typeof item.gap !== 'number' || !Number.isFinite(item.gap) || item.gap < 0 || item.gap > 10_000)) {
    throw new Error('相对摆放参数无效，请提供两张已有卡片、方向与间距');
  }
  const moved = new Set(value.map(item => item.nodeId));
  if (moved.size !== value.length || value.some(item => moved.has(item.anchorId))) throw new Error('同一份计划的相对摆放需要固定且互不移动的参照卡片');
  return value;
}

export function parseCanvasAgentSubmission(value: unknown): CanvasAgentSubmissionV2 {
  if (!isRecord(value)) throw new Error('画布计划参数无效');
  const plan = parseCanvasControlPlan(JSON.stringify(value.plan));
  if (value.focusIds !== undefined && (!Array.isArray(value.focusIds) || value.focusIds.length > 80 ||
    value.focusIds.some(id => typeof id !== 'string' || !id || id.length > 200))) throw new Error('画布焦点参数无效');
  let setting: CanvasAgentSubmissionV2['setting'];
  if (value.setting !== undefined) {
    const input = value.setting;
    if (!isRecord(input)) throw new Error('画布外观参数无效');
    if (input.kind === 'theme' && (input.theme === 'light' || input.theme === 'dark')) setting = { kind: 'theme', theme: input.theme };
    else if (input.kind === 'background' && typeof input.color === 'string' && /^#[a-f\d]{6}$/iu.test(input.color)) setting = { kind: 'background', color: input.color };
    else throw new Error('画布外观参数无效');
  }
  return { plan, ...(Array.isArray(value.focusIds) ? { focusIds: value.focusIds } : {}), ...(setting ? { setting } : {}),
    ...(value.placements !== undefined ? { placements: parseCanvasRelativePlacements(value.placements) } : {}) };
}

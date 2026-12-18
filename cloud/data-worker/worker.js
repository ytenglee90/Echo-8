import { routeBookRequest } from './book-service.js';
import { maintenanceStatus, runMaintenance } from './maintenance.js';
import { BOOK_FORMAT } from './book-format.js';
import { readJsonBody } from './json-body.js';

const API_VERSION = 1;
const LEASE_MS = 90_000;
const MAX_JSON_BYTES = 12 * 1024 * 1024;
const D1_FREE_DATABASE_CAPACITY_BYTES = 500_000_000;

export default {
  async fetch(request, env, context) {
    if (env.DB?.withSession) env = { ...env, DB: env.DB.withSession('first-primary') };
    if (request.method === 'OPTIONS') return corsResponse(request, env, new Response(null, { status: 204 }));
    try {
      const url = new URL(request.url);
      if (url.pathname === '/v1/health') {
        return corsResponse(request, env, json({
          ok: true,
          apiVersion: API_VERSION,
          workerVersion: positiveInteger(env.DATA_WORKER_VERSION, 11),
          bookFormat: BOOK_FORMAT,
        }));
      }
      const identity = await authorize(request, env);
      let response;
      if (url.pathname === '/v2/maintenance' && request.method === 'POST') {
        response = json(await runMaintenance(env, true));
      } else if (url.pathname.startsWith('/v2/') || url.pathname === '/v3/assistant-preferences') {
        response = await routeBookRequest(request, env, url, identity, { readJson, requireProject, projectSummary, storageUsage });
      } else if (url.pathname === '/v1/storage' && request.method === 'GET') {
        response = await readStorageUsage(env);
      } else if (url.pathname === '/v1/projects' && request.method === 'GET') {
        response = await listProjects(env);
      } else if (url.pathname === '/v1/projects' && request.method === 'POST') {
        response = await createProject(request, env);
      } else {
        response = await routeProject(request, env, url, identity);
      }
      if (context?.waitUntil && response.ok && url.pathname !== '/v2/maintenance') {
        context.waitUntil(runMaintenance(env).catch(() => undefined));
      }
      return corsResponse(request, env, response);
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      const message = status >= 500 && status !== 507 ? '数据服务暂时不可用' : String(error?.message || error);
      if (status >= 500) console.error('echo8-data-worker', error);
      return corsResponse(request, env, json({ error: message, ...(error?.code ? { code: error.code } : {}) }, status));
    }
  },
  async scheduled(_event, env, context) {
    if (env.DB?.withSession) env = { ...env, DB: env.DB.withSession('first-primary') };
    context.waitUntil(runMaintenance(env, true));
  },
};


function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

async function readStorageUsage(env) {
  const result = await env.DB.prepare('SELECT 1 AS echo8_storage_probe').all();
  return json({ storage: storageUsage(env, result), maintenance: await maintenanceStatus(env) });
}

function storageUsage(env, result) {
  const storageMode = 'd1';
  const usedBytes = nonNegativeInteger(result?.meta?.size_after, 0);
  const capacityBytes = positiveInteger(env.D1_CAPACITY_BYTES, D1_FREE_DATABASE_CAPACITY_BYTES);
  return {
    storageMode,
    usedBytes,
    capacityBytes,
    remainingBytes: Math.max(0, capacityBytes - usedBytes),
    quotaBasis: 'd1-free-database-limit',
    measuredAt: Date.now(),
  };
}

function nonNegativeInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

async function routeProject(request, env, url, identity) {
  const match = /^\/v1\/projects\/([a-zA-Z0-9:_-]{6,160})(?:\/(bootstrap|changes|lease|chunks|sync))?$/.exec(url.pathname);
  if (!match) throw httpError(404, '接口不存在');
  const projectId = match[1];
  const action = match[2];
  if (!action && request.method === 'PATCH') return renameProject(projectId,request,env);
  if (!action && request.method === 'DELETE') return deleteProject(projectId,env);
  if (['bootstrap', 'changes', 'chunks', 'sync'].includes(action)) throw httpError(410, '旧云端书籍接口已退役');
  if (action === 'lease' && request.method === 'POST') return acquireLease(projectId, request, env, identity);
  if (action === 'lease' && request.method === 'DELETE') return releaseLease(projectId, request, env, identity);
  throw httpError(405, '不支持的操作');
}

async function listProjects(env) {
  const result = await env.DB.prepare(
    'SELECT id, name, created_at, updated_at, head_revision FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200',
  ).all();
  return json({ projects: (result.results || []).map(projectSummary) });
}

async function createProject(request, env) {
  const body = await readJson(request);
  const id = validId(body.id) ? body.id : `project-${crypto.randomUUID()}`;
  const name = cleanName(body.name);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO projects(id, name, created_at, updated_at, head_revision) VALUES (?, ?, ?, ?, 0)',
  ).bind(id, name, now, now).run();
  return json({ project: { id, name, createdAt: now, updatedAt: now, headRevision: 0 } }, 201);
}

async function acquireLease(projectId, request, env, identity) {
  await requireProject(projectId, env);
  const body = await readJson(request);
  const deviceId = requireDeviceId(body.deviceId);
  const now = Date.now();
  const existing = await env.DB.prepare(
    'SELECT lease_id, device_id, expires_at FROM leases WHERE project_id = ?',
  ).bind(projectId).first();
  if (existing && Number(existing.expires_at) > now && existing.device_id !== deviceId && body.takeover !== true) {
    return json({
      error: '此书籍正在另一台设备上编辑',
      lease: { id: existing.lease_id, deviceId: existing.device_id, expiresAt: Number(existing.expires_at), owned: false },
    }, 409);
  }
  const leaseId = existing?.device_id === deviceId && Number(existing.expires_at) > now
    ? existing.lease_id
    : `lease-${crypto.randomUUID()}`;
  const expiresAt = now + LEASE_MS;
  await env.DB.prepare(
    `INSERT INTO leases(project_id, lease_id, device_id, expires_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(project_id) DO UPDATE SET lease_id=excluded.lease_id, device_id=excluded.device_id,
       expires_at=excluded.expires_at, updated_at=excluded.updated_at`,
  ).bind(projectId, leaseId, deviceId, expiresAt, now).run();
  return json({ lease: { id: leaseId, deviceId, expiresAt, owned: true }, subject: identity.sub });
}

async function releaseLease(projectId, request, env) {
  const body = await readJson(request);
  const deviceId = requireDeviceId(body.deviceId);
  const leaseId = String(body.leaseId || '');
  await env.DB.prepare('DELETE FROM leases WHERE project_id = ? AND lease_id = ? AND device_id = ?')
    .bind(projectId, leaseId, deviceId).run();
  return json({ released: true });
}

async function requireProject(projectId, env) {
  const project = await env.DB.prepare(
    `SELECT id, name, created_at, updated_at, head_revision
     FROM projects WHERE id = ? AND deleted_at IS NULL`,
  ).bind(projectId).first();
  if (!project) throw httpError(404, '书籍不存在');
  return project;
}

async function authorize(request, env) {
  const value = request.headers.get('authorization') || '';
  if (!value.startsWith('Bearer ')) throw httpError(401, '缺少访问令牌');
  const token = value.slice(7);
  const parts = token.split('.');
  if (parts.length !== 3) throw httpError(401, '访问令牌无效');
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = JSON.parse(decodeBase64Url(encodedHeader));
  const payload = JSON.parse(decodeBase64Url(encodedPayload));
  if (header.alg !== 'HS256' || header.typ !== 'JWT') throw httpError(401, '访问令牌算法无效');
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.DATA_SIGNING_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'],
  );
  const valid = await crypto.subtle.verify(
    'HMAC', key, base64UrlBytes(encodedSignature), new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
  );
  const now = Math.floor(Date.now() / 1000);
  if (!valid || payload.iss !== 'echo8-control' || payload.aud !== env.INSTALLATION_ID ||
    !Number.isFinite(payload.exp) || payload.exp <= now || !payload.sub || !Array.isArray(payload.scope) ||
    !payload.scope.includes(request.method === 'GET' ? 'projects:read' : 'projects:write')) {
    throw httpError(401, '访问令牌已经失效');
  }
  return payload;
}

function corsResponse(request, env, response) {
  const origin = request.headers.get('origin');
  const allowed = String(env.ALLOWED_ORIGIN || '').replace(/\/$/, '');
  if (origin && origin.replace(/\/$/, '') === allowed) {
    response.headers.set('access-control-allow-origin', origin);
    response.headers.set('vary', 'Origin');
    response.headers.set('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    response.headers.set('access-control-allow-headers', 'authorization,content-type');
    response.headers.set('access-control-max-age', '86400');
  }
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('cache-control', 'no-store');
  return response;
}

async function readJson(request) {
  return readJsonBody(request, MAX_JSON_BYTES);
}

function projectSummary(row) {
  return {
    id: row.id,
    name: row.name,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    headRevision: Number(row.head_revision),
  };
}

function cleanName(value) {
  const text = typeof value === 'string' ? value.trim().slice(0, 120) : '';
  return text || '未命名书籍';
}

function requireDeviceId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9:_-]{6,160}$/.test(value)) throw httpError(400, '设备编号无效');
  return value;
}

function validId(value) { return typeof value === 'string' && /^[a-zA-Z0-9:_-]{6,160}$/.test(value); }
function httpError(status, message) { const error = new Error(message); error.status = status; return error; }
function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
function decodeBase64Url(value) { return new TextDecoder().decode(base64UrlBytes(value)); }
function base64UrlBytes(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function renameProject(projectId, request, env) {
  const current = await requireProject(projectId, env);
  const body = await readJson(request);
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!name) throw httpError(400, '书籍名称不能为空');
  if (name === current.name) return json({ project: projectSummary(current) });
  const now = Date.now();
  await env.DB.prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?')
    .bind(name, now, projectId).run();
  return json({
    project: projectSummary({ ...current, name, updated_at: now }),
  });
}

async function deleteProject(projectId, env) {
  const now = Date.now();
  await requireProject(projectId, env);
  await env.DB.prepare('UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?')
    .bind(now, now, projectId).run();
  return json({ deleted: true });
}

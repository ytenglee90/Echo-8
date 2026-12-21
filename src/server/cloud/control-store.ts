import { CONTROL_SCHEMA_STATEMENTS, CONTROL_SCHEMA_VERSION } from '../../../cloud/control/schema.js';
import type { CloudAccountSummary,CloudInstallationSummary } from '../../cloud/contracts.ts';


const initialized = new WeakSet<D1Database>();
const initializing = new WeakMap<D1Database, Promise<void>>();
const INSTALLATION_LEASE_MS = 10 * 60_000;

export class InstallationConflictError extends Error {}

export interface StoredOAuthGrant {
  userId: string;
  tokenEncrypted: string;
  accounts: CloudAccountSummary[];
  expiresAt?: number;
}

export interface StoredInstallation extends Omit<CloudInstallationSummary, 'latestWorkerVersion' | 'upgradeAvailable'> {
  userId: string;
  workerName: string;
  d1DatabaseId?: string;
  signingSecretEncrypted: string;
  /** Deployment ownership; never exposed in public installation summaries. */
  provisionToken?: string;
}

export async function ensureControlSchema(db: D1Database): Promise<void> {
  if (initialized.has(db)) return;
  const pending = initializing.get(db);
  if (pending) return pending;
  const operation = initializeControlSchema(db);
  initializing.set(db, operation);
  try { await operation; } finally { initializing.delete(db); }
}

async function initializeControlSchema(db:D1Database):Promise<void> {
  const table=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").first<{name:string}>();
  if(table){
    const current=await db.prepare('SELECT MAX(version) AS version FROM schema_migrations').first<{version:number}>();
    if(current?.version!==CONTROL_SCHEMA_VERSION)throw new Error('控制库不是当前架构版本，未执行兼容迁移');
  }
  await db.batch(CONTROL_SCHEMA_STATEMENTS.map(sql=>db.prepare(sql)));
  initialized.add(db);
}

export async function upsertUser(
  db: D1Database,
  user: { id: string; email?: string; name?: string },
): Promise<void> {
  await ensureControlSchema(db);
  const now = Date.now();
  await db.prepare(
    `INSERT INTO users(id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email=excluded.email, name=excluded.name, updated_at=excluded.updated_at`,
  ).bind(user.id, user.email ?? null, user.name ?? null, now, now).run();
}

export async function readUser(db: D1Database, userId: string): Promise<{ id: string; email?: string; name?: string } | undefined> {
  await ensureControlSchema(db);
  const row = await db.prepare('SELECT id, email, name FROM users WHERE id = ?').bind(userId).first<{
    id: string; email: string | null; name: string | null;
  }>();
  return row ? { id: row.id, email: row.email ?? undefined, name: row.name ?? undefined } : undefined;
}

export async function writeOAuthGrant(db: D1Database, grant: StoredOAuthGrant): Promise<void> {
  await ensureControlSchema(db);
  await db.prepare(
    `INSERT INTO oauth_grants(user_id, token_encrypted, accounts_json, expires_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_encrypted=excluded.token_encrypted,
       accounts_json=excluded.accounts_json, expires_at=excluded.expires_at, updated_at=excluded.updated_at`,
  ).bind(grant.userId, grant.tokenEncrypted, JSON.stringify(grant.accounts), grant.expiresAt ?? null, Date.now()).run();
}

export async function readOAuthGrant(db: D1Database, userId: string): Promise<StoredOAuthGrant | undefined> {
  await ensureControlSchema(db);
  const row = await db.prepare(
    'SELECT user_id, token_encrypted, accounts_json, expires_at FROM oauth_grants WHERE user_id = ?',
  ).bind(userId).first<{ user_id: string; token_encrypted: string; accounts_json: string; expires_at: number | null }>();
  if (!row) return undefined;
  return {
    userId: row.user_id,
    tokenEncrypted: row.token_encrypted,
    accounts: JSON.parse(row.accounts_json) as CloudAccountSummary[],
    expiresAt: row.expires_at ?? undefined,
  };
}

export async function listInstallations(db: D1Database, userId: string): Promise<StoredInstallation[]> {
  await ensureControlSchema(db);
  const result = await db.prepare(
    `SELECT id, user_id, account_id, account_name, worker_name, worker_url, d1_database_id,
      worker_version, signing_secret_encrypted, status, error
     FROM installations WHERE user_id = ? ORDER BY updated_at DESC`,
  ).bind(userId).all<Record<string, string | number | null>>();
  return (result.results ?? []).map(installationFromRow);
}

export async function readInstallation(db: D1Database, userId: string, id: string): Promise<StoredInstallation | undefined> {
  await ensureControlSchema(db);
  const row = await db.prepare(
    `SELECT id, user_id, account_id, account_name, worker_name, worker_url, d1_database_id,
      worker_version, signing_secret_encrypted, status, error
     FROM installations WHERE user_id = ? AND id = ?`,
  ).bind(userId, id).first<Record<string, string | number | null>>();
  return row ? installationFromRow(row) : undefined;
}

export async function writeInstallation(db: D1Database, value: StoredInstallation): Promise<void> {
  await ensureControlSchema(db);
  const now = Date.now();
  const result = await db.prepare(
    `INSERT INTO installations(id, user_id, account_id, account_name, worker_name, worker_url, d1_database_id,
      worker_version, signing_secret_encrypted, status, error, created_at, updated_at,
      provision_token, provision_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, account_id) DO UPDATE SET worker_name=excluded.worker_name,
       worker_url=excluded.worker_url, d1_database_id=excluded.d1_database_id,
       worker_version=excluded.worker_version,
       signing_secret_encrypted=excluded.signing_secret_encrypted,
       status=excluded.status, error=excluded.error, updated_at=excluded.updated_at,
       provision_token=CASE WHEN excluded.status='provisioning' THEN excluded.provision_token ELSE NULL END,
       provision_expires_at=CASE WHEN excluded.status='provisioning' THEN excluded.provision_expires_at ELSE NULL END
     WHERE installations.id=excluded.id AND
       ((installations.provision_token IS NULL AND excluded.provision_token IS NULL) OR
        (installations.provision_token=excluded.provision_token AND installations.provision_expires_at > ?))`,
  ).bind(
    value.id, value.userId, value.accountId, value.accountName, value.workerName,
    value.workerUrl || null, value.d1DatabaseId ?? null, value.workerVersion, value.signingSecretEncrypted, value.status, value.error ?? null, now, now,
    value.provisionToken ?? null, value.provisionToken ? now + INSTALLATION_LEASE_MS : null, now,
  ).run();
  if (result.meta.changes !== 1) throw new InstallationConflictError('安装所有权已变化，请刷新后重试');
}

/** Atomic across isolates; an account's installation identity never changes. */
export async function claimInstallation(
  db: D1Database,
  value: StoredInstallation,
  upgrade = false,
  now = Date.now(),
): Promise<StoredInstallation | undefined> {
  await ensureControlSchema(db);
  const provisionToken = crypto.randomUUID();
  const row = await db.prepare(
    `INSERT INTO installations(id, user_id, account_id, account_name, worker_name, worker_url, d1_database_id,
      worker_version, signing_secret_encrypted, status, created_at, updated_at,
      provision_token, provision_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'provisioning', ?, ?, ?, ?)
     ON CONFLICT(user_id, account_id) DO UPDATE SET status='provisioning', error=NULL,
       provision_token=excluded.provision_token, provision_expires_at=excluded.provision_expires_at,
       updated_at=excluded.updated_at
     WHERE installations.id=excluded.id AND installations.worker_version=excluded.worker_version
       AND (installations.provision_token IS NULL OR installations.provision_expires_at <= ?)
       AND (?=1 OR installations.status != 'ready')
     RETURNING id, user_id, account_id, account_name, worker_name, worker_url, d1_database_id,
       worker_version, signing_secret_encrypted, status, error`,
  ).bind(value.id, value.userId, value.accountId, value.accountName, value.workerName, value.workerUrl || null,
    value.d1DatabaseId ?? null, value.workerVersion, value.signingSecretEncrypted,
    now, now, provisionToken, now + INSTALLATION_LEASE_MS, now, upgrade ? 1 : 0).first<Record<string, string | number | null>>();
  return row ? { ...installationFromRow(row), provisionToken } : undefined;
}

function installationFromRow(row: Record<string, string | number | null>): StoredInstallation {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    accountId: String(row.account_id),
    accountName: String(row.account_name),
    workerName: String(row.worker_name),
    workerUrl: String(row.worker_url ?? ''),
    d1DatabaseId: optionalText(row.d1_database_id),
    workerVersion: nonNegativeInteger(row.worker_version, 1),
    signingSecretEncrypted: String(row.signing_secret_encrypted),
    status: String(row.status) as StoredInstallation['status'],
    error: optionalText(row.error),
  };
}

function optionalText(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value);
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

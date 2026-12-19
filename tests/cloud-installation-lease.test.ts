import assert from 'node:assert/strict';
import test from 'node:test';
import {
claimInstallation,ensureControlSchema,InstallationConflictError,readInstallation,upsertUser,
writeInstallation,type StoredInstallation
} from '../src/server/cloud/control-store.ts';
import { SQLiteD1 } from './helpers/d1.ts';

async function harness() {
  const storage = new SQLiteD1(new URL('../cloud/control/schema.sql', import.meta.url));
  const db = storage as unknown as D1Database;
  await upsertUser(db, { id: 'test-user' });
  const candidate = (id: string): StoredInstallation => ({ id, userId: 'test-user', accountId: 'test-account',
    accountName: '测试', workerName: 'worker-' + id, workerUrl: '', workerVersion: 0,
    signingSecretEncrypted: 'opaque-test-value', status: 'provisioning' });
  return { db, storage, candidate };
}

test('simultaneous first installation claims keep one account identity and reject mismatched upserts', async () => {
  const { db, storage, candidate } = await harness();
  try {
    const claims = await Promise.all([claimInstallation(db, candidate('installation-a')), claimInstallation(db, candidate('installation-b'))]);
    assert.equal(claims.filter(Boolean).length, 1);
    const winner = claims.find(Boolean)!;
    const loser = candidate(winner.id === 'installation-a' ? 'installation-b' : 'installation-a');
    await assert.rejects(writeInstallation(db, loser), InstallationConflictError);
    await writeInstallation(db, { ...winner, status: 'ready', workerVersion: 11 });
    const saved = await readInstallation(db, 'test-user', winner.id);
    assert.equal(saved?.workerName, winner.workerName);
    assert.equal(saved?.signingSecretEncrypted, winner.signingSecretEncrypted);
    assert.equal(await readInstallation(db, 'test-user', loser.id), undefined);
    await assert.rejects(writeInstallation(db, winner), InstallationConflictError);
  } finally { storage.sqlite.close(); }
});

test('expired deployment claims can recover, while replaced attempts cannot publish progress or completion', async () => {
  const { db, storage, candidate } = await harness();
  try {
    const old = (await claimInstallation(db, candidate('installation-a'), false, Date.now() - 20 * 60_000))!;
    const next = (await claimInstallation(db, candidate('installation-a')))!;
    assert.ok(next); assert.notEqual(next.provisionToken, old.provisionToken);
    for (const status of ['provisioning', 'ready', 'error'] as const) {
      await assert.rejects(writeInstallation(db, { ...old, status }), InstallationConflictError);
    }
    await writeInstallation(db, { ...next, d1DatabaseId: 'created-resource' });
    await writeInstallation(db, { ...next, d1DatabaseId: 'created-resource', status: 'ready', workerVersion: 9 });
    const stored = (await readInstallation(db, 'test-user', next.id))!;
    const upgrade = (await claimInstallation(db, stored, true))!;
    assert.ok(upgrade);
    assert.equal(await claimInstallation(db, stored, true), undefined);
    await writeInstallation(db, { ...upgrade, status: 'ready', workerVersion: 11 });
    assert.equal(await claimInstallation(db, stored, true), undefined, 'stale version cannot reacquire a completed upgrade');
  } finally { storage.sqlite.close(); }
});

test('retired control schemas are rejected without changing their installation rows',async()=>{
  const {db,storage,candidate}=await harness();
  try {
    await writeInstallation(db,{...candidate('current-installation'),status:'ready',workerVersion:11});
    storage.sqlite.exec('UPDATE schema_migrations SET version=3');
    const before=storage.sqlite.prepare('SELECT * FROM installations').all();
    const binding={prepare:storage.prepare.bind(storage),batch:storage.batch.bind(storage)} as unknown as D1Database;
    await assert.rejects(ensureControlSchema(binding),/不是当前架构版本/u);
    assert.deepEqual(storage.sqlite.prepare('SELECT * FROM installations').all(),before);
    assert.equal(storage.sqlite.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()!.version,3);
  }finally{storage.sqlite.close();}
});

test('retry claims return current resources and retain an unfinished deployment version of zero', async () => {
  const { db, storage, candidate } = await harness();
  try {
    const first = (await claimInstallation(db, candidate('installation-a')))!;
    const stale = (await readInstallation(db, 'test-user', first.id))!;
    assert.equal(stale.workerVersion, 0);
    await writeInstallation(db, { ...first, d1DatabaseId: 'already-created-db', status: 'error' });
    const retry = (await claimInstallation(db, { ...stale, workerName: 'stale-name', signingSecretEncrypted: 'stale-secret' }))!;
    assert.ok(retry);
    assert.equal(retry.workerVersion, 0);
    assert.equal(retry.d1DatabaseId, 'already-created-db');
    assert.equal(retry.workerName, first.workerName);
    assert.equal(retry.signingSecretEncrypted, first.signingSecretEncrypted);
    await writeInstallation(db, { ...retry, status: 'ready', workerVersion: 11 });
    assert.equal((await readInstallation(db, 'test-user', first.id))?.d1DatabaseId, 'already-created-db');
  } finally { storage.sqlite.close(); }
});

test('two isolates initialize the current control schema atomically without duplicate fields or version markers',async()=>{
  const storage=new SQLiteD1(new URL('../cloud/control/schema.sql',import.meta.url));
  try {
    storage.sqlite.exec('DROP TABLE installations; DROP TABLE oauth_grants; DROP TABLE users; DROP TABLE schema_migrations');
    let batchTail:Promise<unknown>=Promise.resolve();
    const batch=(statements:Parameters<SQLiteD1['batch']>[0])=>{const next=batchTail.then(()=>storage.batch(statements));batchTail=next.catch(()=>undefined);return next;};
    const bindings=[0,1].map(()=>({prepare:storage.prepare.bind(storage),batch}) as unknown as D1Database);
    await Promise.all(bindings.map(ensureControlSchema));
    const columns=storage.sqlite.prepare('PRAGMA table_info(installations)').all() as {name:string}[];
    for(const name of ['worker_version','provision_token','provision_expires_at'])assert.equal(columns.filter(column=>column.name===name).length,1);
    assert.equal(storage.sqlite.prepare('SELECT COUNT(*) AS total FROM schema_migrations').get()!.total,1);
    assert.equal(storage.sqlite.prepare('SELECT version FROM schema_migrations').get()!.version,4);
  }finally{storage.sqlite.close();}
});

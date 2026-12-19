import assert from 'node:assert/strict';
import test from 'node:test';
import dataWorker from '../cloud/data-worker/worker.js';
import { CLOUD_DATA_WORKER_VERSION, cloudDataWorkerUpgradeAvailable } from '../src/cloud/contracts.ts';

import { decryptJson, encryptJson, signCompactJson, signDataToken, verifyCompactJson } from '../src/server/cloud/crypto.ts';

test('cloud control cryptography signs sessions, encrypts grants and issues installation-scoped tokens', async () => {
  const secret = 'test-secret-that-is-long-enough-for-a-local-contract-test';
  const signed = await signCompactJson({ sub: 'user-1', exp: 42 }, secret);
  assert.deepEqual(await verifyCompactJson(signed, secret), { sub: 'user-1', exp: 42 });
  assert.equal(await verifyCompactJson(signed, `${secret}-wrong`), undefined);

  const encrypted = await encryptJson({ accessToken: 'not-logged', refreshToken: 'also-not-logged' }, secret);
  assert.doesNotMatch(encrypted, /not-logged/u);
  assert.deepEqual(await decryptJson(encrypted, secret), {
    accessToken: 'not-logged', refreshToken: 'also-not-logged',
  });

  const token = await signDataToken({
    sub: 'user-1', aud: 'installation-1', installationId: 'installation-1', scope: ['projects:read'],
  }, secret, 60);
  const payload = JSON.parse(Buffer.from(token.token.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  assert.equal(payload.iss, 'echo8-control');
  assert.equal(payload.aud, 'installation-1');
  assert.equal(payload.sub, 'user-1');
  assert.equal(token.expiresAt > Date.now(), true);
});

test('cloud data Worker release detection upgrades older installs without downgrading newer ones', () => {
  assert.equal(CLOUD_DATA_WORKER_VERSION, 11);
  assert.equal(cloudDataWorkerUpgradeAvailable(9), true);
  assert.equal(cloudDataWorkerUpgradeAvailable(7), true);
  assert.equal(cloudDataWorkerUpgradeAvailable(1), true);
  assert.equal(cloudDataWorkerUpgradeAvailable(CLOUD_DATA_WORKER_VERSION), false);
  assert.equal(cloudDataWorkerUpgradeAvailable(CLOUD_DATA_WORKER_VERSION + 1), false);
  assert.equal(cloudDataWorkerUpgradeAvailable(0), false);
});

test('user data Worker exposes only health without a token and enforces the configured browser origin', async () => {
  const env = mockDataEnv();
  const health = await dataWorker.fetch(new Request('https://data.example/v1/health', {
    headers: { origin: 'https://canvas.example' },
  }), env);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'https://canvas.example');
  assert.deepEqual(await health.json(), { ok: true, apiVersion: 1, workerVersion: CLOUD_DATA_WORKER_VERSION, bookFormat: 3 });

  const preflight = await dataWorker.fetch(new Request('https://data.example/v1/projects/project-123456', {
    method: 'OPTIONS',
    headers: { origin: 'https://canvas.example' },
  }), env);
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /PATCH/u);
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /DELETE/u);

  const unauthorized = await dataWorker.fetch(new Request('https://data.example/v1/projects', {
    headers: { origin: 'https://canvas.example' },
  }), env);
  assert.equal(unauthorized.status, 401);

  const signed = await signDataToken({
    sub: 'user-1', aud: 'installation-1', installationId: 'installation-1', scope: ['projects:read'],
  }, env.DATA_SIGNING_SECRET, 60);
  const authorized = await dataWorker.fetch(new Request('https://data.example/v1/projects', {
    headers: { origin: 'https://canvas.example', authorization: `Bearer ${signed.token}` },
  }), env);
  assert.equal(authorized.status, 200);
  assert.deepEqual(await authorized.json(), { projects: [] });

  const foreignOrigin = await dataWorker.fetch(new Request('https://data.example/v1/health', {
    headers: { origin: 'https://attacker.example' },
  }), env);
  assert.equal(foreignOrigin.headers.get('access-control-allow-origin'), null);
});

function mockDataEnv() {
  return {
    INSTALLATION_ID: 'installation-1',
    DATA_WORKER_VERSION: String(CLOUD_DATA_WORKER_VERSION),
    DATA_SIGNING_SECRET: 'data-worker-contract-secret',
    ALLOWED_ORIGIN: 'https://canvas.example',
    DB: {
      prepare() {
        const statement = {
          bind() { return statement; },
          async all() { return { results: [] }; },
          async first() { return null; },
          async run() { return { success: true }; },
        };
        return statement;
      },
      async batch() { return []; },
    },
    BUCKET: {
      async get() { return null; },
      async put() { return undefined; },
    },
  };
}

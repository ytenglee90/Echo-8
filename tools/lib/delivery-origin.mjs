import assert from 'node:assert/strict';
import fs from 'node:fs';
import { environmentIdentity, sha256, validateReceipt } from './delivery-evidence.mjs';

/** GitHub metadata is obtained from its API, never from the downloaded receipt. */
export function validateOrigin({ run, artifact, receipt, repo, tree }) {
  const local = environmentIdentity();
  validateReceipt(receipt, { tree, environment: { ...local, platform: 'linux', arch: 'x64', node: 'v22.13.0' } });
  assert.equal(run.status, 'completed'); assert.equal(run.conclusion, 'success');
  assert.equal(run.name, 'verify'); assert.equal(run.path, '.github/workflows/verify.yml');
  assert.equal(run.repository.full_name, repo); assert.equal(run.head_repository.full_name, repo);
  assert.ok(run.event === 'pull_request' || ['push', 'workflow_dispatch'].includes(run.event) && run.head_branch === 'main', 'Untrusted verification trigger');
  assert.equal(receipt.repo, repo); assert.equal(receipt.runId, run.id); assert.equal(receipt.attempt, run.run_attempt);
  assert.equal(receipt.head, run.head_sha); assert.equal(artifact.workflow_run.id, run.id);
  assert.equal(artifact.workflow_run.head_sha, run.head_sha);
  assert.equal(artifact.name, `verified-delivery-${run.id}-${run.run_attempt}`);
  assert.equal(artifact.expired, false); assert.ok(Date.parse(artifact.expires_at) > Date.now());
  assert.equal(receipt.workflowSha256, sha256(fs.readFileSync('.github/workflows/verify.yml')), 'Verification workflow changed');
}

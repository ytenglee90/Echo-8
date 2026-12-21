import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256, validateBundle } from './delivery-evidence.mjs';
import { validateOrigin } from './delivery-origin.mjs';

export async function downloadArtifact(client, repo, artifact, destination) {
  assert.equal(artifact.expired, false, 'Delivery artifact expired');
  assert.match(artifact.digest, /^sha256:[a-f0-9]{64}$/u, 'Missing GitHub artifact digest');
  const bytes = await client.download(`/repos/${repo}/actions/artifacts/${artifact.id}/zip`);
  assert.equal('sha256:' + sha256(bytes), artifact.digest, 'GitHub archive digest mismatch');
  fs.mkdirSync('test-results', { recursive: true });
  const archive = path.join(fs.mkdtempSync('test-results/delivery-download-'), 'bundle.zip'); fs.writeFileSync(archive, bytes);
  execFileSync(process.env.ECHO8_PYTHON || 'python', ['tools/extract-delivery.py', archive, destination], { stdio: 'pipe', windowsHide: true });
}
export async function downloadBundle(client, repo, run, artifact, tree, destination) {
  await downloadArtifact(client, repo, artifact, destination);
  const result = validateBundle(destination, tree);
  validateOrigin({ run, artifact, receipt: result.receipt, repo, tree }); return result;
}

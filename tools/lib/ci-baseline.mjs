import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { downloadArtifact, downloadBundle } from './delivery-download.mjs';
import { git, readJson, sha256, workflowIdentity } from './delivery-evidence.mjs';

/** Only successful main or ancestor heads of this same-repository PR can supply evidence. */
export async function findVerificationBaseline(client, { repo, head, pull, maxAge, inputs }) {
  const base = `/repos/${repo}`;
  const { workflow_runs: runs } = await client.api(`${base}/actions/workflows/verify.yml/runs?status=success&per_page=20`);
  const rejected = [];
  for (const run of runs.slice(0, 8)) {
    try {
      assert.equal(run.status, 'completed'); assert.equal(run.conclusion, 'success');
      assert.equal(run.repository.full_name, repo); assert.equal(run.head_repository.full_name, repo);
      assert.equal(run.path, '.github/workflows/verify.yml');
      assert.ok(['push', 'workflow_dispatch'].includes(run.event) && run.head_branch === 'main' ||
        run.event === 'pull_request' && pull && run.head_branch === pull.head.ref && pull.head.repo.full_name === repo);
      assert.ok(Date.now() - Date.parse(run.updated_at) <= maxAge, 'Baseline too old');
      git('merge-base', '--is-ancestor', run.head_sha, head);
      assert.equal(sha256(git('show', `${run.head_sha}:.github/workflows/verify.yml`)), workflowIdentity(), 'Workflow changed');
      const artifacts = await client.api(`${base}/actions/runs/${run.id}/artifacts?per_page=100`);
      const item = artifacts.artifacts.find(item => item.name === `architecture-acceptance-${run.id}-${run.run_attempt}` && !item.expired); assert.ok(item);
      const root = fs.mkdtempSync('test-results/incremental-');
      await downloadArtifact(client, repo, item, path.join(root, 'gate'));
      const gate = readJson(path.join(root, 'gate/delivery.json'));
      assert.equal(gate.version, 1); assert.equal(gate.commit, run.head_sha); assert.equal(gate.repository, repo);
      assert.equal(gate.runId, run.id); assert.equal(gate.attempt, run.run_attempt);
      const gateWorkflow=readJson(path.join(root,'gate/workflow.json'));
      assert.equal(gateWorkflow.parallel.version,2);
      assert.equal(gateWorkflow.parallel.inputs.common,inputs.common,'Shared execution inputs changed');
      const origin = gate.origin;
      const [source, artifact] = await Promise.all([client.api(`${base}/actions/runs/${origin.runId}`), client.api(`${base}/actions/artifacts/${origin.artifactId}`)]);
      assert.equal(source.run_attempt, origin.attempt); assert.equal(artifact.digest, origin.digest);
      const destination = path.join(root, 'bundle');
      const { receipt } = await downloadBundle(client, repo, source, artifact, gate.tree, destination);
      assert.equal(receipt.verification.version, 2, 'Current scoped input evidence required');
      assert.deepEqual(receipt.verification.inputs,gateWorkflow.parallel.inputs);
      return { origin, tree: gate.tree, destination, receipt, inputs: receipt.verification.inputs, rejected };
    } catch (error) { rejected.push({ run: run.id, reason: error.message.split('\n')[0] }); }
  }
  return { rejected };
}

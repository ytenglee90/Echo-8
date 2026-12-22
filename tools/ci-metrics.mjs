import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { githubClient } from './lib/github-delivery.mjs';
import { git, readJson } from './lib/delivery-evidence.mjs';
import { downloadArtifact } from './lib/delivery-download.mjs';

const ids = process.argv.slice(2); assert.ok(ids.length && ids.every(id => /^\d+$/u.test(id)), 'Specify completed verify run IDs');
const repo = git('remote', 'get-url', 'origin').replace(/\.git$/u, '').match(/github\.com[:/]([^/]+\/[^/]+)$/u)?.[1]; assert.ok(repo);
const client = githubClient(), results = [];
for (const id of ids) {
  const base = `/repos/${repo}`, run = await client.api(`${base}/actions/runs/${id}`);
  assert.equal(run.status, 'completed'); assert.equal(run.conclusion, 'success');
  const [jobs, artifacts] = await Promise.all([client.api(`${base}/actions/runs/${id}/jobs?per_page=100`), client.api(`${base}/actions/runs/${id}/artifacts?per_page=100`)]);
  const artifact = artifacts.artifacts.find(item => item.name === `architecture-acceptance-${id}-${run.run_attempt}`); assert.ok(artifact);
  fs.mkdirSync('test-results', { recursive: true }); const folder = fs.mkdtempSync('test-results/metrics-') + '/evidence';
  await downloadArtifact(client, repo, artifact, folder);
  const delivery = readJson(path.join(folder, 'delivery.json')), workflow = readJson(path.join(folder, 'workflow.json'));
  const completed = jobs.jobs.filter(job => job.conclusion !== 'skipped');
  const started = Math.min(...completed.map(job => Date.parse(job.started_at))), ended = Math.max(...completed.map(job => Date.parse(job.completed_at)));
  const parallel = workflow.parallel;
  const result = { run: Number(id), url: run.html_url, sha: run.head_sha, mode: delivery.mode,
    execution: delivery.mode === 'reused' ? 'identical-tree' : parallel?.mode ?? 'serial-full',
    wallSeconds: (ended - started) / 1000, runnerSeconds: completed.reduce((sum, job) => sum + (Date.parse(job.completed_at) - Date.parse(job.started_at))/1000, 0),
    jobs: completed.length, cases: delivery.cases, goals: delivery.goals, modules: delivery.modules, htmlSha256: delivery.htmlSha256,
    reused: parallel?.reused??[],unitFiles:parallel?.unit?{fresh:parallel.unit.fresh.length,reused:parallel.unit.reused.length}:undefined,
    caches: parallel?.jobs.map(job => ({ role: job.role, ...job.caches })) ?? [],
    stages: completed.map(job => ({ name: job.name, seconds: (Date.parse(job.completed_at)-Date.parse(job.started_at))/1000 })),
    observations: { measurementApiReads: 4, fullJobLogsRead: 0, billingTokensAvailable:false } };
  result.observations.summaryBytes = Buffer.byteLength(JSON.stringify(result)); results.push(result);
}
fs.writeFileSync('test-results/ci-metrics.json', JSON.stringify(results, null, 2));
for (const result of results) console.log(JSON.stringify({run:result.run,url:result.url,execution:result.execution,wallSeconds:result.wallSeconds,runnerSeconds:result.runnerSeconds,
  cases:result.cases,goals:result.goals,modules:result.modules,reused:result.reused,unitFiles:result.unitFiles,htmlSha256:result.htmlSha256}));

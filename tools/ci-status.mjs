import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { githubClient } from './lib/github-delivery.mjs';
import { git } from './lib/delivery-evidence.mjs';

export function nextPollDelay(previous) { return Math.min(previous ? previous * 2 : 30_000, 300_000); }
export function statusChanged(previous, next) { return previous !== `${next.status}:${next.conclusion}`; }

async function main() {
  const args = process.argv.slice(2), watch = args.includes('--watch');
  const values = args.filter(value => value !== '--watch');
  assert.ok(values.length <= 1 && (!values.length || /^\d+$/u.test(values[0])), 'Usage: ci:status [run-id] [--watch]');
  const repo = git('remote', 'get-url', 'origin').replace(/\.git$/u, '').match(/github\.com[:/]([^/]+\/[^/]+)$/u)?.[1];
  assert.ok(repo); const client = githubClient(), base = `/repos/${repo}`;
  let id = values[0], previous, interval = 0;
  if (!id) {
    const runs = await client.api(`${base}/actions/workflows/verify.yml/runs?head_sha=${git('rev-parse', 'HEAD')}&per_page=10`);
    const run = runs.workflow_runs.find(run => ['pull_request', 'push', 'workflow_dispatch'].includes(run.event));
    assert.ok(run, 'No CI for this commit; open/update its PR first'); id = run.id;
  }
  const deadline = Date.now() + 70 * 60_000;
  fs.mkdirSync('test-results', { recursive: true });
  do {
    const run = await client.api(`${base}/actions/runs/${id}`);
    const summary = { id: run.id, sha: run.head_sha, status: run.status, conclusion: run.conclusion, url: run.html_url };
    fs.writeFileSync('test-results/ci-status.json', JSON.stringify(summary, null, 2));
    if (statusChanged(previous, summary)) console.log(JSON.stringify(summary));
    previous = `${summary.status}:${summary.conclusion}`;
    if (run.status === 'completed') {
      if (run.conclusion !== 'success') {
        const jobs = await client.api(`${base}/actions/runs/${id}/jobs`);
        console.error(JSON.stringify(jobs.jobs.filter(job => job.conclusion !== 'success').map(job => ({ id: job.id, conclusion: job.conclusion,
          failedSteps: job.steps.filter(step => step.conclusion === 'failure').map(step => step.name) })))); process.exitCode = 1;
      }
      return;
    }
    if (!watch) return;
    interval = nextPollDelay(interval); await delay(interval);
  } while (Date.now() < deadline);
  throw Error('Watch budget reached; resume using the same run ID; CI is not marked passed');
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/tools/ci-status.mjs')) await main();

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { githubClient } from './lib/github-delivery.mjs';
import { deliveryPolicy, environmentIdentity, filesIn, fileManifest, git, readJson, validateBundle, validateReports, workflowIdentity } from './lib/delivery-evidence.mjs';
import { downloadBundle } from './lib/delivery-download.mjs';

const directory = 'test-results/delivery';
const selectionFile = 'test-results/delivery-selection.json';
const event = () => readJson(process.env.GITHUB_EVENT_PATH);
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const output = (name, value) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };

async function select() {
  fs.mkdirSync('test-results', { recursive: true });
  let selection = { mode: 'full', reason: 'Complete verification required for this event' };
  if (process.env.GITHUB_EVENT_NAME === 'push' && process.env.GITHUB_REF === 'refs/heads/main') {
    try {
      const repo = process.env.GITHUB_REPOSITORY, client = githubClient(), tree = git('rev-parse', 'HEAD^{tree}');
      const pulls = await client.api(`/repos/${repo}/commits/${process.env.GITHUB_SHA}/pulls?per_page=20`);
      for (const pr of pulls.filter(pr => pr.merged_at && pr.merge_commit_sha === process.env.GITHUB_SHA &&
        pr.base.ref === 'main' && pr.base.repo.full_name === repo && pr.head.repo?.full_name === repo)) {
        const runs = await client.api(`/repos/${repo}/actions/workflows/verify.yml/runs?event=pull_request&head_sha=${pr.head.sha}&per_page=10`);
        for (const run of runs.workflow_runs.slice(0, 1)) {
          if (run.status !== 'completed' || run.conclusion !== 'success') continue;
          const artifacts = await client.api(`/repos/${repo}/actions/runs/${run.id}/artifacts?per_page=100`);
          const artifact = artifacts.artifacts.find(item => item.name === `verified-delivery-${run.id}-${run.run_attempt}` && !item.expired);
          if (!artifact) continue;
          // Never execute files from an imported artifact. Only validate and copy evidence.
          const destination = fs.mkdtempSync('test-results/delivery-candidate-') + '/contents';
          await downloadBundle(client, repo, run, artifact, tree, destination);
          assert.equal(readJson(path.join(destination, 'receipt.json')).fingerprint, sourceFingerprint());
          fs.cpSync(destination, directory, { recursive: true, errorOnExist: true, force: false });
          fs.mkdirSync('test-results/architecture', { recursive: true });
          fs.cpSync(path.join(directory, 'evidence'), 'test-results/architecture', { recursive: true });
          selection = { mode: 'reused', reason: 'Identical tested Git tree and verified immutable artifact',
            origin: { runId: run.id, attempt: run.run_attempt, artifactId: artifact.id, digest: artifact.digest }, url: run.html_url };
          break;
        }
        if (selection.mode === 'reused') break;
      }
    } catch (error) {
      selection = { mode: 'full', reason: 'Reuse rejected: ' + error.message.split('\n')[0] };
    }
  }
  write(selectionFile, selection); output('mode', selection.mode); console.log(JSON.stringify(selection));
}

function pack() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Remote bundles must be produced in GitHub Actions');
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '', 'Tracked source changed during verification');
  assert.ok(!fs.existsSync(directory), 'A complete build cannot overwrite an imported bundle');
  const fingerprint = sourceFingerprint(), summary = validateReports('test-results/architecture', fingerprint);
  const selected = [...deliveryPolicy().outputs, ...filesIn('dist'),
    ...filesIn('test-results/architecture').filter(file => /\.(?:json|md)$/u.test(file) && !/(?:local-acceptance|delivery)\.json$/u.test(file))];
  for (const source of selected) {
    const name = source.replaceAll('\\', '/').replace(/^test-results\/architecture\//u, 'evidence/');
    assert.ok(!/(?:^|\/)(?:\.env|\.dev\.vars|\.git)(?:[./]|$)/u.test(name), 'Private file cannot be delivered');
    const destination = path.join(directory, name); fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.copyFileSync(source, destination);
  }
  const workflow=readJson('test-results/architecture/workflow.json');assert.equal(workflow.parallel.version,2);
  const acceptedAt=['unit','hosted','portable','performance','build'].map(profile=>readJson(`test-results/architecture/${profile}.json`)).map(record=>record.acceptedAt??record.createdAt);
  const receipt = { version: 2, mode: 'full', browser: 'Chromium', repo: process.env.GITHUB_REPOSITORY,
    runId: Number(process.env.GITHUB_RUN_ID), attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
    head: event().pull_request?.head.sha ?? process.env.GITHUB_SHA, checkout: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'),
    workflowSha256: workflowIdentity(), environment: environmentIdentity(),
    verification:{version:2,inputs:workflow.parallel.inputs,coverage:workflow.parallel.coverage},
    fingerprint, finishedAt: [workflow.finishedAt,...acceptedAt].sort()[0],
    files: fileManifest(filesIn(directory), directory) };
  write(path.join(directory, 'receipt.json'), receipt); validateBundle(directory, receipt.tree);
  console.log(JSON.stringify({ mode: 'full', tree: receipt.tree, ...summary }));
}

function record() {
  const selection = readJson(selectionFile), tree = git('rev-parse', 'HEAD^{tree}');
  const { summary } = validateBundle(directory, tree);
  const origin = selection.mode === 'reused' ? selection.origin : { runId: Number(process.env.GITHUB_RUN_ID), attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
    artifactId: Number(process.env.DELIVERY_ARTIFACT_ID), digest: 'sha256:' + process.env.DELIVERY_ARTIFACT_DIGEST };
  assert.ok(Number.isSafeInteger(origin.artifactId) && origin.artifactId > 0);
  assert.match(origin.digest, /^sha256:[a-f0-9]{64}$/u);
  const record = { version: 1, mode: selection.mode, tree, commit: git('rev-parse', 'HEAD'),
    repository: process.env.GITHUB_REPOSITORY, runId: Number(process.env.GITHUB_RUN_ID), attempt: Number(process.env.GITHUB_RUN_ATTEMPT), origin, ...summary };
  write('test-results/architecture/delivery.json', record);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `## Architecture acceptance\n\nMode: **${record.mode}**. ${summary.stages} stages; ${summary.goals} goals; ${summary.modules} modules.\n\n` +
    `Cases: ${JSON.stringify(summary.cases)}.\n\nVerified artifact: ${origin.artifactId}; source run: ${origin.runId}.\n\nHTML SHA-256: \`${summary.htmlSha256}\`.\n`);
  console.log(JSON.stringify(record));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('tools/ci-delivery.mjs')) {
  const command = process.argv[2]; assert.ok(['select', 'pack', 'record'].includes(command), 'Use select, pack or record');
  if (command === 'select') await select(); else if (command === 'pack') pack(); else record();
}

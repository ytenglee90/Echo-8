import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { executeVerificationCommands, validateVerificationWorkflow } from './lib/verification-workflow.mjs';
import { environmentIdentity, fileManifest, filesIn, git, readJson, sha256, validateBundle, workflowIdentity, workspaceDigest } from './lib/delivery-evidence.mjs';
import { downloadArtifact, downloadBundle } from './lib/delivery-download.mjs';
import { githubClient } from './lib/github-delivery.mjs';
import { SHARDS, ROLES, roleStages, PORTABLE_LATENCY_FILE, browserConfigs, browserPartition, currentIdentity, documentationOnly, executionInput, mergeProfile, shardFiles, unitFiles, validateBuild, validateIncremental, validateJob } from './lib/ci-parallel.mjs';

const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); };
const output = (name, value) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };
const fingerprint = sourceFingerprint(), input = workspaceDigest(), identity = currentIdentity(fingerprint, input);
const config = readJson('docs/project/verification.json');
validateVerificationWorkflow(config, readJson('package.json').scripts, fs.readFileSync('.github/workflows/verify.yml', 'utf8'));
const command = id => { const value = config.commands.find(command => command.id === id); assert.ok(value, 'Unknown verification role'); return value; };
const resolveCommand = ([name, ...args]) => {
  if (name === 'node') return [process.execPath, ...args];
  assert.equal(name, 'pnpm'); assert.match(process.env.npm_execpath ?? '', /pnpm/iu, 'Run through pnpm run ci:parallel');
  return [process.execPath, process.env.npm_execpath, ...args];
};
const unchanged = () => { assert.equal(sourceFingerprint(), fingerprint); assert.equal(workspaceDigest(), input, 'Working inputs changed during job'); };
async function runStage(report, id, argv = command(id).argv, env = {}) {
  unchanged();
  await executeVerificationCommands([{ id, argv }], { resolveCommand, env: { ...process.env, ...env }, onResult: (id, code) => {
    unchanged(); report.stages.push({ id, code });
  } });
}
async function artifact(client, role) {
  const repo = process.env.GITHUB_REPOSITORY, runId = Number(process.env.GITHUB_RUN_ID), attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
  const name = `ci-${role}-${runId}-${attempt}`;
  const result = await client.api(`/repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`);
  const items = result.artifacts.filter(item => item.name === name); assert.equal(items.length, 1, 'Missing or duplicate job artifact: ' + name);
  const item = items[0]; assert.equal(item.workflow_run.id, runId);
  assert.equal(item.workflow_run.head_sha, readJson(process.env.GITHUB_EVENT_PATH).pull_request?.head.sha ?? process.env.GITHUB_SHA);
  const destination = `test-results/ci-input/${role}`;
  await downloadArtifact(client, repo, item, destination); return destination;
}
async function incrementalCandidate(client) {
  const repo = process.env.GITHUB_REPOSITORY, base = `/repos/${repo}`;
  const runs = await client.api(`${base}/actions/workflows/verify.yml/runs?branch=main&status=success&per_page=5`);
  const run = runs.workflow_runs.find(run => ['push', 'workflow_dispatch'].includes(run.event)); assert.ok(run, 'No successful main baseline');
  assert.equal(run.repository.full_name, repo); assert.equal(run.head_repository.full_name, repo);
  assert.equal(run.path, '.github/workflows/verify.yml'); assert.equal(run.status, 'completed'); assert.equal(run.conclusion, 'success');
  // Ancestor-only main baseline; exact path diff includes additions, deletions and renames.
  git('merge-base', '--is-ancestor', run.head_sha, 'HEAD');
  const changed = git('diff', '--name-only', '--no-renames', '-z', run.head_sha, 'HEAD').split('\0').filter(Boolean);
  assert.ok(changed.length && changed.every(documentationOnly), 'Execution inputs changed; full verification required');
  assert.equal(sha256(git('show', `${run.head_sha}:.github/workflows/verify.yml`)), workflowIdentity(), 'Baseline workflow differs');
  const artifacts = await client.api(`${base}/actions/runs/${run.id}/artifacts?per_page=100`);
  const item = artifacts.artifacts.find(item => item.name === `architecture-acceptance-${run.id}-${run.run_attempt}` && !item.expired); assert.ok(item);
  const root = fs.mkdtempSync('test-results/incremental-');
  await downloadArtifact(client, repo, item, path.join(root, 'gate'));
  const gate = readJson(path.join(root, 'gate/delivery.json')), tree = git('rev-parse', `${run.head_sha}^{tree}`);
  assert.equal(gate.version, 1); assert.equal(gate.commit, run.head_sha); assert.equal(gate.tree, tree);
  assert.equal(gate.repository, repo); assert.equal(gate.runId, run.id); assert.equal(gate.attempt, run.run_attempt);
  const origin = gate.origin;
  const [source, bundleArtifact] = await Promise.all([client.api(`${base}/actions/runs/${origin.runId}`), client.api(`${base}/actions/artifacts/${origin.artifactId}`)]);
  assert.equal(source.run_attempt, origin.attempt); assert.equal(bundleArtifact.digest, origin.digest);
  const destination = path.join(root, 'bundle');
  const { receipt } = await downloadBundle(client, repo, source, bundleArtifact, tree, destination);
  validateIncremental(receipt, { fingerprint, input: executionInput(), environment: environmentIdentity(), changed });
  return { mode: 'incremental', reason: 'Documentation-only change; identical execution inputs and complete immutable full baseline',
    origin, baselineTree: tree, changed, destination, acceptedAt: receipt.finishedAt };
}
async function plan() {
  // ADR-0290 exact-tree main reuse stays the first choice.
  await executeVerificationCommands([{ id: 'selection', argv: ['node', 'tools/ci-delivery.mjs', 'select'] }], { resolveCommand });
  let selection = readJson('test-results/delivery-selection.json');
  if (selection.mode === 'full' && process.env.GITHUB_EVENT_NAME === 'pull_request') {
    try { selection = await incrementalCandidate(githubClient()); }
    catch (error) { selection.reason = 'Complete parallel verification: ' + error.message.split('\n')[0]; }
  }
  if (selection.mode === 'reused') copy('test-results/delivery', 'test-results/ci-plan/bundle');
  if (selection.mode === 'incremental') { copy(selection.destination, 'test-results/ci-plan/bundle'); delete selection.destination; }
  write('test-results/ci-plan/selection.json', { ...selection, identity }); output('mode', selection.mode);
  console.log(JSON.stringify({ mode: selection.mode, reason: selection.reason }));
}
async function job(role) {
  assert.ok(ROLES.includes(role), 'Unknown job');
  const report = { version: 1, ...identity, role, startedAt: new Date().toISOString(), passed: false, stages: [],
    caches: { pnpm: process.env.CI_PNPM_CACHE_HIT ?? 'unknown', chromium: process.env.CI_CHROMIUM_CACHE_HIT ?? 'unused' } };
  const folder = `test-results/ci-parts/${role}`;
  try {
    if (role === 'quality') {
      for (const id of ['catalog', 'architecture:impact', 'typecheck', 'lint']) await runStage(report, id);
      await runStage(report, 'engineering', ['pnpm', 'run', 'test:engineering']);
      await runStage(report, 'registrations', ['node', '--experimental-strip-types', 'scripts/check-registrations.mjs']);
      await runStage(report, 'audit', ['pnpm', 'audit', '--prod']);
    } else if (role === 'build') {
      for (const id of ['build', 'build:portable']) await runStage(report, id);
      for (const [profile, config] of Object.entries(browserConfigs)) await runStage(report, 'inventory-' + profile,
        ['pnpm', 'exec', 'playwright', 'test', '--config', config, '--list', '--reporter', './tools/ci-inventory-reporter.ts'],
        { CI_INVENTORY: path.resolve(`test-results/ci-inventory/${profile}.json`) });
    } else {
      const [profile, index] = role.split('-'), current = Number(index), total = SHARDS[profile];
      if (profile === 'unit') {
        const files = shardFiles(unitFiles(), current, total);
        await runStage(report, 'unit', ['node', '--experimental-strip-types', '--test', '--test-reporter=./tools/architecture-unit-reporter.mjs', ...files]);
        const evidence = readJson('test-results/architecture/unit.json'); evidence.shard = { current, total }; evidence.files = files;
        write('test-results/architecture/unit.json', evidence);
      } else {
        let inventory;
        if (profile === 'portable') {
          const folder = await artifact(githubClient(), 'build'); validateBuild(folder, identity);
          for (const name of ['dist', 'artifacts']) copy(path.join(folder, name), name);
          report.buildHtmlSha256 = readJson(path.join(folder, 'evidence/build.json')).htmlSha256;
          inventory = readJson(path.join(folder, 'inventory/portable.json'));
        } else {
          const file = path.resolve(`test-results/ci-inventory/${profile}.json`);
          await executeVerificationCommands([{ id: 'inventory', argv: ['pnpm', 'exec', 'playwright', 'test', '--config', browserConfigs[profile], '--list', '--reporter', './tools/ci-inventory-reporter.ts'] }],
            { resolveCommand, env: { ...process.env, CI_INVENTORY: file } });
          inventory = readJson(file);
        }
        assert.equal(inventory.fingerprint, fingerprint);
        const partition = browserPartition(inventory, total)[current-1];
        if (profile !== 'performance') await executeVerificationCommands([{ id: 'language-assets', argv: ['node', 'scripts/prepare-local-language-test-assets.mjs'] }], { resolveCommand });
        const filters = partition.files.map(file => file.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&') + '$');
        const isolated = partition.files.length === 1 && partition.files[0] === PORTABLE_LATENCY_FILE;
        report.workers = profile === 'performance' || isolated ? 1 : 2;
        await runStage(report, profile, ['pnpm', 'exec', 'playwright', 'test', '--config', browserConfigs[profile], ...(isolated ? ['--workers=1'] : []), ...filters],
          { CI_SHARD: JSON.stringify({ current, total }) });
      }
    }
    unchanged(); report.passed = true;
  } finally {
    report.finishedAt = new Date().toISOString();
    if (role === 'build' && report.passed) {
      for (const name of ['dist', 'artifacts']) copy(name, path.join(folder, name));
      copy('test-results/architecture/build.json', path.join(folder, 'evidence/build.json'));
      copy('test-results/ci-inventory', path.join(folder, 'inventory'));
      write(path.join(folder, 'build-receipt.json'), { job: report, files: fileManifest(filesIn(folder), folder) });
    } else {
      write(path.join(folder, 'job.json'), report);
      if (fs.existsSync('test-results/architecture')) copy('test-results/architecture', path.join(folder, 'evidence'));
    }
    console.log(JSON.stringify({ role, passed: report.passed, seconds: (Date.parse(report.finishedAt) - Date.parse(report.startedAt)) / 1000, caches: report.caches }));
  }
}
async function aggregate() {
  const client = githubClient(), planFolder = await artifact(client, 'plan');
  const run = await client.api(`/repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`);
  assert.ok(Date.now() - Date.parse(run.run_started_at) <= 60 * 60_000, 'Original 60 minute CI budget exceeded');
  const selection = readJson(path.join(planFolder, 'selection.json'));
  assert.deepEqual(selection.identity, identity, 'Selection is stale');
  assert.ok(['full', 'incremental', 'reused'].includes(selection.mode));
  const needs = JSON.parse(process.env.CI_NEEDS); assert.equal(needs.plan.result, 'success');
  for (const role of ['quality', 'unit', 'build', 'hosted', 'portable', 'performance']) {
    const expected = selection.mode === 'reused' || selection.mode === 'incremental' && ['build', 'hosted', 'portable', 'performance'].includes(role) ? 'skipped' : 'success';
    assert.equal(needs[role].result, expected, `${role}: failed, cancelled, missing or unexpected execution`);
  }
  write('test-results/delivery-selection.json', selection);
  if (selection.mode === 'reused') {
    validateBundle(path.join(planFolder, 'bundle'), identity.tree);
    copy(path.join(planFolder, 'bundle'), 'test-results/delivery');
    copy('test-results/delivery/evidence', 'test-results/architecture');
    await executeVerificationCommands([{ id: 'audit', argv: ['pnpm', 'audit', '--prod'] }], { resolveCommand });
    return;
  }
  const roles = selection.mode === 'full' ? ROLES : ['quality', 'unit-1', 'unit-2'];
  const folders = Object.fromEntries(await Promise.all(roles.map(async role => [role, await artifact(client, role)])));
  const jobs = roles.map(role => {
    const record = role === 'build' ? validateBuild(folders[role], identity).job : readJson(path.join(folders[role], 'job.json'));
    validateJob(record, role, identity); assert.deepEqual(record.stages.map(stage => stage.id), roleStages(role)); return record;
  });
  let baseline;
  if (selection.mode === 'incremental') {
    const bundle = path.join(planFolder, 'bundle'); baseline = validateBundle(bundle, selection.baselineTree).receipt;
    validateIncremental(baseline, { fingerprint, input: executionInput(), environment: environmentIdentity(), changed: selection.changed });
    for (const name of ['dist', 'artifacts']) copy(path.join(bundle, name), name);
    for (const name of ['hosted', 'portable', 'performance', 'build']) copy(path.join(bundle, `evidence/${name}.json`), `test-results/architecture/${name}.json`);
  } else {
    for (const name of ['dist', 'artifacts']) copy(path.join(folders.build, name), name);
    copy(path.join(folders.build, 'evidence/build.json'), 'test-results/architecture/build.json');
  }
  for (const stage of ['typecheck', 'lint']) copy(path.join(folders.quality, `evidence/stage-${stage}.json`), `test-results/architecture/stage-${stage}.json`);
  const coverage = baseline ? structuredClone(baseline.parallel.coverage) : {};
  for (const [profile, total] of Object.entries(SHARDS)) {
    if (selection.mode === 'incremental' && profile !== 'unit') continue;
    const inventory = profile === 'unit' ? { files: unitFiles() } : readJson(path.join(folders.build, `inventory/${profile}.json`));
    const records = Array.from({ length: total }, (_, index) => readJson(path.join(folders[`${profile}-${index + 1}`], `evidence/${profile}.json`)));
    write(`test-results/architecture/${profile}.json`, mergeProfile(profile, records, inventory, fingerprint));
    coverage[profile] = { ...inventory, shards: records.map(record => profile === 'unit' ? record.files : record.tests.map(test => test.id)) };
    if (profile === 'portable') for (const job of jobs.filter(job => job.role.startsWith('portable-')))
      assert.equal(job.buildHtmlSha256, readJson('test-results/architecture/build.json').htmlSha256, 'Portable tests used another build');
    if (profile !== 'unit') for (const job of jobs.filter(job => job.role.startsWith(profile+'-')))
      assert.equal(job.workers, profile === 'performance' || job.role === `portable-${SHARDS.portable}` ? 1 : 2, 'Measurement isolation changed');
  }
  await executeVerificationCommands([{ id: 'stage-test', argv: ['node', 'tools/architecture-goals.mjs', 'stage-test'] }, command('test:architecture:report')], { resolveCommand });
  const stages = config.required_checks.map(id => ({ id, code: 0, source: id === 'test:architecture:report' ? 'aggregate' :
    ['catalog', 'architecture:impact', 'typecheck', 'lint'].includes(id) ? 'quality' : id === 'test' ? 'quality+unit-1+unit-2' :
      ['build', 'build:portable'].includes(id) ? 'build' : id === 'test:e2e' ? 'hosted' : id === 'test:portable' ? 'portable' : 'performance' }));
  const parallel = { version: 1, mode: selection.mode, runStartedAt: run.run_started_at, shards: SHARDS, jobs, coverage, ...(baseline ? { reuse: {
    origin: selection.origin, tree: selection.baselineTree, acceptedAt: baseline.finishedAt, input: baseline.executionInput,
    profiles: ['hosted', 'portable', 'performance'], buildHtmlSha256: readJson('test-results/architecture/build.json').htmlSha256,
  } } : {}) };
  write('test-results/architecture/workflow.json', { version: 1, fingerprint, input, unchanged: true, passed: true,
    startedAt: jobs.map(job => job.startedAt).sort()[0], finishedAt: new Date().toISOString(), stages, parallel });
  write('test-results/architecture/parallel.json', parallel);
  unchanged();
  console.log(JSON.stringify({ mode: selection.mode, complete: true, jobs: jobs.length, reused: baseline ? ['build', 'hosted', 'portable', 'performance'] : [] }));
}

const [action, role] = process.argv.slice(2);
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Parallel verification runs only in the controlled GitHub workflow');
if (action === 'plan') await plan(); else if (action === 'job') await job(role); else { assert.equal(action, 'aggregate'); await aggregate(); }

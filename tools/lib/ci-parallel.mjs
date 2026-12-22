import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { environmentIdentity, git, readJson, validateManifest, filesIn, sha256 } from './delivery-evidence.mjs';
import { SHARDS, PORTABLE_LATENCY_FILE } from './parallel-policy.mjs';
export { SHARDS, ROLES, roleStages, PORTABLE_LATENCY_FILE } from './parallel-policy.mjs';

export const browserConfigs = { hosted: 'playwright.config.ts', portable: 'playwright.portable.config.ts', performance: 'playwright.performance.config.ts' };
export const unitFiles = () => fs.readdirSync('tests').filter(file => file.endsWith('.test.ts')).sort().map(file => 'tests/' + file);
/** Keep each registration file and its hooks together; balance by its complete case count. */
/** @template {{entry:string}} T @param {{tests:T[]}} inventory @param {number} total */
export function browserPartition(inventory, total) {
  assert.ok(Number.isSafeInteger(total) && total > 0);
  const groups = new Map();
  for (const test of inventory.tests) {
    assert.ok(typeof test.entry === 'string' && /^(?:e2e|portable-e2e|browser-performance)\/[\w/-]+\.spec\.ts$/u.test(test.entry), 'Unsafe or missing registration file');
    const group = groups.get(test.entry) ?? []; group.push(test); groups.set(test.entry, group);
  }
  /** @type {Array<{files:string[],tests:T[]}>} */
  const bins = Array.from({ length: total }, () => ({ files: [], tests: [] }));
  const latency = groups.get(PORTABLE_LATENCY_FILE);
  if (latency) {
    assert.equal(total, SHARDS.portable, 'Portable latency needs its reserved runner');
    bins.at(-1).files.push(PORTABLE_LATENCY_FILE); bins.at(-1).tests.push(...latency); groups.delete(PORTABLE_LATENCY_FILE);
  }
  const functional = latency ? bins.slice(0,-1) : bins;
  for (const [entry, tests] of [...groups].sort((a,b) => b[1].length-a[1].length || a[0].localeCompare(b[0]))) {
    const bin = functional.reduce((smallest, bin) => bin.tests.length < smallest.tests.length ? bin : smallest);
    bin.files.push(entry); bin.tests.push(...tests);
  }
  assert.ok(bins.every(bin => bin.tests.length > 0), 'Empty planned browser shard');
  return bins;
}
export function shardFiles(files, current, total) {
  assert.ok(Number.isInteger(current) && current >= 1 && current <= total && total === SHARDS.unit, 'Invalid unit shard');
  return [...files].sort().filter((_, index) => index % total === current - 1);
}
// Only human documentation is excluded. Instructions, CI, fixtures, all tests, tools,
// runtime, dependencies, public assets and unknown files remain inputs. No import-graph guess.
export const documentationOnly = file => /^docs\/.+\.md$/u.test(file);
export function executionInput(directory = process.cwd()) {
  const names = git('-C', directory, 'ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean).sort();
  const hash = createHash('sha256');
  for (const name of names.filter(name => !documentationOnly(name))) {
    const file = path.join(directory, name);
    hash.update(name + '\0').update(fs.existsSync(file) ? fs.readFileSync(file) : '<missing>');
  }
  return hash.digest('hex');
}
export function validateIncremental(receipt, { fingerprint, input, environment, changed }) {
  assert.ok(changed.length && changed.every(documentationOnly), 'Only documentation changes have a proven incremental boundary');
  assert.equal(receipt.executionInput, input, 'Relevant inputs changed');
  assert.equal(receipt.fingerprint, fingerprint, 'Acceptance source changed');
  assert.deepEqual(receipt.environment, environment, 'Incremental environment changed');
  assert.ok(receipt.parallel?.version === 1, 'Baseline lacks complete parallel coverage');
  assert.equal(receipt.parallel.mode, 'full', 'Incremental evidence cannot be chained to extend its lifetime');
}
export function mergeProfile(profile, records, inventory, fingerprint) {
  assert.equal(records.length, SHARDS[profile], `${profile}: missing shard`);
  const seen = new Set(), tests = [];
  const expected = new Map((inventory.tests ?? []).map(test => [test.id, test]));
  if (profile !== 'unit') assert.equal(expected.size, inventory.tests.length, 'Duplicate inventory IDs');
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    assert.equal(record.profile, profile); assert.equal(record.fingerprint, fingerprint);
    assert.equal(record.unchanged, true); assert.equal(record.outcome, 'passed');
    assert.deepEqual(record.shard, { current: index + 1, total: SHARDS[profile] });
    assert.ok(record.tests.length > 0, 'Empty shard');
    if (profile === 'unit') {
      const assigned = shardFiles(inventory.files, index + 1, SHARDS.unit);
      assert.deepEqual(record.files, assigned, 'Unit assignment changed');
      assert.deepEqual([...new Set(record.tests.map(test => test.file))].sort(), assigned, 'Unit files omitted or unexpectedly executed');
    } else {
      assert.deepEqual(record.tests.map(test => test.id).sort(), browserPartition(inventory, SHARDS[profile])[index].tests.map(test => test.id).sort(), 'Shard assignment differs');
    }
    for (const test of record.tests) {
      assert.equal(test.status, 'passed', 'Failed or skipped case');
      if (profile !== 'unit') {
        assert.ok(!seen.has(test.id), 'Duplicate test across shards'); seen.add(test.id);
        const planned = expected.get(test.id); assert.ok(planned, 'Unexpected case');
        assert.equal(test.file, planned.file); assert.equal(test.name, planned.name);
      }
      tests.push(test);
    }
  }
  if (profile !== 'unit') assert.deepEqual([...seen].sort(), [...expected.keys()].sort(), 'Missing test IDs');
  return { version: 1, profile, fingerprint, unchanged: true, outcome: 'passed', tests };
}
export function validateJob(record, role, identity) {
  for (const key of ['tree', 'fingerprint', 'input', 'runId', 'attempt']) assert.equal(record[key], identity[key], `${role}: stale ${key}`);
  assert.deepEqual(record.environment, identity.environment); assert.equal(record.role, role);
  assert.equal(record.passed, true); assert.ok(record.stages.every(stage => stage.code === 0), 'Failed stage');
  assert.ok(Date.parse(record.finishedAt) >= Date.parse(record.startedAt));
}
export function validateBuild(folder, identity) {
  const record = readJson(path.join(folder, 'build-receipt.json')); validateJob(record.job, 'build', identity);
  const names = validateManifest(folder, record.files);
  assert.deepEqual(filesIn(folder).map(file => path.relative(folder, file).replaceAll('\\', '/')).sort(), [...names, 'build-receipt.json'].sort());
  for (const name of names) assert.ok(/^(?:dist\/|artifacts\/|evidence\/build\.json$|inventory\/)/u.test(name), 'Unexpected build file');
  for (const file of ['dist/server/wrangler.json', 'dist/client/.vite/manifest.json', 'artifacts/Echo-8.html', 'artifacts/Echo-8-text-assist-rules.txt', 'artifacts/SHA256SUMS.txt',
    ...Object.keys(browserConfigs).map(profile => `inventory/${profile}.json`)]) assert.ok(names.has(file), 'Incomplete shared build');
  assert.equal(sha256(fs.readFileSync(path.join(folder, 'artifacts/Echo-8.html'))), readJson(path.join(folder, 'evidence/build.json')).htmlSha256);
  for (const profile of Object.keys(browserConfigs)) assert.equal(readJson(path.join(folder, `inventory/${profile}.json`)).fingerprint, identity.fingerprint);
  return record;
}
export function currentIdentity(fingerprint, input) {
  return { tree: git('rev-parse', 'HEAD^{tree}'), fingerprint, input, environment: environmentIdentity(),
    runId: Number(process.env.GITHUB_RUN_ID), attempt: Number(process.env.GITHUB_RUN_ATTEMPT) };
}

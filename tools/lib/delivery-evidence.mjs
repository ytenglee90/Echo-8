import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sourceFingerprint } from '../architecture-evidence.mjs';
import { assessGoalEvidence } from './architecture-goals.mjs';
import { assessModuleEvidence } from './module-acceptance.mjs';
import { validateParallelEvidence } from './parallel-policy.mjs';
import { validateReusedProfile } from './verification-reuse.mjs';

export const deliveryPolicy = () => JSON.parse(fs.readFileSync('docs/project/verification.json')).delivery;
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const git = (...args) => execFileSync('git', ['-c', `safe.directory=${process.cwd().replaceAll('\\', '/')}`, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim();
export const workflowIdentity = () => sha256(git('show', 'HEAD:.github/workflows/verify.yml'));
export function filesIn(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).flatMap(entry => {
    assert.ok(!entry.isSymbolicLink(), 'Delivery files cannot contain symlinks');
    return entry.isFile() ? [path.join(entry.parentPath, entry.name)] : [];
  }).sort();
}
export function fileManifest(files, root = process.cwd()) {
  return files.map(file => ({ path: path.relative(root, file).replaceAll('\\', '/'), bytes: fs.statSync(file).size, sha256: sha256(fs.readFileSync(file)) }));
}
export function validateManifest(root, manifest) {
  assert.ok(Array.isArray(manifest) && manifest.length > 0, 'Missing delivery file manifest');
  const names = new Set();
  for (const record of manifest) {
    assert.ok(typeof record.path === 'string' && !record.path.includes('\\') && !record.path.includes(':') &&
      !record.path.startsWith('/') && record.path.split('/').every(part => part && part !== '.' && part !== '..'), 'Unsafe delivery path');
    assert.ok(!names.has(record.path), 'Duplicate delivery file'); names.add(record.path);
    const file = path.resolve(root, record.path);
    assert.ok(!fs.lstatSync(file).isSymbolicLink(), 'Delivery symlinks are forbidden');
    assert.ok(fs.realpathSync(file).startsWith(fs.realpathSync(root) + path.sep), 'Delivery path leaves its root');
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.length, record.bytes, 'Delivery file size changed: ' + record.path);
    assert.equal(sha256(bytes), record.sha256, 'Delivery file digest changed: ' + record.path);
  }
  return names;
}
export function environmentIdentity() {
  return { platform: process.platform, arch: process.arch, node: process.version,
    playwright: readJson('node_modules/@playwright/test/package.json').version,
    packageManager: readJson('package.json').packageManager };
}
export function workspaceDigest(directory = process.cwd()) {
  const names = git('-C', directory, 'ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean).sort();
  const hash = createHash('sha256');
  for (const name of names) {
    const file = path.join(directory, name);
    hash.update(name + '\0').update(fs.existsSync(file) ? fs.readFileSync(file) : '<missing>');
  }
  return hash.digest('hex');
}
export function validateReports(folder, fingerprint) {
  const report = name => readJson(path.join(folder, name + '.json'));
  const workflow = report('workflow');
  assert.equal(workflow.passed, true, 'Full verification did not pass');
  assert.equal(workflow.unchanged, true, 'Verification source changed');
  assert.equal(workflow.fingerprint, fingerprint);
  const config = readJson('docs/project/verification.json');
  assert.deepEqual(workflow.stages.map(stage => stage.id), config.required_checks, 'Incomplete verification stages');
  assert.ok(workflow.stages.every(stage => stage.code === 0), 'Failed verification stage');
  const profiles = {};
  for (const [profile, minimum] of Object.entries(deliveryPolicy().minimum_cases)) {
    const evidence = report(profile); profiles[profile] = evidence;
    assert.equal(evidence.fingerprint, fingerprint); assert.equal(evidence.unchanged, true);
    assert.equal(evidence.outcome, 'passed');
    assert.ok(evidence.tests.length >= minimum && evidence.tests.every(test => test.status === 'passed'), profile + ': missing, failed or skipped cases');
  }
  if (workflow.parallel) {
    validateParallelEvidence(workflow.parallel, profiles, fingerprint, deliveryPolicy().max_age_ms);
    const build=report('build');assert.equal(build.inputKey,workflow.parallel.inputs.build.key);
    assert.equal(Boolean(build.reuse),workflow.parallel.reused.includes('build'));
    if(build.reuse)validateReusedProfile(build,workflow.parallel.inputs.build,deliveryPolicy().max_age_ms);
    if(profiles.portable.reuse)assert.equal(profiles.portable.reuse.htmlSha256,build.htmlSha256,'Reused portable artifact differs');
  }
  const goals = assessGoalEvidence(readJson('docs/project/architecture-acceptance.json'), profiles, fingerprint);
  const modules = assessModuleEvidence(readJson('docs/project/module-acceptance.json'), profiles, fingerprint);
  assert.ok(goals.length === 10 && goals.every(goal => goal.passed), 'Goal acceptance incomplete');
  assert.ok(modules.length === readJson('docs/project/module-acceptance.json').modules.length && modules.every(module => module.passed), 'Module acceptance incomplete');
  for (const name of ['goals', 'modules', 'build', 'stage-typecheck', 'stage-lint', 'stage-test']) {
    const record = report(name); assert.equal(record.fingerprint, fingerprint);
    if (name.startsWith('stage-')) assert.equal(record.passed, true);
  }
  assert.deepEqual(report('goals').goals.map(goal => [goal.id, goal.passed]), goals.map(goal => [goal.id, goal.passed]));
  assert.deepEqual(report('modules').modules.map(module => [module.id, module.passed]), modules.map(module => [module.id, module.passed]));
  return { stages: workflow.stages.length, cases: Object.fromEntries(Object.entries(profiles).map(([key, value]) => [key, value.tests.length])), goals: goals.length, modules: modules.length, htmlSha256: report('build').htmlSha256 };
}
/** @param {object} receipt @param {{tree?: string, now?: number, environment?: object}} [options] */
export function validateReceipt(receipt, { tree, now = Date.now(), environment } = {}) {
  assert.equal(receipt.version, 2); assert.equal(receipt.mode, 'full');
  assert.match(receipt.tree, /^[a-f0-9]{40}$/u); if (tree) assert.equal(receipt.tree, tree, 'Verified Git tree changed');
  const age = now - Date.parse(receipt.finishedAt);
  assert.ok(Number.isFinite(age) && age >= 0 && age <= deliveryPolicy().max_age_ms, 'Acceptance expired or has a future timestamp');
  assert.equal(receipt.browser, 'Chromium');
  if (environment) assert.deepEqual(receipt.environment, environment, 'Verification environment changed');
}
export function validateBundle(folder, tree) {
  const receipt = readJson(path.join(folder, 'receipt.json')); validateReceipt(receipt, { tree });
  const names = validateManifest(folder, receipt.files);
  assert.deepEqual(filesIn(folder).map(file => path.relative(folder, file).replaceAll('\\', '/')).sort(), [...names, 'receipt.json'].sort(), 'Unexpected delivery files');
  for (const name of names) assert.ok(/^(?:dist|artifacts|evidence)\//u.test(name) && !/(?:^|\/)(?:\.env|\.dev\.vars|\.git)(?:[./]|$)/u.test(name), 'Unapproved delivery file');
  for (const file of ['dist/server/wrangler.json', 'dist/client/.vite/manifest.json', ...deliveryPolicy().outputs]) assert.ok(names.has(file), 'Incomplete built delivery');
  const summary = validateReports(path.join(folder, 'evidence'), receipt.fingerprint);
  const workflow=readJson(path.join(folder,'evidence/workflow.json'));
  if(workflow.parallel){assert.equal(receipt.verification.version,2);assert.deepEqual(receipt.verification.inputs,workflow.parallel.inputs);assert.deepEqual(receipt.verification.coverage,workflow.parallel.coverage);}
  assert.equal(sha256(fs.readFileSync(path.join(folder, 'artifacts/Echo-8.html'))), summary.htmlSha256);
  for (const line of fs.readFileSync(path.join(folder, 'artifacts/SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/u)) {
    const match = /^([a-f0-9]{64}) {2}(Echo-8\.html|Echo-8-text-assist-rules\.txt)$/u.exec(line);
    assert.ok(match); assert.equal(sha256(fs.readFileSync(path.join(folder, 'artifacts', match[2]))), match[1]);
  }
  return { receipt, summary };
}
export function localAcceptance() {
  const receipt = readJson('test-results/architecture/local-acceptance.json');
  validateReceipt(receipt, { environment: environmentIdentity() });
  assert.equal(receipt.input, workspaceDigest(), 'Working inputs changed');
  assert.equal(receipt.fingerprint, sourceFingerprint());
  validateManifest(process.cwd(), receipt.files);
  return validateReports('test-results/architecture', receipt.fingerprint);
}
export function saveLocalAcceptance() {
  const workflow = readJson('test-results/architecture/workflow.json');
  assert.equal(workspaceDigest(), workflow.input, 'Working inputs changed since verification started');
  validateReports('test-results/architecture', sourceFingerprint());
  const receipt = { version: 2, mode: 'full', tree: git('rev-parse', 'HEAD^{tree}'), input: workflow.input,
    fingerprint: sourceFingerprint(), finishedAt: workflow.finishedAt, browser: 'Chromium', environment: environmentIdentity(),
    files: fileManifest([...filesIn('dist'), ...deliveryPolicy().outputs,
      ...filesIn('test-results/architecture').filter(file => /\.json$/u.test(file) && !file.endsWith('local-acceptance.json'))]) };
  fs.writeFileSync('test-results/architecture/local-acceptance.json', JSON.stringify(receipt, null, 2));
}

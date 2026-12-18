import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { assessGoalEvidence, checkBrowserValidationScope, inspectArchitectureSource, sourceFiles, validateGoalMatrix, weakProtocolContracts } from './lib/architecture-goals.mjs';
import { assessModuleEvidence, moduleReportMarkdown, validateModuleMatrix, validatePluginResponsibilities } from './lib/module-acceptance.mjs';
import { currentVersionFiles, inspectCurrentVersionSource, inspectCurrentVersionScripts } from './lib/current-version.mjs';
import { inspectSourceDuplication } from './lib/source-duplication.mjs';
import { inspectApplicabilityChanges, readArchitectureChanges } from './lib/architecture-impact.mjs';
import { validateVerificationWorkflow } from './lib/verification-workflow.mjs';

const matrix = JSON.parse(readFileSync('docs/project/architecture-acceptance.json', 'utf8'));
validateGoalMatrix(matrix);
const moduleMatrix = JSON.parse(readFileSync('docs/project/module-acceptance.json', 'utf8'));
const sourceOwners = validateModuleMatrix(moduleMatrix);
const artifactDigest = () => createHash('sha256').update(readFileSync('artifacts/Echo-8.html')).digest('hex');
if (process.argv[2]?.startsWith('stage-')) {
  const stage = process.argv[2].slice(6);
  assert.ok(['typecheck', 'lint', 'test'].includes(stage));
  mkdirSync('test-results/architecture', { recursive: true });
  writeFileSync(`test-results/architecture/stage-${stage}.json`, JSON.stringify({ version: 1, stage, fingerprint: sourceFingerprint(), passed: true }, null, 2));
  console.log(stage + ': completion evidence recorded.');
} else if (process.argv[2] === 'build-evidence') {
  mkdirSync('test-results/architecture', { recursive: true });
  writeFileSync('test-results/architecture/build.json', JSON.stringify({ version: 1, fingerprint: sourceFingerprint(), htmlSha256: artifactDigest() }, null, 2));
  console.log('Portable build evidence recorded for this source tree.');
} else if ((process.argv[2] ?? 'check') === 'check') {
  checkBrowserValidationScope();
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  validateVerificationWorkflow(JSON.parse(readFileSync('docs/project/verification.json', 'utf8')), scripts, readFileSync('.github/workflows/verify.yml', 'utf8'));
  const { previous } = readArchitectureChanges(process.cwd(), process.env.ARCHITECTURE_BASE ?? 'HEAD');
  assert.deepEqual(inspectApplicabilityChanges(previous, moduleMatrix), [], 'Existing applicable goals cannot silently become N/A');
  const cleanupPolicy = JSON.parse(readFileSync('docs/project/code-cleanup.json', 'utf8'));
  for (const exception of cleanupPolicy.exceptions) assert.ok(readFileSync(exception.decision).length, 'Missing duplication decision');
  const runtime = currentVersionFiles().filter(file => !file.replaceAll('\\', '/').startsWith('scripts/'));
  assert.deepEqual(inspectSourceDuplication(runtime.map(file => ({ file, source: readFileSync(file, 'utf8') })), cleanupPolicy), [], 'Duplicate function implementations require consolidation or an exact reviewed exception');
  register('../scripts/lib/tsx-loader.mjs', import.meta.url);
  const { builtInPlugins } = await import('../src/plugins/index.ts');
  const { CHECKED_QUERIES } = await import('../src/protocols/messages.ts');
  validatePluginResponsibilities(moduleMatrix, builtInPlugins.map(plugin => plugin.manifest));
  const namespaces = new Set(builtInPlugins.flatMap(plugin => plugin.manifest.namespaces));
  const violations = sourceFiles().flatMap(file => inspectArchitectureSource(file, readFileSync(file, 'utf8'), namespaces, new Set(CHECKED_QUERIES)));
  assert.deepEqual(violations, [], 'Architecture goal violations');
  const retired = currentVersionFiles().flatMap(file => inspectCurrentVersionSource(file, readFileSync(file, 'utf8')));
  assert.deepEqual(retired, [], 'Current application must not retain retired contracts or deprecated declarations');
  assert.deepEqual(inspectCurrentVersionScripts(JSON.parse(readFileSync('package.json', 'utf8')).scripts), [], 'Current application must expose one canonical development, start and deployment entry');
  assert.deepEqual(weakProtocolContracts(), [], 'Every public protocol must declare concrete inputs and results');
  console.log('Ten architecture goals: source rules, concrete protocols and acceptance map checked.');
  console.log(`Module acceptance: ${moduleMatrix.modules.length} modules cover ${sourceOwners.size} runtime files with explicit ten-goal decisions.`);
} else {
  assert.equal(process.argv[2], 'report');
  const profiles = [...new Set(matrix.goals.flatMap(goal => goal.evidence.map(([profile]) => profile)))];
  const evidence = Object.fromEntries(profiles.map(profile => {
    const file = `test-results/architecture/${profile}.json`;
    return [profile, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined];
  }));
  const fingerprint = sourceFingerprint();
  const goals = assessGoalEvidence(matrix, evidence, fingerprint);
  const modules = assessModuleEvidence(moduleMatrix, evidence, fingerprint);
  const failedModules = modules.filter(module => !module.passed);
  if (failedModules.length) {
    for (const goal of goals) {
      goal.passed = false;
      goal.failures.push('Module acceptance failed: ' + failedModules.map(module => module.id).join(', '));
    }
  }
  for (const stage of ['typecheck', 'lint', 'test']) {
    const file = `test-results/architecture/stage-${stage}.json`;
    const result = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
    if (!result || !result.passed || result.fingerprint !== fingerprint) {
      for (const goal of goals) { goal.passed = false; goal.failures.push(stage + ': full gate is missing or stale'); }
    }
  }
  const buildFile = 'test-results/architecture/build.json';
  const build = existsSync(buildFile) ? JSON.parse(readFileSync(buildFile, 'utf8')) : undefined;
  if (!build || build.fingerprint !== fingerprint || build.htmlSha256 !== artifactDigest()) {
    for (const goal of goals) { goal.passed = false; goal.failures.push('Portable artifact was not built from this tested source tree'); }
  }
  mkdirSync('test-results/architecture', { recursive: true });
  const createdAt = new Date().toISOString();
  writeFileSync('test-results/architecture/modules.json', JSON.stringify({ version: 1, fingerprint, createdAt,
    scope: moduleMatrix.scope, evidence: moduleMatrix.evidence, modules }, null, 2));
  writeFileSync('test-results/architecture/modules.md', moduleReportMarkdown(modules, fingerprint));
  writeFileSync('test-results/architecture/goals.json', JSON.stringify({ version: 1, fingerprint, createdAt, scope: matrix.scope, goals,
    moduleSummary: { total: modules.length, passed: modules.filter(module => module.passed).length, failed: failedModules.map(module => module.id) } }, null, 2));
  for (const goal of goals) console.log(`${goal.passed ? 'PASS' : 'FAIL'} ${goal.id} ${goal.name}${goal.failures.length ? ': ' + goal.failures.join('; ') : ''}`);
  console.log(`Module acceptance: ${modules.length - failedModules.length}/${modules.length} passed; detailed cases and N/A reasons recorded in modules.json and modules.md.`);
  assert.ok(goals.every(goal => goal.passed), 'Ten-goal acceptance is incomplete');
}

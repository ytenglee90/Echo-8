import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessGoalEvidence,checkBrowserValidationScope,declaredTestNames,inspectArchitectureSource,validateBrowserTargets,validateGoalMatrix,weakProtocolContracts } from '../tools/lib/architecture-goals.mjs';

const matrix: { version: number; goals: Array<{id: string; name: string; criterion: string; evidence: string[][]}> } = JSON.parse(readFileSync('docs/project/architecture-acceptance.json', 'utf8'));

test('all public command, query and capability protocols have concrete inputs and results', () => {
  assert.deepEqual(weakProtocolContracts(), []);
});
test('browser validation and CI keep one Chromium target and reject an unapproved engine', () => {
  checkBrowserValidationScope();
  validateBrowserTargets(['Desktop Chrome']);
  assert.throws(() => validateBrowserTargets(['unapproved engine']), /Only the Chromium/u);
});
test('ten-goal source rules reject semantic business coupling, unmanaged listeners and fabricated query results', () => {
  const namespaces = new Set(['textContentChunk']);
  const checked = new Set(['editor.state']);
  assert.equal(inspectArchitectureSource('src/core/example.ts', "const namespace = 'textContentChunk';", namespaces, checked)[0].rule, 'core-business-namespace');
  assert.equal(inspectArchitectureSource('src/plugins/example/view.tsx', "window.addEventListener('click', listener);", namespaces, checked)[0].rule, 'unmanaged-global-listener');
  assert.equal(inspectArchitectureSource('src/plugins/example/model.ts', "client.ask<string>('editor.state');", namespaces, checked)[0].rule, 'caller-selected-query-result');
  assert.deepEqual(inspectArchitectureSource('src/core/example.ts', 'const namespace = policy.namespace;', namespaces, checked), []);
});

test('ten-goal acceptance rejects missing, skipped, failed and stale evidence instead of trusting checked boxes', () => {
  validateGoalMatrix(matrix);
  const profiles = [...new Set(matrix.goals.flatMap((goal: { evidence: string[][] }) => goal.evidence.map(([profile]) => profile)))];
  const evidence = Object.fromEntries(profiles.map(profile => [profile, { fingerprint: 'current', unchanged: true, outcome: 'passed', tests: [] as Array<{file: string; name: string; status: string}> }]));
  for (const goal of matrix.goals) for (const [profile, file] of goal.evidence) {
    for (const name of declaredTestNames(file)) evidence[profile].tests.push({ file, name, status: 'passed' });
  }
  assert.ok(assessGoalEvidence(matrix, evidence, 'current').every((goal: {passed: boolean}) => goal.passed));
  const missing = structuredClone(evidence); delete missing.hosted;
  assert.ok(assessGoalEvidence(matrix, missing, 'current').some((goal: {passed: boolean}) => !goal.passed));
  for (const status of ['skipped', 'failed']) {
    const changed = structuredClone(evidence);
    changed.unit.tests.find(value => value.file === 'tests/checkpoint-preparation.test.ts')!.status = status;
    assert.ok(assessGoalEvidence(matrix, changed, 'current').some((goal: {passed: boolean}) => !goal.passed));
  }
  assert.ok(assessGoalEvidence(matrix, evidence, 'new-source').every((goal: {passed: boolean}) => !goal.passed));
});

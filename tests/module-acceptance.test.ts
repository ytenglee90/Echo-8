import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessModuleEvidence, moduleSourceFiles, moduleSourceOwners, validateModuleMatrix, validatePluginResponsibilities } from '../tools/lib/module-acceptance.mjs';

const matrix = JSON.parse(readFileSync('docs/project/module-acceptance.json', 'utf8'));
type ModuleResult = { id: string; passed: boolean };

test('module acceptance refuses omissions, duplicate owners, unexplained waivers and invented evidence', () => {
  validateModuleMatrix(matrix);
  const omitted = structuredClone(matrix);
  omitted.modules = omitted.modules.filter((module: { id: string }) => module.id !== 'text-node');
  assert.throws(() => validateModuleMatrix(omitted), /Missing plugin review|own review|catalog module/u);
  const duplicate = structuredClone(matrix);
  duplicate.modules[0].sources.push('src/plugins/text-node');
  assert.throws(() => validateModuleMatrix(duplicate), /exactly one owner/u);
  const waiver = structuredClone(matrix);
  waiver.modules[0].goals.G01 = { notApplicable: '' };
  assert.throws(() => validateModuleMatrix(waiver), /Explain non-applicability/u);
  const invented = structuredClone(matrix);
  invented.modules[0].goals.G01.evidence = ['fabricated-proof'];
  assert.throws(() => validateModuleMatrix(invented), /Unknown evidence/u);
  assert.throws(() => moduleSourceOwners(matrix, [...moduleSourceFiles(), 'src/unowned-runtime.ts']), /exactly one owner/u);
  assert.throws(() => moduleSourceOwners(matrix, [...moduleSourceFiles(), 'src/plugins/unreviewed-business/logic.ts']), /exactly one owner/u);
  const lifecycle = structuredClone(matrix);
  lifecycle.modules.find((module: { id: string }) => module.id === 'text-node').goals.G03 = { notApplicable: '试图把业务插件的生命周期检查归入不适用。' };
  assert.throws(() => validateModuleMatrix(lifecycle), /Required responsibility cannot be waived/u);
  const visible = structuredClone(matrix);
  visible.modules.find((module: { id: string }) => module.id === 'text-node').goals.G07 = { notApplicable: '试图忽略实际存在的可视界面贡献和布局职责。' };
  assert.throws(() => validatePluginResponsibilities(visible, [{ id: 'text-node', ui: ['node'], namespaces: [], namespaceDomains: {}, sessionOnlyWorkspace: {} }]), /UI owner must verify/u);
});

test('module acceptance requires the named case to pass in a complete suite of the same source', () => {
  const fingerprint = 'fixture-current-source';
  const records: Record<string, { fingerprint: string; unchanged: boolean; outcome: string; tests: Array<{ file: string; name: string; status: string }> }> = {};
  for (const reference of Object.values(matrix.evidence) as Array<{ profile: string; file: string; tests: string[] }>) {
    const suite = records[reference.profile] ??= { fingerprint, unchanged: true, outcome: 'passed', tests: [] };
    for (const name of reference.tests) if (!suite.tests.some(test => test.file === reference.file && test.name === name)) {
      suite.tests.push({ file: reference.file, name, status: 'passed' });
    }
  }
  assert.ok(assessModuleEvidence(matrix, records, fingerprint).every((module: ModuleResult) => module.passed));
  assert.ok(assessModuleEvidence(matrix, records, 'other-source').every((module: ModuleResult) => !module.passed));
  assert.ok(assessModuleEvidence(matrix, {}, fingerprint).every((module: ModuleResult) => !module.passed));
  const reference = matrix.evidence['text-node.lifecycle'];
  for (const status of ['skipped', 'failed']) {
    const invalid = structuredClone(records);
    invalid.unit.tests.find(test => test.file === reference.file && test.name === reference.tests[0])!.status = status;
    assert.equal(assessModuleEvidence(matrix, invalid, fingerprint).find((module: ModuleResult) => module.id === 'text-node')!.passed, false);
    const unrelated = structuredClone(records);
    unrelated.unit.tests.push({ file: 'tests/another-current-feature.test.ts', name: 'not referenced by this module', status });
    assert.equal(assessModuleEvidence(matrix, unrelated, fingerprint).find((module: ModuleResult) => module.id === 'text-node')!.passed, false);
  }
});

test('module acceptance cannot waive data handoffs, UI ports or host contracts because they lack their own backend', () => {
  const responsibilities: Array<[string, string]> = [
    ['core', 'G08'], ['core.plugin-context', 'G07'], ['core.plugin-context', 'G08'],
    ['transactions', 'G08'], ['clipboard', 'G08'], ['services.actions', 'G08'],
    ['host', 'G09'], ['bootstrap', 'G08'], ['book-library', 'G08'],
    ['protocols', 'G07'], ['protocols', 'G09'], ['shell', 'G09'], ['cloud-wire', 'G09'],
  ];
  for (const [id, goal] of responsibilities) {
    const invalid = structuredClone(matrix);
    const owner = invalid.modules.find((module: { id: string }) => module.id === id);
    assert.ok(owner.goals[goal].evidence.length, `${id}:${goal} must name verification cases`);
    owner.goals[goal] = { notApplicable: '没有独立数据库或 JSX，试图把真实的数据交接或替换契约归为不适用。' };
    assert.throws(() => validateModuleMatrix(invalid), /Required responsibility cannot be waived/u, `${id}:${goal}`);
  }
});

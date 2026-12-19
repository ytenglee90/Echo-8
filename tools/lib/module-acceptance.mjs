import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

export const GOAL_IDS = Array.from({ length: 10 }, (_, index) => `G${String(index + 1).padStart(2, '0')}`);
const codeFile = /\.(?:[cm]?[jt]sx?|css|sql)$/u;
const normalize = file => file.replaceAll('\\', '/');
// These owners implement transfer or replacement contracts even when they have
// no database, renderer, or external connection of their own (ADR-0284).
const requiredOwnerGoals = {
  core: ['G08'],
  'core.plugin-context': ['G07', 'G08'],
  transactions: ['G08'],
  clipboard: ['G08'],
  'services.actions': ['G08'],
  host: ['G09'],
  bootstrap: ['G08'],
  'book-library': ['G08'],
  protocols: ['G07', 'G09'],
  shell: ['G09'],
  'cloud-wire': ['G09'],
};

export function moduleSourceFiles() {
  return ['src', 'app', 'cloud'].flatMap(root => readdirSync(root, { recursive: true })
    .filter(file => codeFile.test(file)).map(file => normalize(path.join(root, file)))).sort();
}

export function moduleSourceOwners(matrix, files = moduleSourceFiles()) {
  const owners = new Map();
  for (const file of files) {
    const matches = matrix.modules.flatMap(module => module.sources
      .filter(source => file === source || file.startsWith(source + '/'))
      .map(source => ({ id: module.id, specificity: source.length })));
    const specificity = Math.max(...matches.map(match => match.specificity));
    const selected = [...new Set(matches.filter(match => match.specificity === specificity).map(match => match.id))];
    assert.equal(selected.length, 1, `Runtime source must have exactly one owner: ${file} (${selected.join(', ')})`);
    owners.set(file, selected[0]);
  }
  return owners;
}

export function validateModuleMatrix(matrix, catalog = JSON.parse(readFileSync('docs/project/module-catalog.json', 'utf8'))) {
  assert.equal(matrix.version, 1);
  assert.ok(matrix.scope && matrix.modules?.length && matrix.evidence);
  const catalogIds = new Set(catalog.modules.map(module => module.id));
  const ids = new Set();
  const coveredCatalog = new Set();
  for (const [id, evidence] of Object.entries(matrix.evidence)) {
    assert.ok(['unit', 'hosted', 'portable', 'performance'].includes(evidence.profile), `Invalid evidence profile: ${id}`);
    assert.ok(typeof evidence.file === 'string' && !path.isAbsolute(evidence.file) && !evidence.file.includes('..') &&
      readFileSync(evidence.file).length, `Invalid evidence file: ${id}`);
    assert.ok(evidence.tests?.length && new Set(evidence.tests).size === evidence.tests.length &&
      evidence.tests.every(name => typeof name === 'string' && name.trim()), `Evidence must identify actual cases: ${id}`);
  }
  for (const module of matrix.modules) {
    assert.ok(module.id && !ids.has(module.id), `Duplicate module: ${module.id}`);
    ids.add(module.id);
    assert.ok(['plugin', 'kernel', 'foundation'].includes(module.kind));
    assert.ok(module.responsibility?.length >= 8 && module.review?.length >= 12, `Missing module review: ${module.id}`);
    assert.ok(module.sources?.length && new Set(module.sources).size === module.sources.length);
    for (const source of module.sources) {
      assert.ok(source === normalize(source) && !path.isAbsolute(source) && !source.includes('..') &&
        /^(?:src|app|cloud)(?:\/|$)/u.test(source), `Invalid module source: ${module.id}:${source}`);
      assert.ok(statSync(source).isDirectory() || codeFile.test(source), `Invalid runtime source: ${source}`);
    }
    assert.ok(module.catalog?.length, `Missing catalog attribution: ${module.id}`);
    for (const id of module.catalog) {
      assert.ok(catalogIds.has(id), `Unknown catalog module: ${id}`);
      coveredCatalog.add(id);
    }
    assert.deepEqual(Object.keys(module.goals).sort(), GOAL_IDS, `Every module must decide all ten goals: ${module.id}`);
    for (const [id, goal] of Object.entries(module.goals)) {
      if (goal.notApplicable !== undefined) {
        assert.ok(typeof goal.notApplicable === 'string' && goal.notApplicable.trim().length >= 12 &&
          !goal.evidence && !goal.criterion, `Explain non-applicability, never silently waive: ${module.id}:${id}`);
      } else {
        assert.ok(goal.criterion?.trim().length >= 12 && goal.evidence?.length, `Missing criterion/evidence: ${module.id}:${id}`);
        for (const evidence of goal.evidence) assert.ok(Object.hasOwn(matrix.evidence, evidence), `Unknown evidence: ${module.id}:${id}:${evidence}`);
      }
    }
    assert.ok(!module.goals.G10.notApplicable, `Verification applies to every module: ${module.id}`);
    const required = module.kind === 'plugin' ? ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G09', 'G10'] : ['G01', 'G02', 'G05', 'G10'];
    for (const id of new Set([...required, ...(requiredOwnerGoals[module.id] ?? [])])) {
      assert.ok(!module.goals[id].notApplicable, `Required responsibility cannot be waived: ${module.id}:${id}`);
    }
  }
  assert.deepEqual([...coveredCatalog].sort(), [...catalogIds].sort(), 'Every catalog module needs an explicit review');
  const owners = moduleSourceOwners(matrix);
  for (const module of matrix.modules) assert.ok([...owners.values()].includes(module.id), `Module has no runtime source: ${module.id}`);
  for (const module of catalog.modules.filter(module => module.kind === 'plugin')) {
    assert.ok(matrix.modules.some(row => row.id === module.id && row.kind === 'plugin'), `Missing plugin review: ${module.id}`);
    assert.equal(owners.get(module.path), module.id, `Plugin entry belongs to its own review: ${module.id}`);
  }
  return owners;
}

export function validatePluginResponsibilities(matrix, manifests) {
  for (const manifest of manifests) {
    const module = matrix.modules.find(module => module.id === manifest.id && module.kind === 'plugin');
    assert.ok(module, `Missing plugin review: ${manifest.id}`);
    if (manifest.ui.length) assert.ok(!module.goals.G07.notApplicable, `A UI owner must verify UI replacement: ${manifest.id}`);
    const persistent = manifest.namespaces.some(namespace =>
      manifest.namespaceDomains[namespace] === 'document' || manifest.sessionOnlyWorkspace[namespace] !== true);
    if (persistent) assert.ok(!module.goals.G08.notApplicable, `A persistent owner must verify data transfer: ${manifest.id}`);
  }
}

export function assessModuleEvidence(matrix, records, fingerprint) {
  const ownership = validateModuleMatrix(matrix);
  const evidenceFailures = new Map(Object.entries(matrix.evidence).map(([id, reference]) => {
    const record = records[reference.profile];
    const failures = [];
    if (!record || record.fingerprint !== fingerprint || !record.unchanged || record.outcome !== 'passed' ||
      !record.tests.length || record.tests.some(test => test.status !== 'passed')) {
      failures.push(`${reference.profile}: suite is missing, failed or stale`);
    } else {
      for (const name of reference.tests) {
        const cases = record.tests.filter(test => test.file === reference.file && test.name === name);
        if (!cases.length || cases.some(test => test.status !== 'passed')) failures.push(`${reference.file}: ${name} missing, skipped or failed`);
      }
    }
    return [id, failures];
  }));
  return matrix.modules.map(module => {
    const goals = GOAL_IDS.map(id => {
      const criterion = module.goals[id];
      if (criterion.notApplicable !== undefined) return { id, status: 'not-applicable', reason: criterion.notApplicable, failures: [] };
      const failures = [...new Set(criterion.evidence.flatMap(id => evidenceFailures.get(id)))];
      return { id, status: failures.length ? 'failed' : 'passed', criterion: criterion.criterion, evidence: criterion.evidence, failures };
    });
    return { id: module.id, kind: module.kind, responsibility: module.responsibility, review: module.review,
      files: [...ownership].filter(([, owner]) => owner === module.id).map(([file]) => file),
      passed: goals.every(goal => goal.status !== 'failed'), goals };
  });
}

export function moduleReportMarkdown(modules, fingerprint) {
  const text = ['# 逐模块十大目标验收', '', `源码摘要：${fingerprint}`, '',
    'PASS 表示适用判据和指定实测均通过；N/A 的职责原因见对应模块明细。任何 FAIL 都阻止总报告达标。', '',
    '| 模块 | 类别 | 文件数 | ' + GOAL_IDS.join(' | ') + ' |',
    '|---|---|---|' + GOAL_IDS.map(() => '---').join('|') + '|'];
  for (const module of modules) text.push(`| ${module.id} | ${module.kind} | ${module.files.length} | ${module.goals.map(goal => goal.status === 'passed' ? 'PASS' : goal.status === 'not-applicable' ? 'N/A' : 'FAIL').join(' | ')} |`);
  for (const module of modules) {
    text.push('', `## ${module.id}`, '', module.responsibility, '', module.review, '', '| 目标 | 结果 | 判据或不适用原因 | 证据 |', '|---|---|---|---|');
    for (const goal of module.goals) text.push(`| ${goal.id} | ${goal.status} | ${goal.criterion ?? goal.reason} | ${(goal.evidence ?? []).join(', ')}${goal.failures.length ? ': ' + goal.failures.join('; ') : ''} |`);
  }
  return text.join('\n') + '\n';
}

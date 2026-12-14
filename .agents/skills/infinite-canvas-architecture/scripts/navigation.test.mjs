import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';
import { checkLinks } from './check-reference-links.mjs';
import { entryText } from './global-entry.mjs';
import { decisions, home, loadProject, renderMaps, route, validateCoverage } from './navigation.mjs';

const project = loadProject();
const plan = (mode, ...topics) => route(project, mode, topics);
const primary = result => result.primary.map(item => item.id);
const owners = result => result.owners.map(owner => owner.id);

test('analysis of a workflow never schedules writes or model checks', () => {
  for (const mode of ['review', 'consult']) {
    const result = plan(mode, 'workflow', 'tools');
    assert.equal(result.readOnly, true);
    assert.deepEqual(result.suggestedChecks, []);
    assert.ok(result.evidence.includes('tests/ai-unified-settings.test.ts'));
    assert.ok(result.evidence.every(file => file.endsWith('.ts')));
    assert.ok(primary(result).includes('0273') && primary(result).includes('0262'));
    assert.ok(result.related.includes('0272') && !primary(result).includes('0272'));
  }
});

test('Markdown counts and export retain their separate owners and old-reader coverage', () => {
  const result = plan('fix', 'markdown', 'files', 'markdown');
  for (const id of ['text-node', 'editor', 'statistics', 'import-export']) assert.ok(owners(result).includes(id));
  assert.equal(owners(result).length, new Set(owners(result)).size);
  assert.ok(primary(result).includes('0270') && result.related.includes('0269'));
  assert.ok(result.suggestedChecks.includes('tests/markdown-export-metrics.test.ts'));
  assert.ok(!result.references.some(name => name.startsWith('references/ai/')));
});

test('lost authorization after a book switch routes to identity and journal regressions', () => {
  const result = plan('fix', 'cloud', 'recovery', 'files');
  assert.ok(primary(result).includes('0128') && primary(result).includes('0228'));
  assert.ok(result.suggestedChecks.includes('tests/document-identity.test.ts'));
  assert.ok(result.suggestedChecks.includes('e2e/cloud-reauthorization.spec.ts'));
});

test('AI cancellation includes the engine and bound tool receipts, not deployment', () => {
  const result = plan('ai', 'tools', 'model', 'workflow');
  for (const id of ['0231', '0247', '0267']) assert.ok(primary(result).includes(id));
  assert.ok(result.suggestedChecks.includes('tests/ai-provider-cancellation.test.ts'));
  assert.ok(!result.suggestedChecks.some(name => name.startsWith('deploy')));
});

test('superseded gestures and onboarding cannot guide a new implementation', () => {
  const result = plan('feature', 'connections', 'canvas');
  for (const id of ['0111', '0112', '0118', '0023']) {
    assert.ok(result.history.includes(id));
    assert.ok(![...primary(result), ...result.related].includes(id));
  }
  assert.ok(primary(result).includes('0119') && primary(result).includes('0268'));
});

test('UI, performance, refactor and release select their own boundaries', () => {
  assert.ok(primary(plan('ui')).includes('0261'));
  assert.ok(plan('performance').suggestedChecks.includes('test:performance-browser'));
  assert.ok(plan('refactor').suggestedChecks.includes('tests/architecture-boundary.test.ts'));
  assert.ok(plan('release').suggestedChecks.includes('test:cross-browser'));
  assert.ok(!primary(plan('maintain')).includes('0251'));
});

test('unknown inputs fail closed, including inherited names', () => {
  assert.throws(() => plan('constructor', 'canvas'), /Unknown mode/u);
  assert.throws(() => plan('fix', '__proto__'), /Unknown topic/u);
  assert.throws(() => plan('consult'), /Select/u);
});

test('new, missing, duplicate and incorrectly linked decisions need review', () => {
  const file = 'ADR-0999-NEW.md';
  const row = '| [0999](' + file + ') | New | 有效 |';
  assert.throws(() => decisions('', [file]), /Unindexed/u);
  assert.throws(() => decisions(row, []), /mismatch/u);
  assert.throws(() => decisions(row + '\n' + row, [file]), /Duplicate/u);
  assert.throws(() => decisions(row.replace('[0999]', '[0998]'), [file]), /mismatch/u);
  assert.throws(() => decisions(row.replace('有效', '状态未定'), [file]), /Unknown ADR status/u);
  const records = new Map(project.records).set('0999', { file, id: '0999' });
  assert.throws(() => validateCoverage({ ...project, records }), /Unmapped ADR/u);
});

test('an unmapped plugin, absent script, retired decision or dangling file fails validation', () => {
  const plugins = new Map(project.plugins).set('unassigned', {});
  assert.throws(() => validateCoverage({ ...project, plugins }), /Unmapped plugin/u);
  const commands = { ...project.commands };
  delete commands['test:registrations'];
  assert.throws(() => validateCoverage({ ...project, commands }), /Unknown pnpm/u);
  const topics = structuredClone(project.topics);
  topics.connections.primary.push('0118');
  assert.throws(() => validateCoverage({ ...project, topics }), /Retired primary/u);
  assert.throws(() => checkLinks(path.join(home, 'SKILL.md'), '[x](missing-file.md)'), /Broken reference/u);
});

test('generated maps are deterministic and react to manifest relocation', () => {
  const before = renderMaps(project);
  assert.deepEqual(before, renderMaps(project));
  const plugins = structuredClone(project.plugins);
  plugins.get('editor').file = 'src/plugins/editor/new-location.ts';
  assert.notEqual(renderMaps({ ...project, plugins })['feature-ownership.md'], before['feature-ownership.md']);
});

test('launcher preserves discovery metadata without baking in a personal checkout', () => {
  const text = entryText();
  assert.equal(parse(text.split(/^---$/mu)[1]).name, path.basename(home));
  assert.ok(!text.includes(home));
});

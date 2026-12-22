import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { duplicateFunctionBodies, inspectSourceDuplication } from '../tools/lib/source-duplication.mjs';
import { createArchitectureImpact, inspectApplicabilityChanges, moduleDependencies } from '../tools/lib/architecture-impact.mjs';
import { executeVerificationCommands, validateVerificationWorkflow } from '../tools/lib/verification-workflow.mjs';

type Module = { id: string; sources: string[]; goals: Record<string, { criterion?: string; evidence?: string[]; notApplicable?: string }> };
const matrix: { modules: Module[]; evidence: Record<string, { file: string }> } = JSON.parse(readFileSync('docs/project/module-acceptance.json', 'utf8'));
const workflow = readFileSync('.github/workflows/verify.yml', 'utf8');
const config: { required_checks: string[]; commands: Array<{ id: string; argv: string[] }> } = JSON.parse(readFileSync('docs/project/verification.json', 'utf8'));
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));

test('cleanup refuses new clones, expanded exceptions, changed bodies and stale exceptions', () => {
  const body = '{ const values = [1, 2, 3, 4]; let total = 0; for (const value of values) { total += value * 2; } return total > 0 ? total : values.length; }';
  const sources = ['src/a.ts', 'src/b.ts'].map(file => ({ file, source: 'export function decode() ' + body }));
  const [group] = duplicateFunctionBodies(sources);
  assert.ok(group);
  assert.equal(inspectSourceDuplication(sources, { version: 1, exceptions: [] }).length, 1);
  const policy = { version: 1, exceptions: [{ digest: group.digest, members: group.members,
    reason: 'These functions belong to two independently packaged deployment boundaries.', decision: 'docs/ADR-0287-SCOPED-SIMILARITY-REDUCTION.md' }] };
  assert.deepEqual(inspectSourceDuplication(sources, policy), []);
  assert.ok(inspectSourceDuplication([...sources, { ...sources[0], file: 'src/c.ts' }], policy).length > 0);
  assert.ok(inspectSourceDuplication(sources.map(source => ({ ...source, source: source.source.replace('* 2', '* 3') })), policy).length > 0);
  assert.ok(inspectSourceDuplication(sources.slice(0, 1), policy).length > 0);
  assert.throws(() => inspectSourceDuplication(sources, { version: 1, exceptions: [{ ...policy.exceptions[0], reason: '' }] }), /Explain each/u);
});

test('impact maps new, deleted and test paths and propagates affected consumers', () => {
  const current = structuredClone(matrix);
  const result = createArchitectureImpact(current, ['src/plugins/text-node/new-behavior.ts'], new Map([
    ['editor', new Set(['text-node'])], ['shell', new Set(['editor'])],
  ]));
  assert.deepEqual(new Set(result.modules.map((module: { id: string }) => module.id)), new Set(['text-node', 'editor', 'shell']));
  assert.equal(result.modules.find((module: { id: string }) => module.id === 'editor').reason, 'consumer');
  assert.equal(result.modules.find((module: { id: string }) => module.id === 'text-node').goals.length, 10);
  const removed = structuredClone(current);
  removed.modules.find(module => module.id === 'ui.runtime')!.sources.push('src/ui/removed-adapter.ts');
  assert.ok(createArchitectureImpact(current, ['src/ui/removed-adapter.ts'], new Map(), removed, new Set(['src/ui/removed-adapter.ts'])).modules.some((module: { id: string }) => module.id === 'ui.runtime'));
  assert.ok(createArchitectureImpact(current, ['tests/shared-ui-operations.test.ts']).modules.some((module: { id: string }) => module.id === 'ai-provider'));
  assert.deepEqual(createArchitectureImpact(current, ['src/retired-unknown.ts'], new Map(), undefined, new Set(['src/retired-unknown.ts'])).historicalDeletionsWithoutMatrix, ['src/retired-unknown.ts']);
  assert.throws(() => createArchitectureImpact(current, ['src/plugins/unreviewed-business/model.ts']), /must have an owner/u);
  assert.equal(createArchitectureImpact(current, ['tools/new-check.mjs']).modules.length, current.modules.length);
});

test('a feature cannot downgrade an applicable goal into N/A', () => {
  const changed = structuredClone(matrix);
  changed.modules.find(module => module.id === 'editor')!.goals.G07 = { notApplicable: 'Attempt to hide missing verification as an inapplicable responsibility.' };
  assert.deepEqual(inspectApplicabilityChanges(matrix, changed), ['editor:G07']);
  assert.throws(() => createArchitectureImpact(changed, [], new Map(), matrix), /cannot become N\/A/u);
  assert.deepEqual(inspectApplicabilityChanges(undefined, matrix), []);
});

test('impact follows static imports, re-exports, dynamic imports and inline type dependencies', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'echo8-impact-'));
  try {
    const provider = path.join(directory, 'provider.ts').replaceAll('\\', '/');
    const consumer = path.join(directory, 'consumer.ts').replaceAll('\\', '/');
    writeFileSync(provider, 'export interface Value { id: string };');
    for (const source of ["import type {Value} from './provider.ts';", "export * from './provider.ts';",
      "const load = () => import('./provider.ts');", "type Value = import('./provider.ts').Value;"]) {
      writeFileSync(consumer, source);
      assert.deepEqual(moduleDependencies(new Map([[provider, 'provider'], [consumer, 'consumer']])).get('consumer'), new Set(['provider']));
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('daily verification and CI cannot omit performance, portable or the final architecture report', () => {
  validateVerificationWorkflow(config, scripts, workflow);
  for (const id of ['test:performance-browser', 'build:portable', 'test:portable', 'test:architecture:report']) {
    const incomplete = structuredClone(config);
    incomplete.required_checks = incomplete.required_checks.filter(value => value !== id);
    incomplete.commands = incomplete.commands.filter(command => command.id !== id);
    assert.throws(() => validateVerificationWorkflow(incomplete, scripts, workflow), /required delivery check/u);
  }
  assert.throws(() => validateVerificationWorkflow(config, { ...scripts, 'verify:current': 'node obsolete.mjs' }, workflow));
  assert.throws(() => validateVerificationWorkflow(config, scripts, workflow.replace('run: pnpm run ci:parallel aggregate', 'continue-on-error: true\n        run: pnpm run ci:parallel aggregate')), /optional/u);
  assert.throws(() => validateVerificationWorkflow(config, scripts, workflow.replace('fetch-depth: 0', 'fetch-depth: 1')), /checkout history/u);
});

test('the canonical workflow stops after a real child failure without running later stages', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'echo8-verification-'));
  try {
    const log = path.join(directory, 'calls.txt');
    const command = (id: string, code: number) => ({ id, argv: [process.execPath, '-e',
      'require("node:fs").appendFileSync(process.argv[1],process.argv[2]+"\\n");process.exit(Number(process.argv[3]));', log, id, String(code)] });
    const results: Array<[string, number]> = [];
    await assert.rejects(executeVerificationCommands([command('first', 0), command('failed', 7), command('must-not-run', 0)], {
      resolveCommand: (argv: string[]) => argv, onResult: (id: string, code: number) => { results.push([id, code]); },
    }), /stopped at failed \(exit 7\)/u);
    assert.equal(readFileSync(log, 'utf8'), 'first\nfailed\n');
    assert.deepEqual(results, [['first', 0], ['failed', 7]]);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkAdrIndex, checkLinks, checkSkill } from './lib/project-knowledge.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'echo8-knowledge-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  mkdirSync(path.join(root, 'docs'));
  writeFileSync(path.join(root, 'docs/INDEX.md'), '# Knowledge');
  return root;
}

test('local references and documented commands validate without fetching remote links', t => {
  const root = fixture(t);
  const file = path.join(root, 'AGENTS.md');
  assert.deepEqual(checkLinks(root, file, '[local](docs/INDEX.md#entry) [remote](https://example.invalid) `pnpm run test`'),
    [path.join(root, 'docs/INDEX.md')]);
  assert.throws(() => checkLinks(root, file, '[missing](docs/missing.md)'), /Broken reference/u);
  assert.throws(() => checkLinks(root, file, '[outside](../package.json)'), /Broken reference/u);
  assert.throws(() => checkLinks(root, file, '`pnpm run missing`'), /Invalid documented command/u);
  assert.throws(() => checkLinks(root, file, '`pnpm run constructor`'), /Invalid documented command/u);
});

test('ADR validation rejects incomplete, duplicate, mismatched and unknown decision records', () => {
  const file = 'ADR-0999-EXAMPLE.md';
  const row = '| [0999](' + file + ') | Example | 有效 |';
  assert.equal(checkAdrIndex(row, [file]).get('0999'), file);
  assert.throws(() => checkAdrIndex('', [file]), /Unindexed ADR/u);
  assert.throws(() => checkAdrIndex(row, []), /ADR path mismatch/u);
  assert.throws(() => checkAdrIndex(row + '\n' + row, [file]), /Duplicate ADR/u);
  assert.throws(() => checkAdrIndex(row.replace('[0999]', '[0998]'), [file]), /ADR path mismatch/u);
  assert.throws(() => checkAdrIndex(row.replace('有效', '待定'), [file]), /Unknown ADR status/u);
});
test('fresh source checkout accepts declared build outputs but still rejects unknown missing files', t => {
  const root = fixture(t), base = path.join(root, 'AGENTS.md');
  mkdirSync(path.join(root, 'docs/project'));
  writeFileSync(path.join(root, 'docs/project/verification.json'), JSON.stringify({ delivery: { outputs: ['artifacts/Echo-8.html'] } }));
  assert.deepEqual(checkLinks(root, base, '`artifacts/Echo-8.html`'), [path.join(root, 'artifacts/Echo-8.html')]);
  assert.throws(() => checkLinks(root, base, '`artifacts/unknown.html`'), /Broken reference/u);
  assert.throws(() => checkLinks(root, base, '`src/missing.ts`'), /Broken reference/u);
});

test('skill discovery validates metadata, UI invocation and real knowledge references', t => {
  const root = fixture(t);
  const directory = path.join(root, '.agents/skills/example');
  mkdirSync(path.join(directory, 'agents'), { recursive: true });
  const file = path.join(directory, 'SKILL.md');
  const content = '---\nname: example\ndescription: Project engineering\n---\n[Knowledge](../../../docs/INDEX.md)\n';
  writeFileSync(file, content);
  writeFileSync(path.join(directory, 'agents/openai.yaml'), 'interface:\n  default_prompt: "Use $example"\n');
  assert.equal(checkSkill(root, directory).name, 'example');
  writeFileSync(file, content.replace('docs/INDEX.md', 'docs/missing.md'));
  assert.throws(() => checkSkill(root, directory), /Broken reference/u);
  writeFileSync(file, content.replace('name: example', 'name: other'));
  assert.throws(() => checkSkill(root, directory), /Skill name/u);
  writeFileSync(file, content);
  writeFileSync(path.join(directory, 'agents/openai.yaml'), 'interface:\n  default_prompt: "Use a skill"\n');
  assert.throws(() => checkSkill(root, directory), /Skill prompt/u);
});

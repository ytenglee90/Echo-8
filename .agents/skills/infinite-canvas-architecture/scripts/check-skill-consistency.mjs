import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { checkReferences } from './check-reference-links.mjs';
import { entryText } from './global-entry.mjs';
import { home, loadProject, read, renderMaps, validateCoverage } from './navigation.mjs';

const source = read(path.join(home, 'SKILL.md'));
const metadata = parse(source.split(/^---$/mu)[1]);
assert.equal(metadata.name, path.basename(home));
assert.match(metadata.metadata.version, /^2\.\d+\.\d+$/u);
assert.ok(metadata.description.trim().length > 0 && metadata.description.length <= 1024);
const uiText = read(path.join(home, 'agents/openai.yaml'));
const ui = parse(uiText);
assert.ok(ui.interface.default_prompt.includes('$' + metadata.name));
assert.equal(ui.policy.allow_implicit_invocation, true);
const project = loadProject();
validateCoverage(project);
for (const [file, expected] of Object.entries(renderMaps(project))) {
  if (read(path.join(home, 'maps', file)) !== expected) throw Error('Stale map ' + file + '. Run pnpm run architecture:maps');
}
const count = checkReferences();
console.log('V' + metadata.metadata.version, project.plugins.size, 'plugins,', project.records.size,
  'ADRs,', Object.keys(project.topics).length, 'topics,', count, 'reachable Markdown files');
if (process.argv.includes('--global')) {
  const base = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const target = path.join(base, 'skills', metadata.name);
  if (read(path.join(target, 'SKILL.md')) !== entryText() ||
      read(path.join(target, 'agents/openai.yaml')) !== uiText ||
      fs.existsSync(path.join(target, 'references'))) {
    throw Error('Global launcher differs from this checkout: ' + target);
  }
  console.log('Global launcher matches the repository entry and UI metadata');
}

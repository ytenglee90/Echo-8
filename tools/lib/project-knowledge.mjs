import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

export function checkLinks(root, base, text) {
  const targets = [];
  const scripts = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
  const verification = path.join(root, 'docs/project/verification.json');
  const generated = existsSync(verification) ? JSON.parse(readFileSync(verification, 'utf8')).delivery?.outputs ?? [] : [];
  function check(file) {
    const relative = path.relative(root, file);
    assert.ok(!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..' &&
      (existsSync(file) || generated.includes(relative.replaceAll('\\', '/'))),
      'Broken reference in ' + path.relative(root, base) + ': ' + relative);
    targets.push(file);
  }
  for (const [, target] of text.matchAll(/\[[^\]\n]+\]\(([^)\n]+)\)/gu)) {
    if (!/^(?:https?:|#)/u.test(target)) check(path.resolve(path.dirname(base), target.split('#')[0]));
  }
  for (const [, target] of text.matchAll(/`((?:src|app|cloud|tests|docs|artifacts|public)\/[\w./-]+)`/gu)) {
    check(path.resolve(root, target));
  }
  for (const [, name] of text.matchAll(/`pnpm run ([\w:-]+)`/gu)) {
    assert.ok(Object.hasOwn(scripts, name), 'Invalid documented command: ' + name);
  }
  return targets;
}

export function checkAdrIndex(index, files) {
  const records = new Map();
  for (const line of index.split(/\r?\n/u)) {
    if (!line.startsWith('| [')) continue;
    const match = line.match(/^\| \[(\d{4})\]\((ADR-\d{4}-.+?\.md)\) \| (.+?) \| (.+?) \|\s*$/u);
    assert.ok(match, 'Malformed ADR row: ' + line);
    const [, id, file, , status] = match;
    assert.ok(!records.has(id), 'Duplicate ADR: ' + id);
    assert.ok(file.startsWith('ADR-' + id + '-') && files.includes(file), 'ADR path mismatch: ' + file);
    assert.match(status.replaceAll('**', ''), /^(?:有效|部分|历史|已[由被]\s*\d{4}\s*(?:替代|取代|取消))/u,
      'Unknown ADR status: ' + id);
    records.set(id, file);
  }
  for (const file of files.filter(name => /^ADR-\d{4}-.+\.md$/u.test(name))) {
    assert.equal(records.get(file.slice(4, 8)), file, 'Unindexed ADR: ' + file);
  }
  return records;
}

export function checkSkill(root, directory) {
  const file = path.join(directory, 'SKILL.md');
  const text = readFileSync(file, 'utf8');
  const header = /^---\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/u.exec(text);
  assert.ok(header, 'Missing skill frontmatter: ' + file);
  const metadata = parse(header[1]);
  assert.equal(metadata.name, path.basename(directory), 'Skill name must match its directory');
  assert.match(metadata.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
  assert.ok(metadata.name.length <= 64);
  assert.ok(typeof metadata.description === 'string' && metadata.description.trim() && metadata.description.length <= 1024,
    'Missing or invalid skill description');
  checkLinks(root, file, text.slice(header[0].length));
  const uiFile = path.join(directory, 'agents/openai.yaml');
  if (existsSync(uiFile)) {
    const ui = parse(readFileSync(uiFile, 'utf8'));
    assert.ok(ui.interface.default_prompt.includes('$' + metadata.name), 'Skill prompt must name its skill');
    if (ui.policy?.allow_implicit_invocation !== undefined) {
      assert.equal(typeof ui.policy.allow_implicit_invocation, 'boolean');
    }
  }
  return metadata;
}

export function checkProjectKnowledge(root) {
  const documents = ['AGENTS.md', 'GEMINI.md', 'docs/INDEX.md', 'docs/CONSTITUTION.md',
    'docs/DEVELOPMENT.md', 'docs/HANDOFF-2026-11-06.md', 'docs/HANDOFF-2026-12-08.md',
    '.agents/rules/00-echo-8-architecture.md', '.agents/workflows/verify-echo-8.md'];
  for (const directory of ['project', 'governance', 'knowledge', 'templates']) {
    const folder = path.join('docs', directory);
    for (const file of readdirSync(path.join(root, folder), { recursive: true })) {
      if (file.endsWith('.md')) documents.push(path.join(folder, file));
    }
  }
  for (const doc of documents) checkLinks(root, path.join(root, doc), readFileSync(path.join(root, doc), 'utf8'));
  const records = checkAdrIndex(readFileSync(path.join(root, 'docs/ADR-INDEX.md'), 'utf8'),
    readdirSync(path.join(root, 'docs')));
  const skillsRoot = path.join(root, '.agents/skills');
  const skills = readdirSync(skillsRoot).filter(name => statSync(path.join(skillsRoot, name)).isDirectory())
    .map(name => checkSkill(root, path.join(skillsRoot, name)));
  const catalog = JSON.parse(readFileSync(path.join(root, 'docs/project/skill-catalog.json'), 'utf8'));
  for (const metadata of skills) {
    const entry = catalog.skills.find(row => row.source === `.agents/skills/${metadata.name}/SKILL.md`);
    assert.ok(entry && entry.status === 'allowed', 'Unreviewed project skill: ' + metadata.name);
  }
  for (const entry of catalog.skills.filter(row => row.source.startsWith('.agents/skills/') && row.status !== 'retired')) {
    assert.ok(skills.some(metadata => entry.source === `.agents/skills/${metadata.name}/SKILL.md`),
      'Missing registered project skill: ' + entry.source);
  }
  return { documents, records, skills };
}

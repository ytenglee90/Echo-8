import fs from 'node:fs';
import path from 'node:path';
import { home, read, root } from './navigation.mjs';

export function checkLinks(base, text) {
  const targets = [];
  function check(file) {
    const relative = path.relative(root, file);
    if (path.isAbsolute(relative) || relative.split(path.sep)[0] === '..' || !fs.existsSync(file)) {
      throw Error('Broken reference in ' + path.relative(home, base) + ': ' + relative);
    }
    targets.push(file);
  }
  for (const [, target] of text.matchAll(/\[[^\]\n]+\]\(([^)\n]+)\)/gu)) {
    if (!/^(?:https?:|#)/u.test(target)) check(path.resolve(path.dirname(base), target.split('#')[0]));
  }
  for (const [, target] of text.matchAll(/`((?:src|app|cloud|tests|docs|artifacts|public)\/[\w./-]+)`/gu)) {
    check(path.resolve(root, target));
  }
  for (const [, name] of text.matchAll(/`pnpm run ([\w:-]+)`/gu)) {
    if (!Object.hasOwn(JSON.parse(read(path.join(root, 'package.json'))).scripts, name)) {
      throw Error('Invalid documented command: ' + name);
    }
  }
  return targets;
}

export function checkReferences() {
  const visited = new Set();
  function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    for (const target of checkLinks(file, read(file))) {
      if (target.startsWith(home) && target.endsWith('.md')) visit(target);
    }
  }
  visit(path.join(home, 'SKILL.md'));
  for (const file of fs.readdirSync(home, { recursive: true })) {
    if (file.endsWith('.md') && !visited.has(path.join(home, file))) throw Error('Unreachable reference: ' + file);
  }
  return visited.size;
}

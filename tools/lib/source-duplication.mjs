import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import ts from 'typescript';

export function duplicateFunctionBodies(sources) {
  const groups = new Map();
  for (const { file, source } of sources) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body)) {
        const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, node.body.getText(tree));
        const tokens = [];
        while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) tokens.push(scanner.getTokenText());
        if (tokens.length >= 35) {
          const digest = createHash('sha256').update(tokens.join('\0')).digest('hex');
          const group = groups.get(digest) ?? [];
          group.push({ file: file.replaceAll('\\', '/'), name: node.name?.getText(tree) ?? '<anonymous>',
            line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, tokens: tokens.length });
          groups.set(digest, group);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return [...groups].filter(([, members]) => members.length > 1).map(([digest, members]) => ({ digest, members }));
}

export function inspectSourceDuplication(sources, policy) {
  assert.equal(policy.version, 1);
  assert.ok(Array.isArray(policy.exceptions));
  const keys = new Set();
  const memberKey = members => members.map(m => m.file + ':' + m.name).sort().join('\0');
  for (const exception of policy.exceptions) {
    assert.match(exception.digest, /^[a-f0-9]{64}$/u);
    assert.ok(!keys.has(exception.digest), 'Duplicate duplication exception');
    keys.add(exception.digest);
    assert.ok(exception.reason?.trim().length >= 20 && /^docs\/ADR-\d{4}-.+\.md$/u.test(exception.decision), 'Explain each duplication exception');
    assert.ok(exception.members?.length >= 2 && exception.members.every(m =>
      /^(src|app|cloud)\//u.test(m.file) && !m.file.includes('..') && !/[?*]/u.test(m.file) && m.name), 'Exceptions must name exact functions');
  }
  const duplicates = duplicateFunctionBodies(sources);
  const violations = duplicates.filter(group => !policy.exceptions.some(exception =>
    exception.digest === group.digest && memberKey(exception.members) === memberKey(group.members)));
  for (const exception of policy.exceptions) {
    if (!duplicates.some(group => group.digest === exception.digest && memberKey(group.members) === memberKey(exception.members))) {
      violations.push({ rule: 'stale-duplication-exception', digest: exception.digest, members: exception.members });
    }
  }
  return violations;
}

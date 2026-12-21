import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export function readArchitectureChanges(root, reference = 'HEAD') {
  if (/^0{40}$/u.test(reference)) reference = 'HEAD'; // A first push has no earlier commit.
  const git = args => execFileSync('git', ['-c', 'core.safecrlf=false', ...args], {
    cwd: root, encoding: 'utf8', maxBuffer: 20_000_000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = git(['rev-parse', '--verify', '--end-of-options', reference + '^{commit}']).trim();
  const files = [...new Set([...git(['diff', '--name-only', '-z', base, '--']).split('\0'),
    ...git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0')].filter(Boolean))].sort();
  let previous;
  try { previous = JSON.parse(git(['show', base + ':docs/project/module-acceptance.json'])); } catch { /* First adoption has no prior matrix. */ }
  return { base, files, previous, deletedFiles: new Set(files.filter(file => !existsSync(path.join(root, file)))) };
}

export function inspectApplicabilityChanges(previous, current) {
  if (!previous) return [];
  return previous.modules.flatMap(before => {
    const after = current.modules.find(module => module.id === before.id);
    if (!after) return [];
    return Object.entries(before.goals).filter(([id, goal]) => !goal.notApplicable && after.goals[id]?.notApplicable)
      .map(([id]) => before.id + ':' + id);
  });
}

export function moduleDependencies(owners) {
  const dependencies = new Map();
  for (const [file, owner] of owners) {
    if (!/\.[cm]?[jt]sx?$/u.test(file)) continue;
    const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const add = specifier => {
      specifier = specifier.split(/[?#]/u)[0];
      if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return;
      const resolved = specifier.startsWith('@/') ? specifier.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      const target = [resolved, ...['.ts', '.tsx', '.js', '/index.ts', '/index.tsx'].map(ext => resolved + ext)].find(file => owners.has(file));
      const provider = target && owners.get(target);
      if (provider && provider !== owner) {
        const set = dependencies.get(owner) ?? new Set(); set.add(provider); dependencies.set(owner, set);
      }
    };
    function visit(node) {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) add(node.moduleSpecifier.text);
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) add(node.arguments[0].text);
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) add(node.argument.literal.text);
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return dependencies;
}

export function createArchitectureImpact(matrix, changes, dependencies = new Map(), previous, deletedFiles = new Set()) {
  const regressions = inspectApplicabilityChanges(previous, matrix);
  assert.deepEqual(regressions, [], 'An existing applicable goal cannot become N/A in a feature change');
  const direct = new Set(), testOwners = new Set(), historicalDeletionsWithoutMatrix = [];
  const resolveOwner = (file, modules) => modules.flatMap(module => module.sources
    .filter(source => file === source || file.startsWith(source + '/')).map(source => ({ id: module.id, length: source.length })))
    .sort((a, b) => b.length - a.length)[0]?.id;
  for (const file of changes) {
    if (/^(src|app|cloud)\/.*\.(?:[cm]?[jt]sx?|css|sql)$/u.test(file)) {
      const owner = deletedFiles.has(file) ? resolveOwner(file, previous?.modules ?? []) ?? resolveOwner(file, matrix.modules) :
        resolveOwner(file, matrix.modules);
      if (!owner && deletedFiles.has(file) && !previous) {
        historicalDeletionsWithoutMatrix.push(file); continue;
      }
      assert.ok(owner, 'Changed runtime file must have an owner: ' + file);
      if (matrix.modules.some(module => module.id === owner)) direct.add(owner);
    }
    for (const [id, evidence] of Object.entries(matrix.evidence)) if (evidence.file === file) {
      for (const module of matrix.modules) if (Object.values(module.goals).some(goal => goal.evidence?.includes(id))) testOwners.add(module.id);
    }
  }
  const global = changes.some(file => /^(?:tools\/|\.github\/|playwright.*\.config\.ts$|vite.*\.config\.ts$|package\.json$|pnpm-lock\.yaml$|docs\/project\/(?:module-|architecture-|verification|code-cleanup))/u.test(file));
  const affected = new Set(global ? matrix.modules.map(module => module.id) : [...direct, ...testOwners]);
  let added = true;
  while (added) { added = false; for (const [consumer, providers] of dependencies) if (!affected.has(consumer) && [...providers].some(id => affected.has(id))) { affected.add(consumer); added = true; } }
  return { global, changedFiles: changes, historicalDeletionsWithoutMatrix, modules: matrix.modules.filter(module => affected.has(module.id)).map(module => ({
    id: module.id, responsibility: module.responsibility, reason: direct.has(module.id) ? 'source' : testOwners.has(module.id) ? 'evidence' : global ? 'validation-infrastructure' : 'consumer',
    goals: Object.entries(module.goals).map(([id, goal]) => ({ id, ...(goal.notApplicable ? { notApplicable: goal.notApplicable } : {
      criterion: goal.criterion, evidence: goal.evidence.map(key => ({ key, ...matrix.evidence[key] })),
    }) })),
  })) };
}

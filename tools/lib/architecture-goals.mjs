import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export function inspectArchitectureSource(file, source, namespaces, checkedQueries) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const violations = [];
  const add = (node, rule) => violations.push({ file, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, rule });
  const core = file.replaceAll('\\', '/').startsWith('src/core/');
  const feature = /^src\/plugins\/[^/]+\//u.test(file.replaceAll('\\', '/'));
  function visit(node) {
    if (core && ts.isStringLiteral(node) && !ts.isLiteralTypeNode(node.parent) && namespaces.has(node.text)) add(node, 'core-business-namespace');
    if (feature && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (method === 'addEventListener' && ['window', 'document', 'globalThis'].includes(node.expression.expression.getText(tree))) add(node, 'unmanaged-global-listener');
      if (method === 'ask' && node.typeArguments?.length && ts.isStringLiteral(node.arguments[0]) && checkedQueries.has(node.arguments[0].text)) add(node, 'caller-selected-query-result');
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return violations;
}

export function validateGoalMatrix(matrix) {
  assert.equal(matrix.version, 1);
  assert.deepEqual(matrix.goals.map(goal => goal.id), Array.from({ length: 10 }, (_, i) => `G${String(i + 1).padStart(2, '0')}`));
  for (const goal of matrix.goals) {
    assert.ok(goal.name && goal.criterion && goal.evidence.length, 'Missing acceptance criterion: ' + goal.id);
    for (const [profile, file] of goal.evidence) {
      assert.ok(['unit', 'hosted', 'portable', 'performance'].includes(profile));
      assert.ok(!path.isAbsolute(file) && !file.includes('..') && readFileSync(file).length, 'Invalid evidence: ' + file);
    }
  }
}

export function declaredTestNames(file) {
  const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const names = new Set();
  function visit(node) {
    if (ts.isCallExpression(node) && (ts.isIdentifier(node.expression) && node.expression.text === 'test' ||
      ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'test' && ['skip', 'only', 'fixme'].includes(node.expression.name.text)) &&
      node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) names.add(node.arguments[0].text);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return [...names];
}

export function assessGoalEvidence(matrix, evidence, fingerprint) {
  validateGoalMatrix(matrix);
  return matrix.goals.map(goal => {
    const failures = [];
    for (const [profile, file] of goal.evidence) {
      const record = evidence[profile];
      if (!record || record.fingerprint !== fingerprint || !record.unchanged || record.outcome !== 'passed' ||
        !record.tests.length || record.tests.some(test => test.status !== 'passed')) {
        failures.push(profile + ': missing, failed or stale suite'); continue;
      }
      const cases = record.tests.filter(test => test.file === file);
      const expected = declaredTestNames(file);
      if (!expected.length || expected.some(name => !cases.some(test => test.name === name && test.status === 'passed')) ||
        cases.some(test => test.status !== 'passed')) failures.push(file + ': incomplete, skipped or failed cases');
    }
    return { id: goal.id, name: goal.name, passed: failures.length === 0, failures };
  });
}

/** Every public root input and result must use a concrete contract. */
export function weakProtocolContracts() {
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, '.');
  const program = ts.createProgram(parsed.fileNames, { ...parsed.options, incremental: false });
  const checker = program.getTypeChecker();
  const contracts = [];
  for (const [file, name, input] of [
    ['src/protocols/commands.ts', 'ApplicationCommandMap', 'payload'],
    ['src/protocols/messages.ts', 'ApplicationQueryMap', 'input'],
    ['src/protocols/messages.ts', 'ApplicationCapabilityMap', 'input'],
  ]) {
    const source = program.getSourceFile(file);
    const module = checker.getSymbolAtLocation(source);
    const symbol = checker.getExportsOfModule(module).find(value => value.name === name);
    const map = checker.getDeclaredTypeOfSymbol(symbol);
    for (const member of map.getProperties()) {
      const type = checker.getTypeOfSymbolAtLocation(member, member.valueDeclaration ?? member.declarations?.[0] ?? source);
      const fields = [input, 'result'].filter(field => {
        const property = type.getProperty(field);
        assert.ok(property, 'Missing protocol field: ' + name + ':' + member.name + ':' + field);
        const value = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? property.declarations?.[0] ?? source);
        return Boolean(value.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any));
      });
      if (fields.length) contracts.push({ registry: name, key: member.name, fields });
    }
  }
  return contracts.sort((a, b) => (a.registry + ':' + a.key).localeCompare(b.registry + ':' + b.key));
}

export function sourceFiles() {
  return readdirSync('src', { recursive: true }).filter(file => /\.tsx?$/u.test(file)).map(file => path.join('src', file));
}

export function validateBrowserTargets(targets) {
  assert.ok(targets.length > 0 && targets.every(target => target === 'Desktop Chrome'), 'Only the Chromium validation target is maintained');
}

export function checkBrowserValidationScope() {
  const configs = readdirSync('.').filter(name => /^playwright.*\.config\.ts$/u.test(name)).sort();
  assert.deepEqual(configs, ['playwright.config.ts', 'playwright.performance.config.ts',
    'playwright.portable.config.ts', 'playwright.workspace-language.config.ts']);
  for (const file of configs) {
    const source = readFileSync(file, 'utf8');
    validateBrowserTargets([...source.matchAll(/devices\[['"]([^'"]+)['"]\]/gu)].map(match => match[1]));
  }
  const workflow = readFileSync('.github/actions/setup/action.yml', 'utf8');
  assert.deepEqual([...workflow.matchAll(/pnpm exec playwright install ([^\r\n]+)/gu)].map(match => match[1].trim()), ['--with-deps chromium']);
}

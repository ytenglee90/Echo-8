import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { dirname,join,relative,resolve,sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath,pathToFileURL } from 'node:url';
import ts from 'typescript';
import { CHECKED_CAPABILITIES } from '../src/protocols/messages.ts';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = join(projectRoot, 'src');
const pluginRoot = join(sourceRoot, 'plugins');

// Retain the facts shared by the checks, not the full syntax trees.
const modules = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/u.test(name))
  .map(name => inspectModule(join(sourceRoot, name)));
const pluginModules = modules.filter(entry => entry.layer === 'plugins');

test('source imports stay together at the file boundary', () => {
  assert.deepEqual(modules.flatMap(entry => entry.lateImports), []);
});

test('source modules declare each static dependency once', () => {
  assert.deepEqual(modules.flatMap(entry => entry.duplicates), []);
});

test('dependency inspection covers re-exports, dynamic imports and inline type imports', () => {
  assert.deepEqual(importSpecifiers(`
    // import { ignored } from './comment.ts';
    const description = "import('./prose.ts')";
    import { value } from './static.ts';
    export { other } from './re-export.ts';
    const identity = <T>(value: T) => value;
    const load = () => import('./dynamic.ts');
    type Context = import('@/src/core/contracts.ts').PluginContext;
    import legacy = require('./legacy.ts');
  `), ['./static.ts', './re-export.ts', './dynamic.ts', '@/src/core/contracts.ts', './legacy.ts']);
  assert.deepEqual(importSpecifiers(`
    const view = <section>import('./prose.ts')</section>;
    const load = () => import('./view.tsx');
  `, 'view.tsx'), ['./view.tsx']);
  const file = join(pluginRoot, 'ai-assistant', 'model.ts');
  assert.equal(sourceImportPath(file, '@/src/plugins/connections/model.ts'),
    sourceImportPath(file, '../connections/model.ts'));
});

test('feature plugins do not import another feature implementation', () => {
  const violations: string[] = [];
  for (const { file, imports } of pluginModules) {
    const relativeFile = relative(pluginRoot, file);
    if (!relativeFile.includes(sep)) continue;
    const sourceFeature = relativeFile.split(sep)[0];
    for (const specifier of imports) {
      const target = sourceImportPath(file, specifier);
      if (!target?.startsWith(pluginRoot + sep)) continue;
      const targetRelative = relative(pluginRoot, target);
      if (targetRelative === 'manifest.ts' || targetRelative === 'manifest') continue;
      const targetFeature = targetRelative.split(sep)[0];
      if (targetFeature !== sourceFeature) {
        violations.push(`${relativeFile} -> ${specifier}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('versioned content SDK consumers use key-inferred contracts rather than result casts', () => {
  const checked = new Set<string>(CHECKED_CAPABILITIES);
  const violations: string[] = [];
  for (const { file, source } of pluginModules) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ['request', 'requestAll', 'requestSync', 'requestDynamic'].includes(node.expression.name.text) && node.typeArguments?.length &&
        node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && checked.has(node.arguments[0].text)) {
        violations.push(relative(sourceRoot, file) + ':' + node.arguments[0].text);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  assert.deepEqual(violations, []);
});

test('feature implementations depend on the public plugin SDK, protocols, UI, and services only', () => {
  const violations: string[] = [];
  for (const { file, imports } of pluginModules) {
    const relativeFile = relative(pluginRoot, file);
    if (!relativeFile.includes(sep)) continue;
    for (const specifier of imports) {
      const coreIndex = specifier.indexOf('/core/');
      if (coreIndex < 0) continue;
      if (specifier.slice(coreIndex + '/core/'.length) !== 'contracts.ts') {
        violations.push(`${relativeFile} -> ${specifier}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('cloud wire contracts do not depend on kernel implementations', () => {
  const contracts = modules.find(entry => entry.file === join(sourceRoot, 'cloud', 'contracts.ts'));
  assert.ok(contracts);
  assert.deepEqual(contracts.imports.filter(specifier => specifier.includes('/core/')), []);
});

test('public protocols and shared services stay independent of feature implementations', () => {
  const violations: string[] = [];
  for (const { file, layer, imports } of modules) {
    if (layer !== 'protocols' && layer !== 'services') continue;
    for (const specifier of imports) {
      const target = sourceImportPath(file, specifier);
      if (!target) continue;
      const targetLayer = relative(sourceRoot, target).split(sep)[0];
      if (['plugins', 'shell', 'app', 'ui'].includes(targetLayer) ||
        targetLayer === 'core' && target !== join(sourceRoot, 'core', 'contracts.ts') ||
        layer === 'protocols' && targetLayer === 'services') {
        violations.push(`${relative(sourceRoot, file)} -> ${specifier}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('built-in message names use closed protocol registries and an explicit dynamic command boundary', () => {
  const commands = readFileSync(join(sourceRoot, 'protocols', 'commands.ts'), 'utf8');
  const messages = readFileSync(join(sourceRoot, 'protocols', 'messages.ts'), 'utf8');
  const contracts = readFileSync(join(sourceRoot, 'core', 'contracts.ts'), 'utf8');

  assert.doesNotMatch(commands, /UnregisteredCommand|TType extends string/u);
  assert.match(contracts, /dispatchDynamic\(type: string/u);
  assert.match(contracts, /ask: QueryRequest/u);
  assert.match(contracts, /capability: KnownCapabilityType/u);
  assert.match(messages, /export interface ApplicationQueryMap/u);
  assert.match(messages, /export interface ApplicationCapabilityMap/u);
});

test('plugin category is declared rather than inferred from identifiers', () => {
  const contracts = readFileSync(join(sourceRoot, 'core', 'contracts.ts'), 'utf8');
  const manager = readFileSync(join(sourceRoot, 'core', 'plugin-manager.ts'), 'utf8');
  assert.match(contracts, /category: PluginCategory/u);
  assert.match(manager, /const category = manifest\.category/u);
  assert.doesNotMatch(manager, /manifest\.id\.(?:includes|startsWith).*category/u);
});

test('feature code does not construct raw browser file-picker DOM', () => {
  const violations: string[] = [];
  for (const { file, source } of pluginModules) {
    if (/showOpenFilePicker|document\.createElement\(['"]input['"]\)/u.test(source)) {
      violations.push(relative(pluginRoot, file));
    }
  }
  assert.deepEqual(violations, []);
});

test('annotation autosave has one tracked debounce and no detached retry timer', () => {
  const source = readFileSync(
    join(pluginRoot, 'annotations', 'AnnotationPopup.tsx'),
    'utf8',
  );
  assert.equal([...source.matchAll(/\bsetTimeout\(/gu)].length, 1);
  assert.match(source, /clearTimeout\(timer\)/u);
  assert.match(source, /savePromise/u);
  assert.doesNotMatch(source, /finally\([\s\S]{0,200}setTimeout/u);
});

test('headless core has no dependency on shell or feature plugins', () => {
  const violations: string[] = [];
  for (const { file, layer, imports } of modules) {
    if (layer !== 'core') continue;
    for (const specifier of imports) {
      if (specifier.includes('/plugins/') || specifier.includes('/shell/')) {
        violations.push(`${relative(sourceRoot, file)} -> ${specifier}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('headless plugin models do not load React views', () => {
  const violations: string[] = [];
  for (const { file, imports } of pluginModules) {
    if (!file.endsWith(`${sep}model.ts`)) continue;
    for (const specifier of imports) {
      if (specifier.endsWith('.tsx')) violations.push(`${relative(pluginRoot, file)} -> ${specifier}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('source avoids unmanaged persistence and executable content escape hatches', () => {
  const forbidden = [
    ['localStorage', /\blocalStorage\b/],
    ['sessionStorage', /\bsessionStorage\b/],
    ['eval', /\beval\s*\(/],
    ['dangerouslySetInnerHTML', /\bdangerouslySetInnerHTML\b/],
  ] as const;
  const violations: string[] = [];
  for (const { file, source } of modules) {
    for (const [label, pattern] of forbidden) {
      if (pattern.test(source)) violations.push(`${relative(sourceRoot, file)} uses ${label}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('feature plugins use governed network and worker services', () => {
  const violations: string[] = [];
  for (const { file, source } of pluginModules) {
    if (/(?<![.\w])fetch\s*\(/u.test(source)) {
      violations.push(`${relative(pluginRoot, file)} calls global fetch`);
    }
    if (/\bnew\s+(?:globalThis\.)?Worker\s*\(/u.test(source)) {
      violations.push(`${relative(pluginRoot, file)} constructs an unmanaged Worker`);
    }
  }
  assert.deepEqual(violations, []);
});

test('every registered public action has at least one centrally managed shortcut', () => {
  const missing: string[] = [];
  for (const { file, actionCommands, shortcutCommands } of pluginModules) {
    for (const command of actionCommands) {
      if (!shortcutCommands.has(command)) {
        missing.push(`${relative(pluginRoot, file)} -> ${command}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('shipped application starts from a fresh persistence session', () => {
  const composition = readFileSync(join(sourceRoot, 'app', 'create-application.ts'), 'utf8');
  const persistence = readFileSync(join(sourceRoot, 'core', 'persistence.ts'), 'utf8');
  assert.match(composition, /PersistenceLaunchPolicy\s*=\s*'fresh-session'/u);
  assert.match(persistence, /policy === 'fresh-session'/u);
  const clear = /function clearPreviousSession\([\s\S]*?\n\}/u.exec(persistence)?.[0] ?? '';
  for (const store of ['snapshots', 'journal', 'recovery', 'contentChunks']) assert.ok(clear.includes(`'${store}'`));
  assert.match(clear, /type: 'clear'/u);
  assert.doesNotMatch(clear, /'meta'|'personalAssets'/u);
  assert.match(persistence, /PERSONAL_PREFERENCE_PREFIX/u);
});

test('persistence algorithms and shell layouts have real replaceable boundaries', () => {
  const persistence = readFileSync(join(sourceRoot,'core','persistence.ts'),'utf8');
  assert.doesNotMatch(persistence, /\bIDBDatabase\b|\bindexedDB\b|\.objectStore\(|\.transaction\(/u);
  assert.match(persistence, /storeFactory: PersistenceStoreFactory/u);
  const kernel = readFileSync(join(sourceRoot,'core','kernel.ts'),'utf8');
  assert.match(kernel, /persistenceStoreFactory\?: PersistenceStoreFactory/u);
  const runtime = readFileSync(join(sourceRoot,'app','InfiniteCanvasRuntime.tsx'),'utf8');
  assert.match(runtime, /shell\?: ApplicationShellV1/u);
  const layout = readFileSync(join(sourceRoot,'shell','InfiniteCanvasShell.tsx'),'utf8');
  assert.doesNotMatch(layout, /addEventListener\('keydown'|useWindowKeyboard\(/u);
});

test('portable composition keeps the library and cloud UI without file-origin network access', () => {
  const composition = readFileSync(join(sourceRoot, 'plugins', 'composition.ts'), 'utf8');
  const portable = readFileSync(join(sourceRoot, 'plugins', 'index.ts'), 'utf8');
  const hosted = readFileSync(join(sourceRoot, 'plugins', 'hosted-lazy.ts'), 'utf8');
  const cloud = readFileSync(join(sourceRoot, 'plugins', 'cloud-sync', 'model.ts'), 'utf8');
  assert.match(composition, /import \{ cloudSyncPlugin \} from '\.\/cloud-sync\/plugin\.ts'/u);
  assert.match(composition, /import \{ bookLibraryPlugin \} from '\.\/book-library\/plugin\.ts'/u);
  assert.ok(composition.lastIndexOf('cloudSyncPlugin,') < composition.lastIndexOf('bookLibraryPlugin,'));
  assert.match(portable, /composeBuiltInPlugins\(semanticProviderPlugin\)/u);
  assert.match(hosted, /composeBuiltInPlugins\(lazySemanticProvider\)/u);
  assert.doesNotMatch(portable, /cloudSyncPlugin|bookLibraryPlugin/u);
  assert.doesNotMatch(hosted, /cloudSyncPlugin|bookLibraryPlugin/u);
  assert.match(cloud, /url\.protocol === 'http:' \|\| url\.protocol === 'https:'/u);
  assert.match(cloud, /if \(controlOrigin\) \{[\s\S]*?refreshControlStatus/u);
  assert.match(cloud, /else \{\s*update\(\{ phase: 'disabled', configured: false/u);
});

test('hosted server rendering never constructs the browser kernel', () => {
  const runtime = readFileSync(join(sourceRoot, 'app', 'InfiniteCanvasRuntime.tsx'), 'utf8');
  const hosted = readFileSync(
    join(sourceRoot, 'app', 'HostedInfiniteCanvasApplication.tsx'),
    'utf8',
  );
  assert.match(runtime, /useState<ApplicationKernel \| null>\(null\)/u);
  assert.match(
    runtime,
    /useEffect\(\(\) => \{[\s\S]*?launchSafeMode = isSafeStartRequested\(\)[\s\S]*?Promise\.resolve\(\)\.then\(\(\) =>[\s\S]*?createKernel\([\s\S]*?setKernel\(nextKernel\)[\s\S]*?\}, \[createKernel\]\);/u,
  );
  assert.doesNotMatch(runtime, /useState<ApplicationKernel \| null>\(\(\) =>[\s\S]*?createKernel\(\)/u);
  assert.doesNotMatch(hosted, /import \{ createHostedApplication \} from/u);
  assert.match(hosted, /await import\('\.\/create-hosted-application\.ts'\)/u);
});

test('Playwright suites never clean a shared output directory', async () => {
  const configs = readdirSync(projectRoot).filter(name => /^playwright(?:\.[\w-]+)*\.config\.ts$/u.test(name));
  assert.ok(configs.length > 0);
  const outputs = new Set<string>();
  for (const name of configs) {
    const { default: config } = await import(pathToFileURL(join(projectRoot, name)).href);
    assert.ok(config.outputDir, name);
    const output = resolve(projectRoot, config.outputDir);
    assert.ok(['test-results', 'local-data'].includes(relative(projectRoot, dirname(output))), name);
    assert.ok(!outputs.has(output), name);
    outputs.add(output);
  }
});

function inspectModule(file: string) {
  const source = readFileSync(file, 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const name = relative(sourceRoot, file);
  const layer = name.split(sep)[0];
  const lateImports: string[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();
  let inPrologue = true;
  let sawImplementation = false;
  for (const statement of tree.statements) {
    if (inPrologue && ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)) continue;
    inPrologue = false;
    if (!ts.isImportDeclaration(statement)) {
      sawImplementation = true;
      continue;
    }
    if (sawImplementation) {
      const { line } = tree.getLineAndCharacterOfPosition(statement.getStart(tree));
      lateImports.push(`${name}:${line + 1}`);
    }
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const specifier = statement.moduleSpecifier.text;
    if (seen.has(specifier)) duplicates.push(`${name} -> ${specifier}`);
    seen.add(specifier);
  }
  return {
    file, source, layer, lateImports, duplicates, imports: importSpecifiers(tree),
    actionCommands: contributionCommands(tree, 'action'),
    shortcutCommands: new Set(contributionCommands(tree, 'shortcut')),
  };
}

function importSpecifiers(source: string | ts.SourceFile, fileName = 'dependency.ts'): string[] {
  const file = typeof source === 'string' ? ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true) : source;
  const specifiers: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      specifiers.push(node.arguments[0].text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteralLike(node.argument.literal)) {
      specifiers.push(node.argument.literal.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression && ts.isStringLiteralLike(node.moduleReference.expression)) {
      specifiers.push(node.moduleReference.expression.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return specifiers;
}

function sourceImportPath(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('.')) return resolve(dirname(file), specifier);
  if (specifier.startsWith('@/')) return resolve(projectRoot, specifier.slice(2));
  return undefined;
}

function contributionCommands(file: ts.SourceFile, kind: 'action' | 'shortcut'): string[] {
  const commands: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === `context.ui.${kind}`) {
      const argument = node.arguments[0];
      if (argument && ts.isObjectLiteralExpression(argument)) {
        for (const property of argument.properties) {
          if (ts.isPropertyAssignment(property) && property.name.getText(file) === 'command' &&
            ts.isStringLiteralLike(property.initializer)) commands.push(property.initializer.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return commands;
}

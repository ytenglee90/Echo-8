import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const slash = file => file.replaceAll('\\', '/');
const digest = value => createHash('sha256').update(value).digest('hex');
const code = file => /\.(?:[cm]?[jt]sx?)$/u.test(file);
// Node suites may only reuse dependencies with no untracked IO boundary.
const pureBuiltins = new Set(['assert','assert/strict','test','path','path/posix','path/win32','crypto','buffer','util','util/types','string_decoder','url','querystring','events']);
const purePackages = new Set(['yaml','react','react/jsx-runtime','react/jsx-dev-runtime','react-dom/server']);
const scoped = file => /^(?:src|app|cloud|e2e|portable-e2e|browser-performance)\//u.test(file) || /^tests\/[^/]+\.test\.ts$/u.test(file);
export function trackedInputs(root = process.cwd()) {
  return execFileSync('git', ['-c', `safe.directory=${slash(root)}`, '-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).split('\0').filter(Boolean).sort();
}
export function hashInputs(files, root = process.cwd(), extra = {}) {
  const hash = createHash('sha256').update(JSON.stringify(extra));
  for (const file of [...new Set(files)].sort()) {
    const absolute = path.resolve(root, file);
    assert.ok(absolute.startsWith(path.resolve(root) + path.sep), 'Input leaves workspace');
    hash.update(file + '\0').update(fs.existsSync(absolute) ? fs.readFileSync(absolute) : '<missing>');
  }
  return hash.digest('hex');
}
/** Closed dependency graph: unresolved local imports, IO and computed loading are never guessed. */
export function dependencyGraph(root, policy = { io: {}, externalImports: {} }) {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  assert.ok(!config.error, 'Cannot read compiler configuration');
  const compiler = ts.parseJsonConfigFileContent(config.config, ts.sys, root).options;
  const cache = new Map();
  function inspect(file, browser) {
    const cacheKey = file + ':' + browser;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const result = { files: new Set([file]), reasons: [], environment: new Set() }; cache.set(cacheKey, result);
    if (!fs.existsSync(path.join(root, file))) { result.reasons.push(file + ': missing dependency'); return result; }
    if (!code(file)) return result;
    const source = fs.readFileSync(path.join(root, file), 'utf8'), canonical = digest(source.replaceAll('\r\n', '\n'));
    if (/\.css$/u.test(file)) {
      // All styles and non-code assets are in the common input set.
      return result;
    }
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const specs = new Set(ts.preProcessFile(source, true, true).importedFiles.map(item => item.fileName));
    const io = browser && policy.io[file]?.sha256 === canonical ? policy.io[file] : undefined;
    function visit(node) {
      if (!browser && ((ts.isIdentifier(node) && ['fetch','globalThis','WebSocket','EventSource','XMLHttpRequest'].includes(node.text)) ||
        (ts.isStringLiteralLike(node) && ['fetch','WebSocket','EventSource','XMLHttpRequest'].includes(node.text)))) result.reasons.push(file + ': ambient input');
      if (!browser && ts.isIdentifier(node) && node.text === 'process' &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node && node.parent.name.text === 'env')) result.reasons.push(file + ': process input');
      if(!browser&&ts.isCallExpression(node)&&((ts.isIdentifier(node.expression)&&node.expression.text==='fetch')||
        (ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='fetch')))result.reasons.push(file+': network input');
      if(!browser&&ts.isNewExpression(node)&&['WebSocket','EventSource','XMLHttpRequest'].includes(node.expression.getText(tree)))result.reasons.push(file+': network input');
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && !ts.isStringLiteralLike(node.arguments[0])) {
        if (!browser || policy.externalImports[file]?.sha256 !== canonical) result.reasons.push(file + ': computed import');
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['require', 'eval'].includes(node.expression.text)) result.reasons.push(file + ': runtime loader');
      if (ts.isPropertyAccessExpression(node) && node.expression.getText(tree) === 'process.env') result.environment.add(node.name.text);
      if (ts.isPropertyAccessExpression(node) && node.getText(tree) === 'process.env' &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node) &&
        !(ts.isElementAccessExpression(node.parent) && node.parent.expression === node)) result.reasons.push(file + ': indirect environment input');
      if (ts.isElementAccessExpression(node) && node.expression.getText(tree) === 'process.env') {
        if (node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression)) result.environment.add(node.argumentExpression.text);
        else result.reasons.push(file + ': computed environment input');
      }
      if (ts.isNewExpression(node) && node.expression.getText(tree) === 'URL' && node.arguments?.[1]?.getText(tree) === 'import.meta.url') {
        if (!ts.isStringLiteralLike(node.arguments[0])) result.reasons.push(file + ': computed local URL');
        else {
          const target = slash(path.relative(root, path.resolve(root, path.dirname(file), node.arguments[0].text)));
          if (target.startsWith('../')) result.reasons.push(file + ': URL leaves workspace');
          else if (file.startsWith('portable-e2e/') && target === 'artifacts/Echo-8.html' && io?.generatedOutputs?.includes(target)) {
            // This exact audited registration opens the separately SHA-verified HTML.
            // It is an execution output, never a pre-build dependency (present or absent).
          }
          else if (fs.existsSync(path.join(root, target)) && fs.statSync(path.join(root, target)).isFile()) result.files.add(target);
          else if (!io || io.generatedOutputs) result.reasons.push(file + ': unknown URL input');
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
    for (const spec of specs) {
      if (/^(?:node:)?(?:fs(?:\/promises)?|child_process|vm|module|worker_threads|http|https|net|tls|dns)$/u.test(spec)||!browser&&spec==='undici') {
        if (!io || !/^(?:node:)?fs(?:\/promises)?$/u.test(spec)) result.reasons.push(file + ': filesystem/process input');
        continue;
      }
      if (spec.startsWith('node:') || pureBuiltins.has(spec)) {
        if (!browser && !pureBuiltins.has(spec.replace(/^node:/u,''))) result.reasons.push(file + ': untracked builtin input ' + spec);
        continue;
      }
      if (browser && policy.externalModules?.includes(spec)) continue;
      const cleanSpec = spec.replace(/\?(?:raw|worker(?:&inline)?)$/u, '');
      const resolved = ts.resolveModuleName(cleanSpec, path.resolve(root, file), compiler, ts.sys).resolvedModule;
      if (resolved?.isExternalLibraryImport) {
        if (!browser && !purePackages.has(spec)) result.reasons.push(file + ': unaudited external input ' + spec);
        continue; // Browser runtime bytes/lockfile are scoped; Node IO requires an explicit pure package.
      }
      if (!resolved) {
        const resource = slash(path.relative(root, path.resolve(root, path.dirname(file), cleanSpec)));
        if (cleanSpec.startsWith('.') && fs.existsSync(path.join(root, resource)) && fs.statSync(path.join(root, resource)).isFile()) result.files.add(resource);
        else result.reasons.push(file + ': unresolved import ' + spec);
        continue;
      }
      const target = slash(path.relative(root, resolved.resolvedFileName));
      if (target.startsWith('../') || path.isAbsolute(target)) { result.reasons.push(file + ': dependency leaves workspace'); continue; }
      result.files.add(target);
    }
    for (const name of io?.environmentAbsent ?? []) if (process.env[name]) result.reasons.push(file + ': external fixture enabled');
    return result;
  }
  return (entries, browser = false) => {
    const files = new Set(), inspected = new Set(), reasons = new Set(), environment = new Set(), pending = [...entries];
    while (pending.length) {
      const file = pending.pop(); if (inspected.has(file)) continue; inspected.add(file);
      const item = inspect(file, browser); item.files.forEach(value => files.add(value)); item.reasons.forEach(value => reasons.add(value)); item.environment.forEach(value => environment.add(value));
      for (const dependency of item.files) if (!inspected.has(dependency)) pending.push(dependency);
    }
    return { files: [...files].sort(), reasons: [...reasons].sort(), environment: [...environment].sort() };
  };
}
export function verificationInputs(root = process.cwd(), environment = {}) {
  const names = trackedInputs(root), policy = JSON.parse(fs.readFileSync(path.join(root, 'docs/project/verification-inputs.json'), 'utf8'));
  assert.equal(policy.version, 1);
  const common = names.filter(file => !/^docs\/.+\.md$/u.test(file) && !(scoped(file) && code(file)));
  // File inventory prevents an added/deleted/renamed file from changing resolution or discovery behind an old digest.
  const shared = { version: 1, environment, inventory: names.filter(file => !/^docs\/.+\.md$/u.test(file)).map(file=>[file,fs.existsSync(path.join(root,file))]), policy };
  const graph = dependencyGraph(root, policy);
  const scope = (entries, browser = false, extraFiles = []) => {
    const closure = graph(entries, browser), files = [...new Set([...common, ...closure.files, ...extraFiles])].sort();
    const volatile=closure.environment.filter(name=>/^(?:GITHUB_|RUNNER_|ACTIONS_|npm_|PNPM_)/iu.test(name)||['PATH','HOME','USERPROFILE','TMP','TEMP','PWD'].includes(name));
    if(volatile.length)closure.reasons.push('Job-dependent environment requires fresh execution');
    const variables = closure.reasons.length?{}:Object.fromEntries(closure.environment.map(name => [name, digest(process.env[name] ?? '<unset>')]));
    return { key: hashInputs(files, root, { ...shared, variables }), cacheable: closure.reasons.length === 0, reasons: closure.reasons, files };
  };
  const runtime = names.filter(file => /^(?:src|app|cloud)\//u.test(file) && code(file));
  const hosted = names.filter(file => /^e2e\/.*\.spec\.ts$/u.test(file));
  const server = names.filter(file => /^app\//u.test(file) && code(file));
  const portable = names.filter(file => /^portable-e2e\/.*\.spec\.ts$/u.test(file));
  const performance = names.filter(file => /^browser-performance\/.*\.spec\.ts$/u.test(file));
  const units = names.filter(file => /^tests\/[^/]+\.test\.ts$/u.test(file));
  const buildRoots=['vite.config.ts','vite.portable.config.ts','scripts/build-portable.mjs','scripts/generate-pycorrector-text-assist.mjs'].filter(file=>names.includes(file));
  const buildScope=scope([...runtime,...buildRoots],true,runtime);
  return { version: 1, common: hashInputs(common, root, shared),
    build: buildScope,
    // Every application module remains a hosted input; we do not infer semantic plugin independence.
    hosted: scope([...server, ...hosted, ...names.filter(file => /^tests\/browser\//u.test(file) && code(file))], true, runtime), performance: scope([...server, ...performance], true, runtime),
    portable: scope(portable, true), unit: Object.fromEntries(units.map(file => [file, scope([file])])) };
}
export const matchingInput = (before, after) => Boolean(before?.cacheable && after?.cacheable && before.key === after.key);
export function compactInputs(inputs) {
  const compact = ({ key, cacheable, reasons }) => ({ key, cacheable, reasons });
  return { version: inputs.version, common: inputs.common,
    ...Object.fromEntries(['build', 'hosted', 'portable', 'performance'].map(profile => [profile, compact(inputs[profile])])),
    unit: Object.fromEntries(Object.entries(inputs.unit).map(([file, scope]) => [file, compact(scope)])) };
}
export function independentEntries(root = process.cwd()) {
  const policy = JSON.parse(fs.readFileSync(path.join(root, 'docs/project/verification-inputs.json'), 'utf8'));
  const graph = dependencyGraph(root, policy), eligible = new Set();
  for (const entry of policy.independentEntries ?? []) {
    const closure = graph([entry], true);
    const helpers = closure.files.filter(file => /^(?:e2e|portable-e2e|tests|scripts)\//u.test(file) && code(file));
    if (!closure.reasons.length && helpers.every(file => !/\btest\.(?:beforeAll|afterAll)\s*\(|\bdescribe\.serial\s*\(|mode\s*:\s*['"]serial['"]/u.test(fs.readFileSync(path.join(root, file), 'utf8')))) eligible.add(entry);
  }
  return eligible;
}

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const stamp = '2026-11-28';
// Node can strip TS but cannot parse JSX. Transform only the real TSX modules;
// do not replace plugin implementations or browser handlers with empty shells.
registerHooks({ load(url, context, next) {
  if (url.startsWith('file:') && url.endsWith('.tsx')) return {
    format: 'module', shortCircuit: true,
    source: ts.transpileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  };
  return next(url, context);
} });
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'docs', `FEATURE-CATALOG-${stamp}.json`), 'utf8'));
const ruleFile = path.join(root, 'artifacts', 'Echo-8-text-assist-rules.txt');
const rules = fs.readFileSync(ruleFile, 'utf8');
const networkAttempts = [];
globalThis.fetch = async () => { networkAttempts.push('blocked'); throw new Error('Runtime inventory forbids network requests'); };
const { builtInPlugins } = await import('../src/plugins/index.ts');
const { hostedPlugins } = await import('../src/plugins/hosted-lazy.ts');
const { ApplicationKernel } = await import('../src/core/kernel.ts');
const { resolvePluginStartOrder } = await import('../src/core/plugin-manager.ts');
const sorted = values => [...new Set(values)].sort();
const difference = (expected, actual) => ({ missing: sorted(expected).filter(value => !actual.includes(value)), extra: sorted(actual).filter(value => !expected.includes(value)) });
const kernels = [];
function makeKernel(definitions) {
  const kernel = new ApplicationKernel(definitions, { persistenceLaunchPolicy: 'memory-only' });
  kernels.push(kernel);
  // A test-only packaged-asset provider serves the exact shipped, public TXT.
  // No real personal preferences, book files, browser database, or keys are used.
  kernel.capabilities.register('core.audit.assets', { key: 'assets.readText@1', priority: 100,
    invoke(input) {
      assert.equal(input.path, 'Echo-8-text-assist-rules.txt');
      return { path: input.path, text: rules, bytes: Buffer.byteLength(rules) };
    },
  });
  const ui = new Map(), contribute = kernel.ui.contribute.bind(kernel.ui);
  kernel.ui.contribute = (owner, item) => {
    const dispose = contribute(owner, item), key = owner + ':' + item.id;
    const projection = { owner, id: item.id, slot: item.slot, kind: item.kind, label: item.label, command: item.command, settings: item.settings };
    ui.set(key, projection);
    return () => { ui.delete(key); dispose(); };
  };
  return { kernel, ui };
}
async function snapshot(name, state, definitions) {
  const { kernel, ui } = state;
  const messages = kernel.router.messageCatalog();
  const plugins = kernel.plugins.list();
  const activeIds = plugins.filter(plugin => plugin.status === 'active').map(plugin => plugin.id);
  const capabilities = kernel.capabilities.list().map(item => ({ ...item, providers: item.providers.filter(owner => owner !== 'core.audit.assets') }));
  const actions = kernel.ui.listActions(), shortcuts = kernel.ui.listShortcuts();
  const coreCommands = catalog.core.commands.map(item => item.type), coreQueries = catalog.core.queries.map(item => item.type);
  const reviews = definitions.filter(definition => activeIds.includes(definition.manifest.id)).map(({ manifest }) => {
    const id = manifest.id, projected = catalog.plugins.find(plugin => plugin.id === id);
    assert.ok(projected, 'Missing source manifest: ' + id);
    for (const key of ['commands', 'queries', 'providesCapabilities', 'shortcuts', 'actions', 'ui']) assert.deepEqual(sorted(manifest[key]), sorted(projected[key]), 'Source extraction mismatch: ' + id + '.' + key);
    return { id,
      commands: difference(manifest.commands, messages.commands.filter(item => item.owner === id).map(item => item.type)),
      queries: difference(manifest.queries, messages.queries.filter(item => item.owner === id).map(item => item.type)),
      capabilities: difference(manifest.providesCapabilities, capabilities.filter(item => item.providers.includes(id)).map(item => item.key)),
      shortcuts: difference(manifest.shortcuts, shortcuts.filter(item => item.owner === id).map(item => item.id)),
      actions: difference(manifest.actions, actions.filter(item => item.owner === id).map(item => item.id)),
      ui: difference(manifest.ui, [...ui.values()].filter(item => item.owner === id).map(item => item.id)),
    };
  });
  const commandDiff = difference([...coreCommands, ...definitions.filter(d => activeIds.includes(d.manifest.id)).flatMap(d => d.manifest.commands)], messages.commands.map(item => item.type));
  const queryDiff = difference([...coreQueries, ...definitions.filter(d => activeIds.includes(d.manifest.id)).flatMap(d => d.manifest.queries)], messages.queries.map(item => item.type));
  for (const review of reviews) for (const [key, diff] of Object.entries(review)) if (key !== 'id') {
    // A manifest can reserve a UI ID without registering a standalone surface.
    // Preserve this difference rather than counting a declared surface as mounted.
    if (key === 'ui') assert.deepEqual(diff.extra, [], name + ': undeclared UI');
    else assert.deepEqual(diff, { missing: [], extra: [] }, name + ': ' + review.id + '.' + key);
  }
  assert.deepEqual(commandDiff, { missing: [], extra: [] });
  assert.deepEqual(queryDiff, { missing: [], extra: [] });
  const diagnostics = kernel.diagnostics.snapshot();
  assert.equal(diagnostics.records.filter(record => record.level === 'error').length, 0, name + ': startup diagnostics contain errors');
  return { name, counts: { activePlugins: activeIds.length, commands: messages.commands.length, queries: messages.queries.length,
    pluginCapabilityNames: capabilities.filter(item => item.providers.some(owner => activeIds.includes(owner))).length,
    pluginCapabilityDeclarations: capabilities.reduce((sum, item) => sum + item.providers.filter(owner => activeIds.includes(owner)).length, 0),
    actions: actions.length, shortcuts: shortcuts.length, ui: ui.size, settingsPages: kernel.ui.listSettingsPages().length },
    plugins, messages, capabilities, actions, shortcuts, ui: [...ui.values()], settingsPages: kernel.ui.listSettingsPages().map(item => ({ owner: item.owner, id: item.id, settings: item.settings })),
    reviews, commandDiff, queryDiff, diagnostics: diagnostics.records.map(({ level, source, message }) => ({ level, source, message })),
  };
}
const watchdog = setTimeout(() => { console.error('Runtime inventory timed out'); process.exit(2); }, 30_000);
try {
  const eager = makeKernel(builtInPlugins); await eager.kernel.start();
  const portable = await snapshot('eager composition with memory-only persistence', eager, builtInPlugins);
  const hosted = makeKernel(hostedPlugins); await hosted.kernel.start();
  const hostedDefault = await snapshot('hosted default lazy composition', hosted, hostedPlugins);
  await hosted.kernel.plugins.start('semantic-provider');
  const hostedEnabled = await snapshot('hosted after explicit semantic-provider activation', hosted, hostedPlugins);
  assert.equal(networkAttempts.length, 0);
  const report = { schemaVersion: 1, date: stamp, scope: 'Actual plugin startup and registration only; browser gestures, model quality and remote services are not exercised.',
    environment: { node: process.version, persistence: 'memory-only', browserDomMounted: false, networkRequests: networkAttempts.length,
      packagedAssetFixture: { file: 'artifacts/Echo-8-text-assist-rules.txt', sha256: createHash('sha256').update(rules).digest('hex'), provider: 'core.audit.assets' } },
    profiles: [portable, hostedDefault, hostedEnabled],
  };
  fs.writeFileSync(path.join(root, 'docs', `FEATURE-RUNTIME-${stamp}.json`), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ status: 'passed', networkRequests: networkAttempts.length, profiles: report.profiles.map(profile => ({ name: profile.name, ...profile.counts })) }, null, 2));
} finally {
  for (const kernel of kernels) {
    const ids = resolvePluginStartOrder(builtInPlugins.map(plugin => plugin.manifest), new Set(), new Set(['assets.readText@1']));
    for (const id of ids.reverse()) if (kernel.plugins.isActive(id)) await kernel.plugins.stop(id);
    kernel.workers.dispose();
  }
  clearTimeout(watchdog);
}

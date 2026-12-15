// Read-only comparison. Keep the runtime manifests and the shared discovery code authoritative.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProjectKnowledge } from './lib/project-knowledge.mjs';
import { discoverPlugins } from '../scripts/lib/discover-plugins.mjs';

const root = new URL('../', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL('docs/project/' + name, root), 'utf8'));
register('../scripts/lib/tsx-loader.mjs', import.meta.url);
const { builtInPlugins } = await import('../src/plugins/index.ts');
const { hostedPlugins } = await import('../src/plugins/hosted-lazy.ts');
const { ApplicationKernel } = await import('../src/core/kernel.ts');
const files = discoverPlugins(fileURLToPath(root));
const plugins = builtInPlugins.map(p => p.manifest);
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
assert.deepEqual(plugins.map(p => p.id).sort(), [...files.keys()].sort(), 'manifest coverage');
assert.deepEqual(hostedPlugins.map(p => p.manifest.id), plugins.map(p => p.id), 'hosted order');

const capabilities = [];
function add(provider, contract, evidence) {
  const [, name, version] = /^(.+)@(\d+)$/u.exec(contract) ?? [];
  assert.ok(version, 'Expected versioned capability: ' + contract);
  const consumers = key => plugins.filter(p => p[key].includes(contract)).map(p => p.id).sort();
  capabilities.push({
    id: provider + ':' + name + ':v' + version, provider, version, contract, evidence,
    required_by: consumers('requiresCapabilities'), optional_for: consumers('optionalCapabilities'),
  });
}

// Read constructor registrations only. No kernel.start(), storage open or provider call.
const kernel = new ApplicationKernel([], { persistenceLaunchPolicy: 'memory-only' });
for (const { key, providers } of kernel.capabilities.list()) {
  for (const owner of providers) add('core', key, 'src/core/kernel.ts#' + owner);
}
const modules = plugins.map((p, index) => {
  const path = files.get(p.id).file;
  const hosted = hostedPlugins[index].manifest;
  for (const key of ['commands', 'queries', 'providesCapabilities', 'requiresCapabilities', 'optionalCapabilities', 'dataVersion']) {
    assert.deepEqual(hosted[key], p[key], p.id + ': ' + key);
  }
  for (const key of p.providesCapabilities) add(p.id, key, path);
  return {
    id: p.id, kind: 'plugin', path, owner: p.name, dataVersion: p.dataVersion,
    public_contracts: [
      ...p.commands.map(name => 'command:' + name), ...p.queries.map(name => 'query:' + name),
    ].sort(),
  };
}).sort(byId);
capabilities.sort(byId);

if (process.argv[2] === '--preview') {
  console.log(JSON.stringify({ modules, capabilities }, null, 2));
} else {
  assert.equal(process.argv.length, 2, 'Only --preview is supported');
  // Human-authored descriptions, approval and verification states are never generated.
  function compare(actual, expected) {
    const rows = actual.filter(row => ['implemented', 'verified'].includes(row.status)).sort(byId);
    for (const row of expected) {
      const stored = rows.find(r => r.id === row.id);
      assert.ok(stored, 'Missing: ' + row.id);
      for (const key of Object.keys(row)) assert.deepEqual(stored[key], row[key], row.id + ': ' + key);
    }
    assert.deepEqual(rows.map(r => r.id), expected.map(r => r.id), 'stale catalog entries');
  }
  compare(read('module-catalog.json').modules.filter(m => m.kind === 'plugin'), modules);
  compare(read('capability-catalog.json').capabilities, capabilities);
  console.log('Catalog matches', modules.length, 'plugin manifests and', capabilities.length, 'capability declarations (including core).');

  const { documents: docs } = checkProjectKnowledge(fileURLToPath(root));
  const adoption = read('brownfield-adoption.json');
  for (const field of ['baseline_ref', 'behavior_baseline_ref', 'transition_plan_ref', 'protection_evidence_ref']) {
    assert.ok(docs.includes(path.normalize(adoption[field])), 'Missing local evidence: ' + field);
  }
  const { scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const { commands, required_checks: required } = read('verification.json');
  assert.deepEqual(commands.map(row => row.id), required, 'delivery check order');
  assert.deepEqual(commands[0].argv, ['node', '--experimental-strip-types', 'tools/echo8-catalog.mjs']);
  for (const { id, argv } of commands.slice(1)) {
    assert.deepEqual(argv, ['pnpm', 'run', id], id + ': expected native script');
    assert.ok(Object.hasOwn(scripts, id), 'Missing package script: ' + id);
  }
  console.log('Checked local links in', docs.length, 'documents, adoption evidence paths and package script names.');
}

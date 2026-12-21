import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { discoverPlugins } from './lib/discover-plugins.mjs';

// The asynchronous loader API also supports the declared Node 22.13 minimum.
register('./lib/tsx-loader.mjs', import.meta.url);

const root = fileURLToPath(new URL('../', import.meta.url));
const discovered = [...discoverPlugins(root).keys()];
const { ApplicationKernel } = await import('../src/core/kernel.ts');
const { resolvePluginStartOrder } = await import('../src/core/plugin-manager.ts');
const { builtInPlugins } = await import('../src/plugins/index.ts');
const { hostedPlugins } = await import('../src/plugins/hosted-lazy.ts');
const { groupPlugins } = await import('../src/plugins/system/plugin-groups.ts');
const { localActions } = await import('../src/plugins/workspace-actions/actions.ts');
const { indexWorkspaceActions } = await import('../src/services/workspace-action-index.ts');
const rules = fs.readFileSync(path.join(root, 'artifacts/Echo-8-text-assist-rules.txt'), 'utf8');
const originalFetch = globalThis.fetch;
let networkRequests = 0;
globalThis.fetch = async () => { networkRequests++; throw new Error('Registration audit is offline'); };
const sorted = values => [...values].sort();
const profiles = [];
const watchdog = setTimeout(() => { console.error('Registration audit timed out'); process.exit(1); }, 30_000);
try {
  for (const [profile, definitions] of [['portable', builtInPlugins], ['hosted', hostedPlugins]]) {
    assert.deepEqual(sorted(definitions.map(plugin => plugin.manifest.id)), sorted(discovered), `${profile}: unregistered built-in plugin`);
    const kernel = new ApplicationKernel(definitions, { persistenceLaunchPolicy: 'memory-only' });
    const uiCommands = new Map();
    const contribute = kernel.ui.contribute.bind(kernel.ui);
    kernel.ui.contribute = (owner, contribution) => {
      const key = owner + ':' + contribution.id;
      if (contribution.command) uiCommands.set(key, { owner, command: contribution.command });
      const release = contribute(owner, contribution);
      return () => { release(); uiCommands.delete(key); };
    };
    kernel.capabilities.register('core.registration-assets', { key: 'assets.readText@1', priority: 100,
      invoke(input) { assert.equal(input.path, 'Echo-8-text-assist-rules.txt'); return { path: input.path, text: rules, bytes: Buffer.byteLength(rules) }; },
    });
    try {
      await kernel.start();
      const plugins = kernel.plugins.list();
      const groups = groupPlugins(plugins);
      assert.equal(groups.some(group => group.id === 'other'), false, `${profile}: unclassified built-in plugin`);
      assert.deepEqual(sorted(groups.flatMap(group => group.plugins.map(plugin => plugin.id))), sorted(discovered));
      const extension = { ...plugins[0], id: 'unknown-extension', name: '外部扩展' };
      assert.equal(groupPlugins([extension])[0]?.plugins[0]?.id, extension.id);
      const actions = kernel.ui.listActions(), shortcuts = kernel.ui.listShortcuts();
      const catalog = kernel.router.messageCatalog();
      for (const { manifest } of definitions) {
        if (!kernel.plugins.isActive(manifest.id)) {
          assert.equal(manifest.autoStart, false, `${profile}: plugin failed to start`);
          continue;
        }
        for (const [kind, declared, registered] of [
          ['actions', manifest.actions, actions.filter(entry => entry.owner === manifest.id).map(entry => entry.id)],
          ['shortcuts', manifest.shortcuts, shortcuts.filter(entry => entry.owner === manifest.id).map(entry => entry.id)],
          ['commands', manifest.commands, catalog.commands.filter(entry => entry.owner === manifest.id).map(entry => entry.type)],
          ['queries', manifest.queries, catalog.queries.filter(entry => entry.owner === manifest.id).map(entry => entry.type)],
        ]) assert.deepEqual(sorted(registered), sorted(declared), `${profile}: ${manifest.id}.${kind} drift`);
      }
      for (const action of actions) {
        assert.ok(shortcuts.some(shortcut => shortcut.owner === action.owner && shortcut.command === action.command), `Action has no configurable shortcut: ${action.id}`);
        assert.ok(kernel.plugins.canDispatch(action.owner, action.command), `Undeclared action target: ${action.id}`);
        assert.ok(kernel.router.validateCommandPayload(action.command, undefined), `Palette action requires arguments: ${action.id}`);
      }
      for (const shortcut of shortcuts) if (shortcut.command) {
        assert.ok(!/^(关闭|退出)/u.test(shortcut.label), `Close operations use managed Escape: ${shortcut.id}`);
        assert.ok(kernel.plugins.canDispatch(shortcut.owner, shortcut.command), `Undeclared shortcut target: ${shortcut.id}`);
        assert.ok(kernel.router.validateCommandPayload(shortcut.command, undefined), `Shortcut requires arguments: ${shortcut.id}`);
      }
      assert.deepEqual(shortcuts.filter(shortcut => shortcut.owner === 'minimap').map(shortcut => shortcut.command),
        ['minimap.toggle'], 'Minimap exposes one configurable switch');
      for (const { owner, command } of uiCommands.values()) {
        assert.ok(kernel.plugins.canDispatch(owner, command), `Undeclared UI target: ${owner}:${command}`);
        assert.ok(kernel.router.validateCommandPayload(command, undefined), `UI target requires arguments: ${owner}:${command}`);
      }
      const workspace = await kernel.router.ask('workspace.actions@1', undefined, 'core.registration-audit');
      const indexed = indexWorkspaceActions(workspace.actions);
      assert.equal(indexed.size, workspace.actions.length, 'Current workspace actions have no execution aliases');
      for (const action of localActions) for (const command of action.commands) {
        const target = catalog.commands.find(entry => entry.type === command && entry.available);
        if (target) assert.equal(target.owner, action.commandOwners?.[command], `Workspace target owner drift: ${action.descriptor.id}`);
      }
      assert.deepEqual(kernel.diagnostics.snapshot().records.filter(record => record.level === 'error'), []);
      profiles.push({ profile, plugins: plugins.length, active: plugins.filter(plugin => plugin.status === 'active').length,
        actions: actions.length, shortcuts: shortcuts.length, groups: groups.length, uiCommands: uiCommands.size,
        workspaceActions: workspace.actions.length });
    } finally {
      const coreCapabilities = new Set(kernel.capabilities.list().filter(item => item.providers.some(owner => owner.startsWith('core.'))).map(item => item.key));
      const order = resolvePluginStartOrder(definitions.map(plugin => plugin.manifest), new Set(), coreCapabilities);
      for (const id of order.reverse()) if (kernel.plugins.isActive(id)) {
        await kernel.plugins.stop(id);
        assert.equal(kernel.resources.count(id), 0, `Leaked plugin resources: ${id}`);
      }
      kernel.workers.dispose();
      assert.equal(uiCommands.size, 0, 'Leaked UI command contributions');
    }
  }
  assert.equal(networkRequests, 0);
  console.log(JSON.stringify({ status: 'passed', profiles, networkRequests }, null, 2));
} finally {
  clearTimeout(watchdog);
  globalThis.fetch = originalFetch;
}

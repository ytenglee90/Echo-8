import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import type { TextAssetReadRequest } from '../src/protocols/assets.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { resolvePluginStartOrder } from '../src/core/plugin-manager.ts';

register('../scripts/lib/tsx-loader.mjs', import.meta.url);
const { builtInPlugins } = await import('../src/plugins/index.ts');
const rules = readFileSync('artifacts/Echo-8-text-assist-rules.txt', 'utf8');

function registrations(kernel: ApplicationKernel, owner: string) {
  const catalog = kernel.router.messageCatalog();
  return {
    commands: catalog.commands.filter(item => item.owner === owner).map(item => item.type).sort(),
    queries: catalog.queries.filter(item => item.owner === owner).map(item => item.type).sort(),
    capabilities: kernel.capabilities.list().filter(item => item.providers.includes(owner)).map(item => item.key).sort(),
    actions: kernel.ui.listActions().filter(item => item.owner === owner).map(item => item.id).sort(),
    shortcuts: kernel.ui.listShortcuts().filter(item => item.owner === owner).map(item => item.id).sort(),
  };
}

for (const definition of builtInPlugins) {
  const { id } = definition.manifest;
  test(`${id}: pause, restart and removal preserve document and release every owned contribution`, async () => {
    let context!: PluginContext;
    const definitions = builtInPlugins.map(plugin => plugin.manifest.id === id ? {
      ...plugin, start(value: PluginContext) { context = value; return plugin.start(value); },
    } : plugin);
    const kernel = new ApplicationKernel(definitions, { persistenceLaunchPolicy: 'memory-only' });
    kernel.capabilities.register('core.module-assets', { key: 'assets.readText@1', priority: 100,
      invoke: (input: TextAssetReadRequest) => {
        assert.equal(input.path, 'Echo-8-text-assist-rules.txt');
        return { path: input.path, text: rules, bytes: Buffer.byteLength(rules) };
      },
    });
    let order: string[] = [];
    try {
      await kernel.start();
      const initialDocument = (await kernel.store.snapshotAsync()).document;
      await kernel.router.dispatch('node.create', { body: `逐模块验收 ${id} 😀\n原文与历史` }, 'core.module-test');
      const core = new Set(kernel.capabilities.list().filter(item => item.providers.some(owner => owner.startsWith('core.'))).map(item => item.key));
      order = resolvePluginStartOrder(builtInPlugins.map(plugin => plugin.manifest), new Set(), core);
      // Last-provider dependencies must be stopped first, exactly as in the product.
      for (const other of order.slice(order.indexOf(id) + 1).reverse()) {
        if (kernel.plugins.isActive(other)) await kernel.plugins.stop(other);
      }
      if (!kernel.plugins.isActive(id)) await kernel.plugins.start(id);
      const expected = registrations(kernel, id);
      assert.deepEqual(expected.commands, [...definition.manifest.commands].sort());
      assert.deepEqual(expected.queries, [...definition.manifest.queries].sort());
      assert.deepEqual(expected.capabilities, [...definition.manifest.providesCapabilities].sort());
      for (const command of expected.commands) {
        for (const invalid of [Symbol('invalid-input'), () => undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
          assert.equal(kernel.router.validateCommandPayload(command, invalid, id), false, `${id}: ${command} admitted an invalid root input`);
        }
      }
      const document = await kernel.store.snapshotAsync();
      const history = kernel.history.export();
      const previousContext = context;
      const previousView = kernel.createViewClient(id);
      const previousUnsubscribe = previousView.subscribeState(() => undefined);
      await kernel.plugins.pause(id);
      assert.equal(kernel.plugins.isAdmitted(id), false);
      assert.throws(() => context.resources.timeout(() => undefined, 60_000), /admission is closed/u);
      assert.equal(kernel.resources.count(id), 0);
      assert.deepEqual(registrations(kernel, id), { commands: [], queries: [], capabilities: [], actions: [], shortcuts: [] });
      assert.deepEqual((await kernel.store.snapshotAsync()).document, document.document);
      assert.deepEqual(kernel.history.export(), history);
      await kernel.plugins.start(id);
      await kernel.plugins.start(id);
      assert.notEqual(context, previousContext);
      const currentView = kernel.createViewClient(id);
      assert.notEqual(currentView, previousView);
      assert.throws(() => previousContext.resources.timeout(() => undefined, 60_000), /admission is closed/u);
      const resourcesBeforeStaleSubscribe = kernel.resources.count(id);
      const ignoredSubscribe = previousView.subscribeState(() => undefined);
      assert.equal(kernel.resources.count(id), resourcesBeforeStaleSubscribe);
      ignoredSubscribe();
      const currentUnsubscribe = currentView.subscribeState(() => undefined);
      const currentResources = kernel.resources.count(id);
      previousUnsubscribe();
      assert.equal(kernel.resources.count(id), currentResources, `${id}: old unsubscribe removed current resources`);
      currentUnsubscribe();
      assert.deepEqual(registrations(kernel, id), expected);
      assert.deepEqual((await kernel.store.snapshotAsync()).document, document.document);
      await kernel.plugins.stop(id);
      await kernel.plugins.uninstall(id);
      assert.equal(kernel.resources.count(id), 0);
      assert.equal(kernel.plugins.isAdmitted(id), false);
      assert.deepEqual(registrations(kernel, id), { commands: [], queries: [], capabilities: [], actions: [], shortcuts: [] });
      assert.deepEqual((await kernel.store.snapshotAsync()).document, document.document);
      assert.deepEqual(kernel.history.export(), history);
      await kernel.transactions.undo();
      assert.deepEqual((await kernel.store.snapshotAsync()).document.namespaces, initialDocument.namespaces);
      await kernel.transactions.redo();
      assert.deepEqual((await kernel.store.snapshotAsync()).document.namespaces, document.document.namespaces);
    } finally {
      for (const other of [...order].reverse()) if (kernel.plugins.isActive(other)) await kernel.plugins.stop(other);
      kernel.workers.dispose();
    }
  });
}

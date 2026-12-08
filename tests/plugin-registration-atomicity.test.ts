import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import type { WritableStoreDomain } from '../src/core/contracts.ts';

for (const domain of ['document', 'workspace'] satisfies WritableStoreDomain[]) {
  test(`a ${domain} namespace collision leaves no partial ownership claims`, () => {
    const kernel = new ApplicationKernel([]);
    const register = (id: string, namespaces: string[]) => kernel.plugins.register({
      manifest: defineManifest(id, id, {
        namespaces, namespaceDomains: Object.fromEntries(namespaces.map(namespace => [namespace, domain])),
      }),
      start() {},
    });
    register('existing-owner', ['occupied']);
    assert.throws(() => register('rejected-owner', ['fresh', 'occupied']), /already owned/u);
    assert.equal(kernel.plugins.resolveNamespaceOwner(domain, 'fresh'), undefined);
    assert.equal(kernel.plugins.resolveNamespaceOwner(domain, 'occupied'), 'existing-owner');
    register('next-owner', ['fresh']);
    assert.equal(kernel.plugins.resolveNamespaceOwner(domain, 'fresh'), 'next-owner');
    assert.equal(kernel.plugins.list().some(plugin => plugin.id === 'rejected-owner'), false);
  });
}

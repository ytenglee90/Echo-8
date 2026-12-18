import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createPalettePlugin } from '../src/plugins/palette/model.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { parsePersonalSkillPackages } from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import type { ColorPickerState } from '../src/protocols/appearance.ts';
import { currentVersionFiles, inspectCurrentVersionSource, inspectCurrentVersionScripts, RETIRED_APPLICATION_NAMES, RETIRED_APPLICATION_FIELDS, RETIRED_APPLICATION_SCRIPTS } from '../tools/lib/current-version.mjs';

test('current-version cleanup rejects retired declarations, registrations, state shims and deprecated aliases', () => {
  for (const name of RETIRED_APPLICATION_NAMES) {
    const source = name.includes('.') ? `register('${name}', handler)` : `type ${name} = unknown`;
    assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', source).length > 0, name);
  }
  assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', '/** @deprecated */ export type OldName = CurrentName').length > 0);
  assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', 'export interface WorkspaceActionDescriptor { aliases?: string[] }').length > 0);
  for (const field of RETIRED_APPLICATION_FIELDS) {
    for (const source of [`interface Current { ${field}?: unknown }`, `const value = { '${field}': true }`, `value.${field}`]) {
      assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', source).length > 0, source);
    }
    assert.deepEqual(inspectCurrentVersionSource('src/protocols/fixture.ts', `Object.hasOwn(input, '${field}')`), []);
  }
  assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', "interface GridArrangePlanRequest { direction?: 'vertical' }").length > 0);
  assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', "type AIAssistantView = 'chat' | 'provider'").length > 0);
  for (const name of ['AIExecutionView', 'CollaborationLedger']) assert.ok(inspectCurrentVersionSource('src/protocols/fixture.ts', `interface ${name} { legacy?: boolean }`).length > 0);
  assert.deepEqual(inspectCurrentVersionSource('src/protocols/fixture.ts', 'interface JSONSubmission { legacy(text: string): string }'), []);
  for (const name of RETIRED_APPLICATION_SCRIPTS) assert.deepEqual(inspectCurrentVersionScripts({ dev: 'vinext dev', [name]: 'vinext dev' }), [name]);
  assert.deepEqual(inspectCurrentVersionScripts(JSON.parse(readFileSync('package.json', 'utf8')).scripts), []);
  assert.deepEqual(inspectCurrentVersionSource('src/protocols/fixture.ts', "type ClaimStatus = 'current' | 'deprecated'; const provider = 'openai-compatible'"), []);
  for (const file of currentVersionFiles()) assert.deepEqual(inspectCurrentVersionSource(file, readFileSync(file, 'utf8')), [], file);
});

test('selection and layout accept current requests and reject retired fields without changing document or history', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  try {
    const before = kernel.store.snapshot(); const history = kernel.history.getState();
    await assert.rejects(kernel.capabilities.request('selection.resolve@1', { ids: [], moveContainedItemsDirectly: true }), /选择解析请求不正确/u);
    await assert.rejects(kernel.capabilities.request('layout.gridPlan@1', { nodeIds: [], direction: 'vertical' }), /自动排列计划请求不正确/u);
    await assert.rejects(kernel.capabilities.request('layout.gridPlan@1', { nodeIds: [], mode: 'invalid' }), /自动排列计划请求不正确/u);
    assert.deepEqual(await kernel.capabilities.request('selection.resolve@1', { ids: [], preserveIfSelected: true }), { ids: [], items: [], expandedIds: [] });
    assert.equal((await kernel.capabilities.request<{ selected: number }>('layout.gridPlan@1', { nodeIds: [], mode: 'vertical' })).selected, 0);
    assert.deepEqual(kernel.store.snapshot().document, before.document);
    assert.deepEqual(kernel.history.getState(), history);
  } finally { await kernel.plugins.stop('selection'); await kernel.plugins.stop('text-node'); kernel.workers.dispose(); }
});

test('skills reject retired entry points and personal schemas without changing current data', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(),createAIAssistantPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  try {
    const before = kernel.store.snapshot(); const history = kernel.history.getState();
    for (const key of ['ai.skills.import@1','ai.skills.import@2','ai.skills.remove@1','ai.skills.update@1','ai.skills.create@1']) {
      await assert.rejects(kernel.router.dispatch(key,undefined,'core.test'));
    }
    for (const key of ['ai.skills.catalog@1','ai.skills.automation@1']) await assert.rejects(kernel.capabilities.request(key));
    for (let version=1;version<9;version++) assert.throws(() => parsePersonalSkillPackages(JSON.stringify({version,records:{}})),/版本未知/u);
    assert.equal(Object.keys(parsePersonalSkillPackages('{"version":9,"records":{}}')).length,0);
    assert.deepEqual(kernel.store.snapshot().document,before.document);
    assert.deepEqual(kernel.history.getState(),history);
    assert.ok((await kernel.capabilities.request<{skills:unknown[]}>('ai.skills.catalog@2')).skills.length>0);
  } finally {
    await kernel.plugins.stop('ai-assistant'); await kernel.plugins.stop('text-node'); kernel.workers.dispose();
  }
});

test('palette exposes only the current picker contracts and rejects retired entry points', async () => {
  const kernel = new ApplicationKernel([createPalettePlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  try {
    const before = kernel.history.getState();
    for (const key of ['palette.nodeTitlePicker.open', 'palette.nodeTitlePicker.close']) {
      await assert.rejects(kernel.router.dispatch(key, undefined, 'core.test'));
    }
    await assert.rejects(kernel.router.ask('palette.nodeTitlePicker.state', undefined, 'core.test'));
    await assert.rejects(kernel.capabilities.request('palette.titleColors@1'));
    assert.deepEqual(kernel.history.getState(), before);
    await kernel.router.dispatch('palette.colorPicker.open', { sessionId: 'current', color: '#123456', anchor: { x: 0, y: 0, width: 10, height: 10 } }, 'core.test');
    assert.equal((await kernel.router.ask<ColorPickerState | undefined>('palette.colorPicker.state', undefined, 'core.test'))?.sessionId, 'current');
    await kernel.router.dispatch('palette.colorPicker.close', undefined, 'core.test');
    assert.equal(await kernel.router.ask('palette.colorPicker.state', undefined, 'core.test'), undefined);
    assert.deepEqual(kernel.history.getState(), before);
  } finally { await kernel.plugins.stop('palette'); }
});

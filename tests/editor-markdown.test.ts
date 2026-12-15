import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createEditorPlugin } from '../src/plugins/editor/model.ts';
import { planMarkdownEdit } from '../src/plugins/editor/markdown-edit.ts';
import type { MountMarkdownView } from '../src/plugins/editor/markdown-operations.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { EditorMarkdownAction, EditorMarkdownIntent } from '../src/protocols/editor.ts';
import type { TextFormattingSnapshot } from '../src/protocols/formatting.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';

function apply(text: string, start: number, end: number, action: EditorMarkdownAction) {
  const plan = planMarkdownEdit(text, { start, end }, action)!;
  const { delta } = plan;
  const next = text.slice(0, delta.start) + delta.insert + text.slice(delta.start + delta.deleteCount);
  return { next, selection: plan.selection };
}

test('Markdown wrapping preserves Unicode and toggles selected inner text without touching its neighbours', () => {
  const original = '前文👩‍🚀中文后文';
  const selected = '👩‍🚀中文';
  const end = 2 + selected.length;
  const bold = apply(original, 2, end, 'bold');
  assert.equal(bold.next, `前文**${selected}**后文`);
  assert.equal(bold.next.slice(bold.selection.start, bold.selection.end), selected);
  assert.equal(apply(bold.next, bold.selection.start, bold.selection.end, 'bold').next, original);
  assert.equal(apply('甲乙', 1, 1, 'italic').next, '甲*斜体文字*乙');
  assert.equal(apply('`代码`', 0, 4, 'code').next, '代码');
  assert.equal(apply('a`b', 0, 3, 'code').next, '``a`b``');
});

test('Markdown block tools respect line boundaries, blank first lines and exclude an unselected next line', () => {
  assert.equal(apply('甲\n乙\n丙', 0, 4, 'ordered-list').next, '1. 甲\n2. 乙\n丙');
  assert.equal(apply('甲\n乙', 0, 0, 'heading-2').next, '## 甲\n乙');
  assert.equal(apply('## 甲\n乙', 3, 3, 'heading-3').next, '### 甲\n乙');
  assert.equal(apply('### 甲\n乙', 4, 4, 'heading-3').next, '甲\n乙');
  assert.equal(apply('\n甲', 0, 0, 'quote').next, '> \n甲');
  assert.equal(apply('甲\n乙', 0, 3, 'task-list').next, '- [ ] 甲\n- [ ] 乙');
  assert.equal(apply('甲\n乙', 0, 3, 'unordered-list').next, '- 甲\n- 乙');
  assert.equal(apply('甲', 0, 1, 'code-block').next, '```\n甲\n```\n');
  assert.equal(apply('甲', 1, 1, 'divider').next, '甲\n\n---\n');
  const link = apply('文字', 0, 2, 'link');
  assert.equal(link.next, '[文字](https://)');
  assert.equal(link.next.slice(link.selection.start, link.selection.end), 'https://');
});

test('Markdown plans remain bounded at the existing 256 KiB editor window', () => {
  const text = '中`'.repeat(128 * 1024);
  const started = performance.now();
  assert.ok(apply(text, 0, text.length, 'code-block').next.startsWith('```\n'));
  assert.ok(performance.now() - started < 1000);
});

test('Markdown edits reach only the live window of the current editor activation', async () => {
  let mount!: MountMarkdownView;
  const editor = createEditorPlugin(register => {
    mount = register;
    return {};
  });
  const kernel = new ApplicationKernel([createTextNodePlugin(), editor], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const edits: string[] = [];
  const record = (view: string) => (intent: EditorMarkdownIntent) => edits.push(view + '/' + intent.action);
  try {
    const { id } = await kernel.router.dispatch<{ id: string }>('node.create', { body: '甲' }, 'core.test');
    const format = () => kernel.router.dispatch('editor.markdown@1', { id, action: 'italic' }, 'core.test');
    const releaseOld = mount(id, false, record('old'));
    assert.equal(await format(), false);
    await kernel.router.dispatch('editor.open', { id }, 'core.test');
    const release = mount(id, false, record('dock'));
    releaseOld();
    mount(id, true, record('immersive'));
    mount('other', false, record('other'));
    await kernel.router.dispatch('editor.markdown@1', { id, action: 'preview' }, 'core.test');
    await assert.rejects(kernel.router.dispatch('editor.markdown@1', { id, action: 'html' }, 'core.test'));
    assert.deepEqual(edits, []);
    await Promise.all([format(), format()]);
    assert.deepEqual(edits, ['dock/italic', 'dock/italic']);
    await kernel.router.dispatch('editor.enterImmersive', { id }, 'core.test');
    await kernel.router.dispatch('editor.markdown.bold@1', undefined, 'core.test');
    await kernel.router.dispatch('editor.exitImmersive', undefined, 'core.test');
    release();
    await format();
    assert.deepEqual(edits, ['dock/italic', 'dock/italic', 'immersive/bold']);

    const staleMount = mount;
    await kernel.plugins.stop('editor');
    assert.equal(kernel.resources.count('editor'), 0);
    await kernel.plugins.start('editor');
    await kernel.router.dispatch('editor.open', { id }, 'core.test');
    const unmount = mount(id, false, record('restarted'));
    const staleUnmount = staleMount(id, false, record('stopped'));
    await format();
    assert.deepEqual(edits.slice(3), ['restarted/italic']);
    staleUnmount();
    unmount();
  } finally {
    await kernel.plugins.stop('editor');
    await kernel.plugins.stop('text-node');
    kernel.workers.dispose();
  }
});

test('Markdown intent validates its target, selects one immersive view, survives owner stop and preserves legacy format on save/reopen', async () => {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createEditorPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  await kernel.start();
  const read = () => kernel.capabilities.request<{ text: string; revision: number }>('content.read@1', { nodeId: node.id, start: 0, end: 200 });
  const node = await kernel.router.dispatch<{ id: string }>('node.create', { title: '兼容文档', body: '原句' }, 'core.test');
  const initialFormat = await kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: node.id });
  await kernel.router.dispatch('content.setDocumentFormat', { nodeId: node.id, expectedRevision: initialFormat.revision, patch: { fontSize: 36 } }, 'core.test');
  const oldFormat = await kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: node.id });
  const intents: EditorMarkdownIntent[] = [];
  const release = kernel.router.subscribeSignal('core.test', 'editor.markdown.requested@1', message => { intents.push(message.payload as EditorMarkdownIntent); });
  try {
    assert.equal(await kernel.router.dispatch('editor.markdown@1', { action: 'bold' }, 'core.test'), false);
    await kernel.router.dispatch('editor.open', { id: node.id }, 'core.test');
    await assert.rejects(kernel.router.dispatch('editor.markdown@1', { action: 'html' }, 'core.test'), /Invalid command payload/u);
    assert.equal(await kernel.router.dispatch('editor.markdown@1', { id: 'missing', action: 'bold' }, 'core.test'), false);
    const history = await kernel.router.ask('history.state', undefined, 'core.test');
    await kernel.router.dispatch('editor.markdown@1', { action: 'bold' }, 'core.test');
    assert.deepEqual(await kernel.router.ask('history.state', undefined, 'core.test'), history);
    assert.deepEqual(intents.at(-1), { id: node.id, action: 'bold', immersive: false });
    await kernel.router.dispatch('editor.enterImmersive', { id: node.id }, 'core.test');
    await kernel.router.dispatch('editor.markdown@1', { action: 'bold' }, 'core.test');
    assert.equal(intents.at(-1)?.immersive, true);
    const authority = await read();
    const plan = planMarkdownEdit(authority.text, { start: 0, end: authority.text.length }, 'bold')!;
    await kernel.router.dispatch('content.applyDelta', { nodeId: node.id, ...plan.delta, expectedRevision: authority.revision }, 'core.test');
    assert.equal((await read()).text, '**原句**');
    await kernel.plugins.stop('editor');
    await kernel.router.dispatch('history.undo', undefined, 'core.test');
    assert.equal((await read()).text, '原句');
    await kernel.router.dispatch('history.redo', undefined, 'core.test');
    assert.equal((await read()).text, '**原句**');
    const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
    await kernel.router.dispatch('system.document.replace', await parseProject(await serializeProject(source)), 'core.test');
    assert.equal((await read()).text, '**原句**');
    const restored = await kernel.capabilities.request<TextFormattingSnapshot>('content.formatting@2', { nodeId: node.id });
    assert.deepEqual(restored.format, oldFormat.format);
    await kernel.plugins.start('editor');
    await kernel.router.dispatch('editor.open', { id: node.id }, 'core.test');
    await kernel.router.dispatch('editor.markdown@1', { action: 'preview' }, 'core.test');
    assert.equal(intents.at(-1)?.action, 'preview');
  } finally {
    release();
    await kernel.plugins.stop('editor');
    await kernel.plugins.stop('text-node');
    kernel.workers.dispose();
  }
});

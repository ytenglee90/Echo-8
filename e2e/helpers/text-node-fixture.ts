import { expect, type Page } from '@playwright/test';
import { serializeProject } from '../../src/plugins/import-export/codec.ts';
import { createContentStorage } from '../../src/plugins/text-node/content-storage.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';

/** Explicit browser-test data; production startup must stay empty. */
export async function loadTextNodeFixture(page: Page): Promise<void> {
  const namespaces: ProjectSource['document']['namespaces'] = {
    textNode: {}, textContent: {}, textContentChunk: {},
  };
  const fixtures = [
    { title: 'AI 助手测试指南', body: '供编辑、选区和连线回归使用的测试资料，以下内容用于验证文本输入、注释锚点、段落选区和撤销重做。\n\n' + '甲方资料正文，保留原始段落与标点。\n\n'.repeat(36) },
    { title: '画布基本测试指南', body: '新节点会出现在当前视图中间。\n\n' + '画布测试资料，用于画布查找、画布替换和画布选区。\n\n'.repeat(36) },
  ];
  for (const [index, fixture] of fixtures.entries()) {
    const id = `fixture-${index}`;
    const contentId = `body-${id}`;
    const storage = createContentStorage(contentId, fixture.body, 1);
    namespaces.textNode[id] = {
      id, contentId, title: fixture.title, x: 120 + index * 460, y: 110,
      width: 420, height: 520, presentation: 'card', cardSize: { width: 420, height: 520 },
      titleColor: index === 0 ? '#202124' : '#374151', automaticContext: false,
      revision: 1, createdAt: 1, updatedAt: 1,
    };
    namespaces.textContent[contentId] = storage.content;
    for (const patch of storage.chunkPatches) {
      if (patch.op === 'set') namespaces.textContentChunk[patch.key] = patch.value;
    }
  }
  const blob = await serializeProject({ document: { revision: 1, namespaces }, plugins: [{
    id: 'text-node', version: '0.1.0', dataVersion: 2,
    namespaces: ['textNode', 'textContent', 'textContentChunk', 'textFormat', 'textFormatMark'], available: true,
  }] });
  const library = page.getByRole('region', { name: 'Echo-8 书库' });
  await library.locator('input[type=file]').setInputFiles({
    name: '文本回归测试.e8', mimeType: blob.type, buffer: Buffer.from(await blob.arrayBuffer()),
  });
  await expect(library).toHaveCount(0);
  await expect(page.locator('.text-node-card')).toHaveCount(2);
}

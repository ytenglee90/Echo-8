import assert from 'node:assert/strict';
import test from 'node:test';
import { MarkdownTextProjector, countMarkdownCharacters, markdownPlainText } from '../src/services/markdown-text.ts';
import { countNonWhitespaceGraphemes } from '../src/services/text-metrics.ts';
import { planLiveMarkdown } from '../src/plugins/editor/markdown-live.ts';

const source = '# 标题\n\n**加粗** *斜体* ~~删除~~ [标签](https://example.com)\n1. 第一\n- [x] 完成\n\n```js\na * b\n```\n\n| 名称 | 状态 |\n| --- | --- |\n| 文稿 | 完成 |';
const plain = '标题\n\n加粗 斜体 删除 标签\n第一\n完成\n\na * b\n\n名称 \t 状态\n文稿 \t 完成';

test('Markdown text projection drops formatting, task markers, table dividers, URLs and fence languages while keeping code text', () => {
  assert.equal(markdownPlainText(source), plain);
  assert.equal(countMarkdownCharacters(source), countNonWhitespaceGraphemes(plain));
  assert.equal(markdownPlainText('甲 | 乙\n--- | ---\n一 | 二'), '甲 \t 乙\n一 \t 二');
  assert.equal(markdownPlainText('***同时加粗斜体*** 与 foo_bar_baz'), '同时加粗斜体 与 foo_bar_baz');
  assert.equal(markdownPlainText('  原有缩进\n\n> ## 引用标题\n\n![描述](https://example.com/a.png)'), '  原有缩进\n\n引用标题\n\n描述');
});

test('Markdown streaming projection is independent of storage boundaries, including Emoji and code delimiters', () => {
  const text = source + '\n👩‍🚀中文 [链接](https://example.com) **末尾**';
  for (const size of [1, 2, 3, 7, 17, 64]) {
    const projector = new MarkdownTextProjector();
    const parts: string[] = [];
    for (let start = 0; start < text.length; start += size) parts.push(...projector.push(text.slice(start, start + size)));
    parts.push(...projector.finish());
    assert.equal(parts.join(''), markdownPlainText(text), `chunk size ${size}`);
  }
  const long = '正文'.repeat(100_000) + '**加粗** [标签](https://example.com)';
  assert.equal(markdownPlainText(long), '正文'.repeat(100_000) + '加粗 标签');
});

test('selection counts intersect visible source ranges instead of counting a selected hidden URL or marker', () => {
  const text = '前文 **正文👩‍🚀** [标签](https://example.com)';
  assert.equal(countMarkdownCharacters(text, { start: 3, end: 5 }), 0);
  const url = text.indexOf('https://');
  assert.equal(countMarkdownCharacters(text, { start: url, end: text.length - 1 }), 0);
  assert.equal(markdownPlainText(text, { start: 3, end: text.indexOf('标签') + 1 }), '正文👩‍🚀 标');
});

test('editable projections retain every raw line and code blocks never interpret their contents as formatting', () => {
  const lines = planLiveMarkdown(source);
  assert.equal(lines.map(line => source.slice(line.start, line.end)).join('\n'), source);
  assert.equal(lines[0].heading, 1);
  assert.equal(lines.find(line => line.kind === 'code')?.ranges.length, 0);
  assert.ok(lines.some(line => line.kind === 'task' && line.marker === '☑'));
  const bold = planLiveMarkdown('**加粗**')[0];
  assert.deepEqual(bold.ranges.filter(range => range.kind === 'syntax').map(range => [range.start, range.end]), [[0, 2], [4, 6]]);
});

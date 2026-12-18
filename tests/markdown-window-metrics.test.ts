import assert from 'node:assert/strict';
import test from 'node:test';
import { MarkdownWindowMetrics,markdownPlainText,measureMarkdownText } from '../src/services/markdown-text.ts';
import { countNonWhitespaceGraphemes,countWritingUnits } from '../src/services/text-metrics.ts';

const independent = (source: string) => {
  const plain = markdownPlainText(source);
  return { characters: countNonWhitespaceGraphemes(plain), writingUnits: countWritingUnits(plain) };
};

test('cached paragraph counts retain Markdown, Unicode joins and fence/table state across edits', () => {
  const cache = new MarkdownWindowMetrics();
  const samples = ['', '\n正文', '前\n正文', '# 前\n**正文**', '# 前\n**正文**😀', '# 前\n**正文**👩‍🚀',
    '🇨🇳🇺\nabc', '🇨🇳🇺🇸\nabc', 'e\u0301\r\n下一行', 'e\u0301下一行',
    '```\n# 保留标记\n```\n最后', '# 保留标记\n```\n最后', 'a|b\n---|---\n甲|乙',
    'a|b\n普通行\n甲|乙', '[链接](https://example.com)\n最后', '链接\n最后', '只有一行', ''];
  for (const source of samples) assert.deepEqual(cache.measure(source), independent(source), source);
  let source = '# 文稿\n' + '段落 **中文** 👩‍🚀 words\n'.repeat(500);
  cache.measure(source);
  let seed = 31;
  const insertions = ['\n', '\r\n', '**', '字', '\u0301', '🇺', '```', ''];
  for (let index = 0; index < 80; index++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const at = seed % (source.length + 1);
    source = source.slice(0, at) + insertions[index % insertions.length] + source.slice(Math.min(source.length, at + index % 4));
    assert.deepEqual(cache.measure(source), independent(source), String(index));
  }
});

test('collapsed source selections produce zero counts before parsing the window', () => {
  assert.deepEqual(measureMarkdownText('**正文**👩‍🚀'.repeat(20000), { start: 3, end: 3 }), { characters: 0, writingUnits: 0 });
});

test('tail parser checkpoints preserve open fences, deferred tables, long lines and Unicode joins', () => {
  const cache = new MarkdownWindowMetrics();
  for (const prefix of ['正文\n', '```\n', 'a|b\n', 'a|b\n---|---\n', 'x'.repeat(70_000)+'\n', 'e\u0301\n']) {
    for (const tail of ['末段', '末段😀', '**末段**', '---|---', '```', '', '🇨🇳\u0301']) {
      assert.deepEqual(cache.measure(prefix+tail), independent(prefix+tail));
    }
  }
});

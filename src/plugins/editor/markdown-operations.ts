import type { EditorMarkdownFormatAction, EditorMarkdownShortcutCommand } from '../../protocols/editor.ts';

/** One owner-local inventory for the command router and configurable keyboard actions. */
const formats: ReadonlyArray<readonly [EditorMarkdownFormatAction, string]> = [
  ['heading-1', 'Markdown 一级标题'], ['heading-2', 'Markdown 二级标题'],
  ['heading-3', 'Markdown 三级标题'], ['heading-4', 'Markdown 四级标题'],
  ['heading-5', 'Markdown 五级标题'], ['heading-6', 'Markdown 六级标题'],
  ['bold', 'Markdown 加粗'], ['italic', 'Markdown 斜体'], ['strike', 'Markdown 删除线'],
  ['quote', 'Markdown 引用'], ['unordered-list', 'Markdown 无序列表'],
  ['ordered-list', 'Markdown 有序列表'], ['task-list', 'Markdown 待办列表'],
  ['link', 'Markdown 链接'], ['code', 'Markdown 行内代码'],
  ['code-block', 'Markdown 代码块'], ['divider', 'Markdown 分隔线'],
];

export const MARKDOWN_OPERATIONS = formats.map(([action, label]) => ({
  action, label,
  id: `editor.markdown-${action}-shortcut`,
  command: `editor.markdown.${action}@1` as EditorMarkdownShortcutCommand,
}));

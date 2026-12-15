import type { EditorMarkdownFormatAction, EditorMarkdownIntent, EditorMarkdownShortcutCommand } from '../../protocols/editor.ts';

type ApplyMarkdown = (intent: EditorMarkdownIntent) => void;
export type MountMarkdownView = (id: string, immersive: boolean, apply: ApplyMarkdown) => () => void;

/** Per plugin activation. Only the currently mounted writing window can consume an edit. */
export function createMarkdownViews() {
  const dock = new Map<string, ApplyMarkdown>();
  const immersiveViews = new Map<string, ApplyMarkdown>();
  let stopped = false;
  const mount: MountMarkdownView = (id, immersive, apply) => {
    if (stopped) return () => undefined;
    const views = immersive ? immersiveViews : dock;
    views.set(id, apply);
    return () => {
      if (views.get(id) === apply) views.delete(id);
    };
  };
  return {
    mount,
    apply(intent: EditorMarkdownIntent) {
      (intent.immersive ? immersiveViews : dock).get(intent.id)?.(intent);
    },
    dispose() {
      stopped = true;
      dock.clear();
      immersiveViews.clear();
    },
  };
}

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

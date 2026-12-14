import type { PluginSnapshot } from '../../core/contracts.ts';

interface PluginSection {
  id: string;
  label: string;
  copy: string;
  pluginIds: readonly string[];
}

const PLUGIN_SECTIONS: readonly PluginSection[] = [
  {
    id: 'canvas-writing',
    label: '画布与写作',
    copy: '节点、编辑、选择、连线和历史。',
    pluginIds: ['canvas', 'minimap', 'text-node', 'selection', 'connections', 'editor', 'history-controls'],
  },
  {
    id: 'organize-find',
    label: '组织与查找',
    copy: '群组、注释、排列、检索和文本辅助。',
    pluginIds: [
      'groups', 'annotations', 'smart-layout', 'clipboard', 'search-replace', 'search-index',
      'statistics', 'text-assist',
    ],
  },
  {
    id: 'books-appearance',
    label: '书籍与外观',
    copy: '书库、保存恢复、云同步和颜色。',
    pluginIds: ['book-library', 'import-export', 'cloud-sync', 'palette'],
  },
  {
    id: 'ai',
    label: 'AI 与语义能力',
    copy: '助手、模型连接和本地或远程语义检索。',
    pluginIds: ['ai-assistant', 'ai-provider', 'local-semantic-provider', 'semantic-provider', 'retrieval-settings', 'canvas-control'],
  },
  {
    id: 'workflow',
    label: '效率工具',
    copy: '命令面板、快捷键和工作区动作。',
    pluginIds: ['command-palette', 'shortcut-center', 'workspace-actions'],
  },
  {
    id: 'system',
    label: '系统与诊断',
    copy: '插件管理和运行状态检查。',
    pluginIds: ['plugin-center', 'diagnostic-center'],
  },
] as const;

export function groupPlugins(plugins: PluginSnapshot[]): Array<Omit<PluginSection, 'pluginIds'> & {
  plugins: PluginSnapshot[];
}> {
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const claimed = new Set<string>();
  const sections = PLUGIN_SECTIONS.flatMap((section) => {
    const grouped = section.pluginIds.flatMap((id) => {
      const plugin = byId.get(id);
      if (!plugin) return [];
      claimed.add(id);
      return [plugin];
    });
    return grouped.length > 0 ? [{
      id: section.id,
      label: section.label,
      copy: section.copy,
      plugins: grouped,
    }] : [];
  });
  const unclaimed = plugins.filter((plugin) => !claimed.has(plugin.id));
  if (unclaimed.length > 0) {
    sections.push({
      id: 'other',
      label: '其他组件',
      copy: '尚未归入固定场景的新组件。',
      plugins: unclaimed,
    });
  }
  return sections;
}


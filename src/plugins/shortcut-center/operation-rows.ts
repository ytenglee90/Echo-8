import type { RegisteredAction, RegisteredShortcut } from '../../core/contracts.ts';

export interface OperationRow {
  key: string;
  label: string;
  category: string;
  detail: string;
  owner: string;
  searchText: string;
  shortcuts: RegisteredShortcut[];
}

export const operationSearchText = (text: string): string => text.normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('zh-CN');

export function buildOperationRows(actions: RegisteredAction[], shortcuts: RegisteredShortcut[]): OperationRow[] {
  const matched = new Set<string>();
  const rows: OperationRow[] = [];
  const byCommand = new Map<string, OperationRow>();
  const bindingsByCommand = new Map<string, RegisteredShortcut[]>();
  const commandKey = (owner: string, command: string) => JSON.stringify([owner, command]);
  for (const shortcut of shortcuts) {
    if (!shortcut.command || shortcut.mode === 'hold') continue;
    const key = commandKey(shortcut.owner, shortcut.command);
    const bindings = bindingsByCommand.get(key) ?? [];
    bindings.push(shortcut);
    bindingsByCommand.set(key, bindings);
  }
  for (const action of actions) {
    const key = commandKey(action.owner, action.command);
    const searchText = `${action.label} ${action.category} ${action.command} ${(action.keywords ?? []).join(' ')}`;
    const existing = byCommand.get(key);
    if (existing) {
      existing.searchText += ` ${searchText}`;
      continue;
    }
    const bindings = bindingsByCommand.get(key) ?? [];
    for (const shortcut of bindings) matched.add(`${shortcut.owner}:${shortcut.id}`);
    const row: OperationRow = {
      key: `action:${action.owner}:${action.id}`,
      owner: action.owner,
      searchText: [searchText, ...bindings.map(shortcut =>
        `${shortcut.label} ${shortcut.category ?? ''} ${shortcut.instruction ?? ''}`)].join(' '),
      label: action.label,
      category: shortcutCategory(action.owner, action.category),
      detail: bindings.some((shortcut) => shortcut.instruction)
        ? bindings.find((shortcut) => shortcut.instruction)?.instruction ?? '快捷键可自定义'
        : bindings.length > 0 ? '快捷键可自定义' : '可在命令面板执行',
      shortcuts: bindings,
    };
    byCommand.set(key, row);
    rows.push(row);
  }
  for (const shortcut of shortcuts) {
    const key = `${shortcut.owner}:${shortcut.id}`;
    if (matched.has(key)) continue;
    const existing = shortcut.command && shortcut.mode !== 'hold'
      ? byCommand.get(commandKey(shortcut.owner, shortcut.command)) : undefined;
    if (existing) {
      existing.shortcuts.push(shortcut);
      existing.searchText += ` ${shortcut.label} ${shortcut.instruction ?? ''}`;
      continue;
    }
    const row: OperationRow = {
      key: `shortcut:${key}`,
      owner: shortcut.owner,
      searchText: shortcut.command ?? '',
      label: shortcut.label,
      category: shortcutCategory(shortcut.owner, shortcut.category),
      detail: shortcut.instruction ?? (shortcut.mode === 'hold' ? '按住使用' : '快捷键可自定义'),
      shortcuts: [shortcut],
    };
    rows.push(row);
    if (shortcut.command && shortcut.mode !== 'hold') byCommand.set(commandKey(shortcut.owner, shortcut.command), row);
  }
  return rows.sort((left, right) => left.category.localeCompare(right.category, 'zh-CN') || left.label.localeCompare(right.label, 'zh-CN'));
}

export function groupOperations(operations: OperationRow[]): Array<[string, OperationRow[]]> {
  const groups = new Map<string, OperationRow[]>();
  for (const operation of operations) {
    const rows = groups.get(operation.category) ?? [];
    rows.push(operation);
    groups.set(operation.category, rows);
  }
  return [...groups.entries()].sort(([left], [right]) =>
    categoryRank(left) - categoryRank(right) || left.localeCompare(right, 'zh-CN'),
  );
}

const CATEGORY_ORDER = [
  '画布与视图',
  '节点与连线',
  '群组与排列',
  '选择与编辑',
  '文本编辑',
  'Markdown 写作',
  '文本格式',
  '查找与写作辅助',
  '文件与书库',
  '外观',
  'AI',
  '云同步',
  '系统与面板',
] as const;

function shortcutCategory(owner: string, category?: string): string {
  if (category === 'Markdown 写作') return 'Markdown 写作';
  if (category === '文本格式') return '文本格式';
  if (owner === 'connections' || owner === 'text-node') return '节点与连线';
  if (owner === 'groups' || owner === 'smart-layout' || category === '群组') return '群组与排列';
  if (owner === 'selection' || owner === 'clipboard' || owner === 'history-controls' || category === '编辑') {
    return '选择与编辑';
  }
  if (owner === 'editor' || owner === 'annotations' || category === '文本编辑') return '文本编辑';
  if (owner === 'search-replace' || owner === 'text-assist' || category === '查找') {
    return '查找与写作辅助';
  }
  if (owner === 'book-library' || owner === 'import-export' || category === '文件' || category === '书籍') {
    return '文件与书库';
  }
  if (owner === 'palette' || category === '外观') return '外观';
  if (owner === 'cloud-sync' || category === '云同步') return '云同步';
  if (owner.startsWith('ai-') || owner.includes('semantic-provider') || owner === 'retrieval-settings' || category === 'AI') return 'AI';
  if (owner === 'canvas' || category === '画布' || category === '画布交互') return '画布与视图';
  return '系统与面板';
}

function categoryRank(category: string): number {
  const rank = CATEGORY_ORDER.indexOf(category as typeof CATEGORY_ORDER[number]);
  return rank < 0 ? CATEGORY_ORDER.length : rank;
}


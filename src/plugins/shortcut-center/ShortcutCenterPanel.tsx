'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { PluginSnapshot, RegisteredAction, RegisteredShortcut, ViewClient } from '../../core/contracts.ts';
import { IconButton } from '../../ui/Icon.tsx';
import { buildOperationRows, groupOperations, operationSearchText } from './operation-rows.ts';
import { SettingsPageHeader } from '../../ui/SettingsPageHeader.tsx';
import { formatShortcutChord } from '../../ui/shortcut-presentation.ts';
import { SHORTCUT_CENTER_NAMESPACE } from './model.ts';
import type { ShortcutCenterState } from './types.ts';

const CLOSED_STATE: ShortcutCenterState = { open: false, overrides: [] };

export function ShortcutCenterPanel({ client }: { client: ViewClient }) {
  const stateVersion = useSyncExternalStore(
    client.subscribeState,
    () => client.getOwnStateVersion(SHORTCUT_CENTER_NAMESPACE),
    () => 0,
  );
  const uiVersion = useSyncExternalStore(client.subscribeUI, client.getUIVersion, () => 0);
  const [state, setState] = useState<ShortcutCenterState>(CLOSED_STATE);
  const [shortcuts, setShortcuts] = useState<RegisteredShortcut[]>([]);
  const [actions, setActions] = useState<RegisteredAction[]>([]);
  const [capturing, setCapturing] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [plugins, setPlugins] = useState<PluginSnapshot[]>([]);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    let current = true;
    void Promise.all([
      client.ask<ShortcutCenterState>('shortcuts.state'),
      client.ask<RegisteredShortcut[]>('system.shortcuts'),
      client.ask<RegisteredAction[]>('system.actions'),
      client.ask<PluginSnapshot[]>('system.plugins'),
    ]).then(([nextState, nextShortcuts, nextActions, nextPlugins]) => {
      if (!current) return;
      setState(nextState);
      setShortcuts(nextShortcuts);
      setActions(nextActions);
      setPlugins(nextPlugins);
    });
    return () => { current = false; };
  }, [client, stateVersion, uiVersion]);

  const operations = useMemo(() => buildOperationRows(actions, shortcuts), [actions, shortcuts]);
  const pluginNames = useMemo(() => new Map(plugins.map(plugin => [plugin.id, plugin.name])), [plugins]);
  const filtered = useMemo(() => {
    const needle = operationSearchText(query);
    return operations.filter((operation) =>
      (filter !== 'custom' || operation.shortcuts.some(shortcut => shortcut.overridden)) &&
      (filter !== 'unbound' || operation.shortcuts.length === 0 || operation.shortcuts.every(shortcut => !shortcut.chord)) &&
      (!needle || operationSearchText(`${operation.label} ${operation.category} ${operation.detail} ${operation.searchText} ${pluginNames.get(operation.owner) ?? operation.owner}`).includes(needle)),
    );
  }, [operations, query, filter, pluginNames]);
  const grouped = useMemo(() => groupOperations(filtered), [filtered]);

  if (!state.open) return null;

  const update = async (shortcut: RegisteredShortcut, chord: string) => {
    setError('');
    try {
      await client.dispatch('shortcuts.setOverride', {
        targetOwner: shortcut.owner,
        targetId: shortcut.id,
        chord,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setCapturing('');
    }
  };
  const clear = async (shortcut: RegisteredShortcut) => {
    setError('');
    try {
      await client.dispatch('shortcuts.clearOverride', {
        targetOwner: shortcut.owner,
        targetId: shortcut.id,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setCapturing('');
    }
  };

  return (
    <section className="shortcut-center" aria-label="快捷键中心">
      <SettingsPageHeader title="命令与快捷键" description="点按按键框设置快捷键；Esc 统一关闭当前面板或窗口，有弹窗时先关闭弹窗。"
        closeLabel="关闭快捷键中心" onClose={() => void client.dispatch('shortcuts.close')} />
      <div className="shortcut-center-toolbar">
        <span>{operations.length} 项操作 · {shortcuts.filter((item) => item.overridden).length} 项已自定义</span>
        <IconButton icon="reset" label="全部恢复默认" onClick={() => void client.dispatch('shortcuts.resetAll')} />
      </div>
      <label className="shortcut-filter">
        <span className="sr-only">查找操作指令</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索操作或分类…" />
      </label>
      <div className="settings-list-controls">
        <span aria-live="polite">{filtered.length} 项匹配</span>
        <select aria-label="筛选命令" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">全部命令</option><option value="custom">已自定义</option><option value="unbound">未绑定按键</option>
        </select>
      </div>
      {error && <p className="shortcut-error" role="alert">{error}</p>}
      <div className="shortcut-list">
        {grouped.map(([category, rows]) => (
          <section className="shortcut-category" key={category}>
            <h3>{category}<span>{rows.length}</span></h3>
            {rows.map((operation) => (
              <div className="shortcut-row" key={operation.key}>
                <div className="shortcut-operation-copy">
                  <strong>{operation.label}</strong>
                  <span>{operation.detail}</span>
                  <small>来源：{pluginNames.get(operation.owner) ?? operation.owner}</small>
                </div>
                <div className="shortcut-bindings">
                  {operation.shortcuts.length === 0 && <span className="shortcut-unbound">通过命令面板执行</span>}
                  {operation.shortcuts.map((shortcut) => {
                    const target = `${shortcut.owner}:${shortcut.id}`;
                    return (
                      <div className="shortcut-binding" key={target}>
                        <input
                          readOnly
                          value={capturing === target ? '请按新组合键…' : shortcut.disabled ? '未设置' : formatShortcutChord(shortcut.chord)}
                          aria-label={`修改${shortcut.label}的快捷键`}
                          title={shortcut.instruction ?? shortcut.label}
                          onFocus={() => setCapturing(target)}
                          onBlur={() => setCapturing('')}
                          onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing || event.key === 'Process') return;
                            event.preventDefault();
                            event.stopPropagation();
                            if (event.key === 'Escape') {
                              event.currentTarget.blur();
                              return;
                            }
                            const chord = chordFromCapture(event);
                            if (chord) void update(shortcut, chord);
                          }}
                        />
                        <small>{shortcut.mode === 'hold' ? shortcut.instruction ?? '按住使用' : shortcut.label}</small>
                        <IconButton
                          icon="dismiss"
                          label={`清空${shortcut.label}的快捷键`}
                          disabled={shortcut.disabled}
                          onClick={() => void clear(shortcut)}
                        />
                        <IconButton
                          icon="reset"
                          label={`恢复${shortcut.label}的默认快捷键`}
                          disabled={!shortcut.overridden}
                          onClick={() => void client.dispatch('shortcuts.resetOverride', {
                            targetOwner: shortcut.owner,
                            targetId: shortcut.id,
                          })}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}
        {grouped.length === 0 && <p className="shortcut-empty">没有匹配的操作指令。</p>}
      </div>
    </section>
  );
}

function chordFromCapture(event: React.KeyboardEvent<HTMLInputElement>): string | undefined {
  const key = event.key === ' ' ? 'space' : event.key.toLowerCase();
  if (['control', 'meta', 'alt', 'shift'].includes(key)) return undefined;
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('mod');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(key);
  return parts.join('+');
}

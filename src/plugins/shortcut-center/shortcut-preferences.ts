import type { ShortcutOverride } from '../../core/contracts.ts';

/** Retired built-in bindings only; unavailable third-party bindings remain intact. */
const retired = new Map<string, readonly string[]>([
  ['ai-assistant', ['ai.close-shortcut', 'ai.close-all-shortcut']],
  ['annotations', ['annotations.close-shortcut']],
  ['canvas-control', ['canvas-control.close-shortcut']],
  ['command-palette', ['command-palette.close-shortcut']],
  ['diagnostic-center', ['diagnostic-center.close-shortcut']],
  ['editor', [
    'editor.close-active-shortcut', 'editor.close-all-shortcut', 'editor.exit-immersive-shortcut',
    'editor.clear-format-shortcut', 'editor.format-brush-shortcut',
    'editor.font-size-increase-shortcut', 'editor.font-size-decrease-shortcut',
    'editor.font-weight-increase-shortcut', 'editor.font-weight-decrease-shortcut',
    'editor.line-height-increase-shortcut', 'editor.line-height-decrease-shortcut',
    'editor.letter-spacing-increase-shortcut', 'editor.letter-spacing-decrease-shortcut',
    'editor.first-indent-increase-shortcut', 'editor.first-indent-decrease-shortcut',
    'editor.paragraph-spacing-increase-shortcut', 'editor.paragraph-spacing-decrease-shortcut',
  ]],
  ['groups', ['groups.membership-close-shortcut']],
  ['import-export', ['file.close-shortcut']],
  ['minimap', ['minimap.close-shortcut']],
  ['palette', ['palette.close-shortcut']],
  ['plugin-center', ['plugin-center.close-shortcut']],
  ['retrieval-settings', ['retrieval-settings.close-shortcut']],
  ['search-replace', ['search.close-shortcut']],
  ['shortcut-center', ['shortcut-center.close-shortcut']],
]);

/** Existing explicit toggle settings win over an older, redundant open binding. */
export function normalizeShortcutPreferences(overrides: ShortcutOverride[]): ShortcutOverride[] {
  const hasToggle = overrides.some(x => x.targetOwner === 'minimap' && x.targetId === 'minimap.toggle-shortcut');
  return overrides.flatMap(item => {
    if (retired.get(item.targetOwner)?.includes(item.targetId)) return [];
    if (item.targetOwner === 'minimap' && item.targetId === 'minimap.open-shortcut') {
      return hasToggle ? [] : [{ ...item, targetId: 'minimap.toggle-shortcut' }];
    }
    return [{ ...item }];
  });
}

import type { EventDeclaration, PatchOperation } from './state.ts';
import type { SelectionItem } from './selection.ts';

export const DEFAULT_ASSISTANT_COLOR = '#ffffff';
export const PALETTE_PREFERENCES_CHANGED = 'palette.preferences.changed@1';

export type AppearanceKind =
  | 'canvas-background'
  | 'connection-line'
  | 'connection-junction'
  | 'connection-label-background'
  | 'connection-label-text'
  | 'node-title'
  | 'text-color'
  | 'group-fill'
  | 'assistant-fill'
  | 'annotation-marker';

export interface AppearanceEntityRef {
  id: string;
  revision: number;
  expectedColor: string;
}

export interface AppearanceReadRequest {
  mode?: 'global' | 'selection';
  selectedIds: string[];
  selectedItems?: SelectionItem[];
  activeNodeId?: string;
  defaults?: Partial<Record<AppearanceKind, string>>;
}

export interface AppearanceTarget {
  kind: AppearanceKind;
  label: string;
  scopeLabel: string;
  color: string;
  mixed: boolean;
  entities: AppearanceEntityRef[];
  /** Optional screen-space anchor supplied when the selected entity is not a canvas catalog item. */
  anchor?: PaletteAnchorRect;
}

export interface AppearanceReadContribution {
  targets: AppearanceTarget[];
}

export interface AppearanceUpdateRequest {
  kind: AppearanceKind;
  color: string;
  entities: AppearanceEntityRef[];
}

export interface AppearanceUpdatePlan {
  patches: PatchOperation[];
  events?: EventDeclaration[];
  changed: number;
}

export function isAppearanceColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value);
}

/** Shared validation for revision-bound entity color plans. */
export function isAppearanceEntityUpdateRequest(value: AppearanceUpdateRequest): boolean {
  return isAppearanceColor(value.color) && value.entities.length > 0 && value.entities.every((entity) =>
    typeof entity.id === 'string' && Number.isInteger(entity.revision) && entity.revision > 0 &&
    isAppearanceColor(entity.expectedColor));
}

/** Rebuildable color usage reported by one appearance owner. */
export interface AppearanceColorRecord {
  color: string;
  count: number;
}

export interface AppearanceColorReadRequest {
  defaults?: Partial<Record<AppearanceKind, string>>;
}

export interface AppearanceColorContribution {
  colors: AppearanceColorRecord[];
}

export interface AppearancePreviewTarget {
  kind: AppearanceKind;
  entityIds: string[];
}

export interface AppearancePreview {
  kind?: AppearanceKind;
  color?: string;
  entityIds?: string[];
  /** Multiple target kinds share one preview color for a mixed selection. */
  targets?: AppearancePreviewTarget[];
  textRange?: {
    start: number;
    end: number;
    scope: 'selection' | 'paragraph';
    contentRevision: number;
  };
  clear?: boolean;
}

export function appearancePreviewTarget(
  preview: AppearancePreview | undefined,
  kind: AppearanceKind,
): { color?: string; entityIds: string[] } | undefined {
  if (!preview || preview.clear) return undefined;
  if (preview.kind === kind) return { color: preview.color, entityIds: preview.entityIds ?? [] };
  const target = preview.targets?.find((candidate) => candidate.kind === kind);
  return target ? { color: preview.color, entityIds: target.entityIds } : undefined;
}

export interface PalettePreferences {
  /** Retained for legacy personal workspaces; theme switching is no longer exposed by the global-color panel. */
  themeId: 'light' | 'dark';
  editorBackground: string;
  editorChromeBackground: string;
  toolbarBackground: string;
  annotationColor: string;
  /** Opaque source color; group views apply the product transparency consistently. */
  groupBackground: string;
  /** Inherited fill for assistant cards without an explicit document override. */
  assistantBackground?: string;
}

export interface PalettePreferencesPatch {
  themeId?: PalettePreferences['themeId'];
  editorBackground?: string;
  editorChromeBackground?: string;
  toolbarBackground?: string;
  annotationColor?: string;
  groupBackground?: string;
  assistantBackground?: string;
}

export type PalettePresetId = 'bright' | 'dark' | 'eye-care';
export const PALETTE_PRESET_LABELS: Readonly<Record<PalettePresetId, string>> = { bright: '明调', dark: '暗调', 'eye-care': '护眼' };

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'palette.selectionColor.openFor@1': CommandContract<{ ids: string[] }, { opened: true }>;
    'palette.applyPresetColors@1': CommandContract<{ id: PalettePresetId }, PalettePreferences>;
    'palette.applyPreset@1': CommandContract<{ id: PalettePresetId }, PalettePreferences>;
    'palette.setPreferences': CommandContract<PalettePreferencesPatch, PalettePreferences>;
    'palette.resetAppearance': CommandContract<undefined, { changed: number }>;
  }
}

export interface PalettePanelState {
  open: boolean;
  preferences: PalettePreferences;
}

export interface PalettePreferencesPreview {
  editorBackground?: string;
  editorChromeBackground?: string;
  toolbarBackground?: string;
  annotationColor?: string;
  groupBackground?: string;
  assistantBackground?: string;
  clear?: boolean;
}

/** @deprecated Legacy capability name; records now cover every canvas appearance owner. */
export type PaletteTitleColorRecord = AppearanceColorRecord;

export interface PaletteAnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Public request used by every color well in the application. */
export interface ColorPickerOpenRequest {
  sessionId: string;
  color: string;
  anchor: PaletteAnchorRect;
}

export interface ColorPickerCommitRequest {
  sessionId: string;
  color: string;
}

export interface ColorPickerCloseRequest {
  sessionId?: string;
  silent?: boolean;
}

export interface ColorPickerPreview {
  sessionId: string;
  color: string;
}

export interface ColorPickerResult extends ColorPickerPreview {
  committed: boolean;
}

export interface ColorPickerState extends ColorPickerOpenRequest {
  open: true;
  colors: PaletteTitleColorRecord[];
  appearancePreview?: AppearancePreview;
}

export interface NodeTitleColorPickerOpenRequest {
  targets: AppearanceEntityRef[];
  anchor: PaletteAnchorRect;
}

export interface NodeTitleColorPickerState extends NodeTitleColorPickerOpenRequest {
  open: true;
  titleColors: PaletteTitleColorRecord[];
}

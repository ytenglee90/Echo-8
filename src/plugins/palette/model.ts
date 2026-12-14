import { createId, isRecord, type PluginContext, type PluginDefinition } from '../../core/contracts.ts';
import {
  DEFAULT_ASSISTANT_COLOR, PALETTE_PREFERENCES_CHANGED,
  type AppearanceColorContribution,
  type AppearanceColorReadRequest,
  type AppearanceReadContribution,
  type AppearanceReadRequest,
  type AppearancePreview,
  type AppearanceTarget,
  type AppearanceUpdatePlan,
  type AppearanceUpdateRequest,
  type ColorPickerCloseRequest,
  type ColorPickerCommitRequest,
  type ColorPickerOpenRequest,
  type ColorPickerResult,
  type ColorPickerState,
  type NodeTitleColorPickerOpenRequest,
  type NodeTitleColorPickerState,
  type PalettePanelState,
  type PalettePreferences,
  type PalettePreferencesPatch,
  type PalettePreferencesPreview,
  type PaletteTitleColorRecord,
} from '../../protocols/appearance.ts';
import type { ContentSummary } from '../../protocols/content.ts';
import type { CameraState, CanvasViewportSize } from '../../protocols/canvas.ts';
import type {
  SelectionCatalogContribution,
  SelectionItem,
  SelectionSnapshot,
} from '../../protocols/selection.ts';
import type { ThemeDefinition } from '../../protocols/theme.ts';
import { UI_SURFACE_REVEALED_EVENT, uiSurfaceRevealed } from '../../protocols/ui.ts';
import { defineManifest } from '../manifest.ts';
import { defineOperations } from '../../ui/operation-contributions.ts';
import { PALETTE_PRESETS } from './presets.ts';

const PALETTE_NAMESPACE = 'palette';
const resetOperation = defineOperations([
  { id: 'palette.reset-appearance-shortcut', command: 'palette.resetAppearance', label: '重置画布颜色覆盖', category: '外观',
    action: { id: 'palette.reset-appearance-action', keywords: ['重置颜色', '默认颜色', '恢复颜色'], priority: 32 } },
]);

export const LIGHT_THEME: ThemeDefinition = {
  id: 'light',
  label: '明亮',
  mode: 'light',
  tokens: {
    surface: '#f5f5f3',
    panel: '#ffffff',
    panelSoft: 'rgba(255, 255, 255, 0.88)',
    ink: '#18181a',
    muted: '#686d73',
    faint: '#a7a7ac',
    border: 'rgba(24, 24, 27, 0.11)',
    borderStrong: 'rgba(24, 24, 27, 0.2)',
    accent: '#202124',
    accentSoft: '#ececeb',
    success: '#27855a',
    danger: '#c83d43',
    toolbar: 'rgba(250, 250, 249, 0.92)',
    rail: '#fafaf9',
    status: '#fafaf9',
    canvas: '#efefec',
    canvasGrid: 'rgba(24, 24, 27, 0.15)',
    nodeSurface: 'rgba(255, 255, 255, 0.97)',
    editor: '#f7f7f4',
    editorPaper: '#ffffff',
    editorChrome: '#ffffff',
    annotation: '#b9812e',
    groupBackground: '#75808d',
    control: '#f1f1ef',
    selection: '#111114',
  },
};

export const DARK_THEME: ThemeDefinition = {
  id: 'dark',
  label: '深色',
  mode: 'dark',
  tokens: {
    surface: '#111214',
    panel: '#1b1c1f',
    panelSoft: 'rgba(27, 28, 31, 0.9)',
    ink: '#f2f2f3',
    muted: '#bdc1c8',
    faint: '#707078',
    border: 'rgba(255, 255, 255, 0.11)',
    borderStrong: 'rgba(255, 255, 255, 0.22)',
    accent: '#f1f1f2',
    accentSoft: '#2b2c30',
    success: '#58b88a',
    danger: '#f06b70',
    toolbar: 'rgba(20, 21, 23, 0.94)',
    rail: '#151619',
    status: '#151619',
    canvas: '#18191b',
    canvasGrid: 'rgba(255, 255, 255, 0.1)',
    nodeSurface: '#24272d',
    editor: '#202125',
    editorPaper: '#ffffff',
    editorChrome: '#25282e',
    annotation: '#dfb977',
    groupBackground: '#8294ab',
    control: '#26272b',
    selection: '#f5f5f6',
  },
};

type ColorPickerRuntimeState = ColorPickerOpenRequest & {
  appearanceRequests?: Array<Omit<AppearanceUpdateRequest, 'color'>>;
  appearancePreview?: AppearancePreview;
  legacyTargets?: NodeTitleColorPickerOpenRequest['targets'];
};

export function createPalettePlugin(panel?: unknown, colorPicker?: unknown): PluginDefinition {
  let colorPickerState: ColorPickerRuntimeState | undefined;
  return {
    manifest: defineManifest('palette', '全局颜色设置', {
      namespaces: [PALETTE_NAMESPACE],
      namespaceDomains: { [PALETTE_NAMESPACE]: 'workspace' },
      sessionOnlyWorkspace: { [PALETTE_NAMESPACE]: ['open'] },
      optionalCapabilities: [
        'appearance.read@1',
        'appearance.updatePlan@1',
        'appearance.colors@1',
        'appearance.resetPlan@1',
        'selection.read@1', 'selection.resolve@1',
        'editor.activeNode@1',
        'content.summaries@1',
        'selection.entities@1',
        'canvas.camera@1',
        'canvas.viewport@1',
      ],
      providesCapabilities: ['palette.state@1', 'palette.targets@1', 'palette.titleColors@1'],
      commands: [
        'palette.open',
        'palette.close',
        'palette.setPreferences',
        'palette.applyPresetColors@1',
        'palette.applyPreset@1',
        'palette.resetAppearance',
        'palette.applyAppearance',
        'palette.colorPicker.open',
        'palette.colorPicker.commit',
        'palette.colorPicker.close',
        'palette.nodeTitlePicker.open',
        'palette.nodeTitlePicker.close',
        'palette.selectionColor.open',
        'palette.selectionColor.openFor@1',
      ],
      dispatches: ['palette.applyPresetColors@1', 'palette.setPreferences'],
      events: [
        'palette.preferences.changed',
        'selection.changed',
        'editor.panes.changed',
        'editor.active.changed',
        'node.appearance.changed',
        'canvas.appearance.changed',
        'connection.appearance.changed',
        'content.format.changed',
        'history.changed',
        'document.replaced',
      ],
      signals: [
        PALETTE_PREFERENCES_CHANGED,
        'appearance.color.preview',
        'palette.targets.invalidated',
        'palette.colorPicker.preview',
        'palette.colorPicker.result',
        'palette.nodeTitlePicker.changed',
        'palette.preferences.preview',
      ],
      queries: ['palette.colorPicker.state', 'palette.nodeTitlePicker.state'],
      ui: ['palette.panel', 'palette.node-title-picker', 'palette.selection-color-button'],
      actions: ['palette.open-action', 'palette.selection-color-action', ...resetOperation.actions],
      shortcuts: [
        ...resetOperation.shortcuts,
        'palette.open-shortcut',
        'palette.selection-color-shortcut',
      ],
      themes: ['light', 'dark'],
      permissions: [
        'store.own.read',
        'store.own.write',
        'ui.right.contribute',
        'ui.top.contribute',
        'ui.modal.contribute',
        'ui.action.register',
        'ui.shortcut.register',
        'ui.theme.manage',
      ],
    }),

    start(context) {
      colorPickerState = undefined;
      context.ui.theme(LIGHT_THEME);
      context.ui.theme(DARK_THEME);

      const readPreferences = (): PalettePreferences => normalizePreferences(
        context.store.readValue(PALETTE_NAMESPACE, 'preferences'),
      );
      const applyTheme = (preview?: PalettePreferencesPreview) => {
        const preferences = readPreferences();
        const editorBackground = preview?.editorBackground ?? preferences.editorBackground;
        const editorChromeBackground = preview?.editorChromeBackground ?? preferences.editorChromeBackground;
        const toolbarBackground = preview?.toolbarBackground ?? preferences.toolbarBackground;
        const annotationColor = preview?.annotationColor ?? preferences.annotationColor;
        const groupBackground = preview?.groupBackground ?? preferences.groupBackground;
        context.ui.activateTheme(preferences.themeId, {
          editor: editorBackground,
          editorPaper: editorBackground,
          editorChrome: editorChromeBackground,
          toolbar: toolbarBackground,
          annotation: annotationColor,
          groupBackground,
        });
      };
      const readState = (): PalettePanelState => ({
        open: context.store.readValue<boolean>(PALETTE_NAMESPACE, 'open') ?? false,
        preferences: readPreferences(),
      });
      const readTitleColors = async (): Promise<PaletteTitleColorRecord[]> => {
        let summaries: ContentSummary[];
        try {
          summaries = await context.capabilities.request<ContentSummary[]>('content.summaries@1');
        } catch {
          return [];
        }
        const counts = new Map<string, number>();
        for (const node of summaries) {
          const color = node.titleColor.toLowerCase();
          counts.set(color, (counts.get(color) ?? 0) + 1);
        }
        return [...counts.entries()]
          .map(([color, count]) => ({ color, count }))
          .sort((left, right) => right.count - left.count || left.color.localeCompare(right.color));
      };
      const readCanvasColors = async (): Promise<PaletteTitleColorRecord[]> => {
        const counts = new Map<string, number>();
        const add = (color: string | undefined, count = 1) => {
          if (!color || !isHexColor(color)) return;
          const normalized = color.toLowerCase();
          counts.set(normalized, (counts.get(normalized) ?? 0) + count);
        };
        const preferences = readPreferences();
        let catalogAvailable = false;
        try {
          const contributions = await context.capabilities.requestAll<AppearanceColorContribution>(
            'appearance.colors@1',
            {
              defaults: {
                'group-fill': preferences.groupBackground,
                'assistant-fill': preferences.assistantBackground ?? DEFAULT_ASSISTANT_COLOR,
                'annotation-marker': preferences.annotationColor,
              },
            } satisfies AppearanceColorReadRequest,
          );
          catalogAvailable = contributions.length > 0;
          for (const record of contributions.flatMap((contribution) => contribution.colors)) {
            add(record.color, record.count);
          }
        } catch {
          // Older or temporarily stopped appearance providers fall back to content summaries.
        }
        if (!catalogAvailable) {
          try {
            const summaries = await context.capabilities.request<ContentSummary[]>('content.summaries@1');
            for (const node of summaries) {
              add(node.titleColor);
              add(node.textColor);
            }
          } catch {
            // The picker still records personal interface colors without a content provider.
          }
        }
        return [...counts.entries()]
          .map(([color, count]) => ({ color, count }))
          .sort((left, right) => right.count - left.count || left.color.localeCompare(right.color));
      };
      const appearanceUpdates = async (payloads: AppearanceUpdateRequest[]) => {
        const planGroups = await Promise.all(payloads.map((payload) =>
          context.capabilities.requestAll<AppearanceUpdatePlan>(
            'appearance.updatePlan@1',
            { ...payload, color: payload.color.toLowerCase() },
          )));
        const plans = planGroups.flat();
        const changed = plans.reduce((total, plan) => total + plan.changed, 0);
        const patches = plans.flatMap((plan) => plan.patches);
        if (patches.length === 0) return { result: { changed } };
        return {
          result: { changed },
          transaction: {
            label: payloads.length === 1
              ? appearanceLabel(payloads[0], changed)
              : `修改 ${changed} 个选中项颜色`,
            patches,
            events: plans.flatMap((plan) => plan.events ?? []),
          },
        };
      };
      const appearanceUpdate = (payload: AppearanceUpdateRequest) => appearanceUpdates([payload]);
      const emitPickerResult = (committed: boolean, color?: string) => {
        if (!colorPickerState) return;
        context.signals.emit('palette.colorPicker.result', {
          sessionId: colorPickerState.sessionId,
          color: (color ?? colorPickerState.color).toLowerCase(),
          committed,
        } satisfies ColorPickerResult);
      };
      const closePicker = (payload?: ColorPickerCloseRequest) => {
        if (!colorPickerState) return { result: { closed: false } };
        if (payload?.sessionId && payload.sessionId !== colorPickerState.sessionId) {
          return { result: { closed: false } };
        }
        if (!payload?.silent) emitPickerResult(false);
        colorPickerState = undefined;
        context.signals.emit('appearance.color.preview', { clear: true });
        context.signals.emit('palette.nodeTitlePicker.changed', { open: false });
        context.ui.deactivateSurface('overlay.modal', 'palette.node-title-picker');
        return { result: { closed: true } };
      };
      const openPicker = (next: typeof colorPickerState) => {
        if (!next) throw new Error('取色器请求不能为空');
        if (colorPickerState) emitPickerResult(false);
        colorPickerState = structuredClone(next);
        context.ui.activateSurface(
          'overlay.modal',
          'palette.node-title-picker',
          'palette.colorPicker.close',
        );
        context.signals.emit('palette.nodeTitlePicker.changed', { open: true });
        return { result: { opened: true as const } };
      };
      const openSelectionPicker = async (entityIds?: string[]) => {
        const preferences = readPreferences();
        const request = await resolveAppearanceScope(context, 'selection', preferences, entityIds);
        if (request.selectedIds.length === 0) throw new Error('请先选择要修改颜色的对象');
        const contributions = await context.capabilities.requestAll<AppearanceReadContribution>(
          'appearance.read@1',
          request,
        );
        const selected = new Set(request.selectedIds);
        const targets = contributions.flatMap((contribution) => contribution.targets)
          .filter((target) => target.entities.some((entity) => selected.has(entity.id)));
        if (targets.length === 0) throw new Error('当前选中对象暂不支持单独修改颜色');
        const anchor = targets.length === 1 && targets[0].anchor
          ? targets[0].anchor
          : await resolveSelectionAnchor(context, request.selectedItems ?? []);
        const appearancePreview: AppearancePreview = targets.length === 1
          ? {
              kind: targets[0].kind,
              entityIds: targets[0].entities.map((entity) => entity.id),
            }
          : {
              targets: targets.map((target) => ({
                kind: target.kind,
                entityIds: target.entities.map((entity) => entity.id),
              })),
            };
        return openPicker({
          sessionId: createId('selection-color'),
          color: targets[0].color,
          anchor,
          appearanceRequests: targets.map((target) => ({ kind: target.kind, entities: target.entities })),
          appearancePreview,
        });
      };

      context.commands.register({
        type: 'palette.open',
        handle: () => {
          context.ui.activateSurface('right.primary', 'palette.panel', 'palette.close');
          return workspaceStateTransaction(
            '打开全局颜色设置',
            'open',
            true,
            uiSurfaceRevealed('right.primary', 'palette', 'palette.panel'),
          );
        },
      });
      context.commands.register({
        type: 'palette.close',
        handle: () => {
          context.signals.emit('palette.preferences.preview', { clear: true });
          context.ui.deactivateSurface('right.primary', 'palette.panel');
          return workspaceStateTransaction('关闭全局颜色设置', 'open', false);
        },
      });
      context.commands.register({
        type: 'palette.setPreferences', operationLog: { version: 1, completed: true },
        validate: isPreferencesPatch,
        handle: (payload) => {
          const current = readPreferences();
          const themeId = payload.themeId ?? current.themeId;
          const theme = themeId === 'dark' ? DARK_THEME : LIGHT_THEME;
          const preferences: PalettePreferences = {
            themeId,
            editorBackground: payload.editorBackground ??
              (payload.themeId && payload.themeId !== current.themeId ? theme.tokens.editor : current.editorBackground),
            editorChromeBackground: payload.editorChromeBackground ??
              (payload.themeId && payload.themeId !== current.themeId
                ? theme.tokens.editorChrome
                : current.editorChromeBackground),
            toolbarBackground: payload.toolbarBackground ?? current.toolbarBackground,
            annotationColor: payload.annotationColor ?? current.annotationColor,
            groupBackground: payload.groupBackground ?? current.groupBackground,
            assistantBackground: payload.assistantBackground ?? current.assistantBackground ?? DEFAULT_ASSISTANT_COLOR,
          };
          if (preferences.themeId === current.themeId &&
            preferences.editorBackground === current.editorBackground &&
            preferences.editorChromeBackground === current.editorChromeBackground &&
            preferences.toolbarBackground === current.toolbarBackground &&
            preferences.annotationColor === current.annotationColor &&
            preferences.groupBackground === current.groupBackground && preferences.assistantBackground === current.assistantBackground) {
            return { result: current };
          }
          return {
            result: preferences,
            transaction: {
              label: '更新界面主题',
              history: false,
              patches: [{
                op: 'set',
                domain: 'workspace',
                namespace: PALETTE_NAMESPACE,
                key: 'preferences',
                value: preferences,
              }],
              events: [{ type: 'palette.preferences.changed', payload: preferences }],
            },
          };
        },
      });
      context.commands.register<AppearanceUpdateRequest, { changed: number }>({
        type: 'palette.applyAppearance',
        validate: isAppearanceUpdateRequest,
        handle: appearanceUpdate,
      });
      context.commands.register<{ id: import('../../protocols/appearance.ts').PalettePresetId }, PalettePreferences>({
        type: 'palette.applyPresetColors@1',
        validate: (value): value is { id: import('../../protocols/appearance.ts').PalettePresetId } => isRecord(value) && PALETTE_PRESETS.some(preset => preset.id === value.id),
        handle: async ({ id }) => {
          const preset = PALETTE_PRESETS.find(preset => preset.id === id)!;
          const request = await resolveAppearanceScope(context, 'global', readPreferences());
          const targets = (await context.capabilities.requestAll<AppearanceReadContribution>('appearance.read@1', request)).flatMap(item => item.targets);
          const colors: Partial<Record<import('../../protocols/appearance.ts').AppearanceKind, string>> = {
            'canvas-background': preset.canvasBackground, 'connection-line': preset.connectionColor, 'connection-junction': preset.junctionColor,
          };
          const requests = targets.filter(target => colors[target.kind]).map(target => ({ kind: target.kind, color: colors[target.kind]!, entities: target.entities }));
          const outcome = await appearanceUpdates(requests);
          return { ...outcome, result: preset.preferences };
        },
      });
      context.commands.register({ type: 'palette.applyPreset@1',
        validate: (value): value is { id: import('../../protocols/appearance.ts').PalettePresetId } =>
          isRecord(value) && PALETTE_PRESETS.some(preset => preset.id === value.id) && Object.keys(value).length === 1,
        handle: async input => {
          const preferences = await context.commands.invoke('palette.applyPresetColors@1', input);
          await context.commands.invoke('palette.setPreferences', preferences);
          return { result: preferences };
        },
      });
      context.commands.register<undefined, { changed: number }>({
        type: 'palette.resetAppearance',
        handle: async () => {
          const plans = await context.capabilities.requestAll<AppearanceUpdatePlan>('appearance.resetPlan@1');
          const changed = plans.reduce((total, plan) => total + plan.changed, 0);
          const patches = plans.flatMap((plan) => plan.patches);
          if (patches.length === 0) return { result: { changed } };
          return {
            result: { changed },
            transaction: {
              label: '重置画布颜色',
              patches,
              events: plans.flatMap((plan) => plan.events ?? []),
            },
          };
        },
      });
      context.commands.register<ColorPickerOpenRequest, { opened: true }>({
        type: 'palette.colorPicker.open',
        validate: isColorPickerOpenRequest,
        handle: (payload) => openPicker(payload),
      });
      context.commands.register<ColorPickerCommitRequest>({
        type: 'palette.colorPicker.commit',
        validate: isColorPickerCommitRequest,
        handle: async (payload) => {
          if (!colorPickerState || payload.sessionId !== colorPickerState.sessionId) {
            return { result: { committed: false } };
          }
          colorPickerState.color = payload.color.toLowerCase();
          if (!colorPickerState.appearanceRequests) return { result: { committed: true } };
          return appearanceUpdates(colorPickerState.appearanceRequests.map((request) => ({
            ...request,
            color: payload.color,
          })));
        },
      });
      context.commands.register<ColorPickerCloseRequest>({
        type: 'palette.colorPicker.close',
        validate: isColorPickerCloseRequest,
        handle: closePicker,
      });
      context.commands.register<NodeTitleColorPickerOpenRequest, { opened: true }>({
        type: 'palette.nodeTitlePicker.open',
        validate: isNodeTitleColorPickerOpenRequest,
        handle: (payload) => openPicker({
          sessionId: `node-title:${payload.targets.map((target) => `${target.id}:${target.revision}`).join(',')}`,
          color: payload.targets[0].expectedColor,
          anchor: payload.anchor,
          appearanceRequests: [{
            kind: 'node-title',
            entities: payload.targets,
          }],
          appearancePreview: {
            kind: 'node-title',
            entityIds: payload.targets.map((target) => target.id),
          },
          legacyTargets: payload.targets,
        }),
      });
      context.commands.register({
        type: 'palette.nodeTitlePicker.close',
        handle: () => closePicker(),
      });
      context.commands.register({
        type: 'palette.selectionColor.open',
        handle: () => openSelectionPicker(),
      });
      context.commands.register({
        type: 'palette.selectionColor.openFor@1',
        validate: (input): input is { ids: string[] } =>
          isRecord(input) && Object.keys(input).length === 1 && Array.isArray(input.ids) &&
          input.ids.length > 0 && input.ids.length <= 5000 &&
          input.ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200) &&
          new Set(input.ids).size === input.ids.length,
        handle: input => openSelectionPicker(input.ids),
      });
      context.queries.register<undefined, ColorPickerState | undefined>({
        type: 'palette.colorPicker.state',
        handle: async () => colorPickerState ? {
          sessionId: colorPickerState.sessionId,
          color: colorPickerState.color,
          anchor: structuredClone(colorPickerState.anchor),
          open: true,
          colors: await readCanvasColors(),
          appearancePreview: colorPickerState.appearancePreview
            ? structuredClone(colorPickerState.appearancePreview)
            : undefined,
        } : undefined,
      });
      context.queries.register<undefined, NodeTitleColorPickerState | undefined>({
        type: 'palette.nodeTitlePicker.state',
        handle: async () => colorPickerState?.legacyTargets ? {
          targets: structuredClone(colorPickerState.legacyTargets),
          anchor: structuredClone(colorPickerState.anchor),
          open: true,
          titleColors: await readTitleColors(),
        } : undefined,
      });

      context.events.subscribe('palette.preferences.changed', () => {
        applyTheme();
        context.signals.emit(PALETTE_PREFERENCES_CHANGED, { version: 1 });
      });
      context.signals.subscribe<PalettePreferencesPreview>('palette.preferences.preview', (message) => {
        applyTheme(message.payload.clear ? undefined : message.payload);
      });
      const invalidateTargets = () => context.signals.emit('palette.targets.invalidated');
      context.events.subscribe('selection.changed', invalidateTargets);
      context.events.subscribe('editor.panes.changed', invalidateTargets);
      context.events.subscribe('editor.active.changed', invalidateTargets);
      context.events.subscribe('node.appearance.changed', invalidateTargets);
      context.events.subscribe('canvas.appearance.changed', invalidateTargets);
      context.events.subscribe('connection.appearance.changed', invalidateTargets);
      context.events.subscribe('content.format.changed', invalidateTargets);
      context.events.subscribe('history.changed', () => { applyTheme(); invalidateTargets(); });
      context.events.subscribe('document.replaced', invalidateTargets);
      context.capabilities.provide({ key: 'palette.state@1', invoke: readState });
      context.capabilities.provide<undefined, AppearanceTarget[]>({
        key: 'palette.targets@1',
        invoke: async () => {
          const request = await resolveAppearanceScope(context, 'global', readPreferences());
          const contributions = await context.capabilities.requestAll<AppearanceReadContribution>(
            'appearance.read@1',
            request,
          );
          const targets = contributions.flatMap((contribution) => contribution.targets);
          const duplicates = targets.filter(
            (target, index) => targets.findIndex((candidate) => candidate.kind === target.kind) !== index,
          );
          if (duplicates.length > 0) throw new Error(`外观能力冲突：${duplicates[0].kind}`);
          return targets;
        },
      });
      context.capabilities.provide<undefined, PaletteTitleColorRecord[]>({
        key: 'palette.titleColors@1',
        invoke: readTitleColors,
      });

      context.ui.contribute({
        id: 'palette.panel',
        slot: 'right.primary',
        kind: 'view',
        label: '全局颜色设置',
        component: panel,
        settings: { version: 1, label: '外观', icon: 'palette', order: 40, openCommand: 'palette.open' },
      });
      context.ui.contribute({
        id: 'palette.node-title-picker',
        slot: 'overlay.modal',
        kind: 'view',
        label: '全局取色器',
        component: colorPicker,
        priority: 45,
      });
      context.ui.contribute({
        id: 'palette.selection-color-button',
        slot: 'top.primary',
        kind: 'button',
        label: '修改选中项颜色',
        tooltip: '修改选中项颜色（P）',
        icon: 'palette',
        group: 'appearance',
        command: 'palette.selectionColor.open',
        priority: 40,
      });
      context.ui.shortcut({
        id: 'palette.open-shortcut',
        chord: 'mod+shift+c',
        command: 'palette.open',
        label: '打开全局颜色设置',
      });
      context.ui.shortcut({
        id: 'palette.selection-color-shortcut',
        chord: 'p',
        command: 'palette.selectionColor.open',
        label: '修改选中项颜色',
        category: '外观',
      });
      resetOperation.register(context);
      context.ui.action({
        id: 'palette.open-action',
        label: '打开全局颜色设置',
        command: 'palette.open',
        category: '外观',
        keywords: ['全局颜色', '主题', '颜色', '背景', 'theme'],
        priority: 30,
      });
      context.ui.action({
        id: 'palette.selection-color-action',
        localTool: { version: 2, command: 'palette.selectionColor.openFor@1', effect: 'workspace', resultMode: 'returned',
          inputSchema: { type: 'object', required: ['ids'], additionalProperties: false, properties: {
            ids: { type: 'array', minItems: 1, maxItems: 5000, uniqueItems: true, items: { type: 'string' } },
          } } },
        label: '修改选中项颜色',
        command: 'palette.selectionColor.open',
        category: '编辑',
        keywords: ['调色盘', '选中项', '局部颜色', 'palette', 'color'],
        priority: 90,
      });

      applyTheme();
      if (readState().open) {
        context.ui.activateSurface('right.primary', 'palette.panel', 'palette.close');
      }
    },
    stop(context) {
      if (colorPickerState) {
        context.signals.emit('palette.colorPicker.result', {
          sessionId: colorPickerState.sessionId,
          color: colorPickerState.color.toLowerCase(),
          committed: false,
        } satisfies ColorPickerResult);
        context.signals.emit('palette.nodeTitlePicker.changed', { open: false });
        colorPickerState = undefined;
      }
      context.signals.emit('appearance.color.preview', { clear: true });
      context.signals.emit('palette.preferences.preview', { clear: true });
      context.ui.deactivateSurface('overlay.modal', 'palette.node-title-picker');
      context.ui.deactivateSurface('right.primary', 'palette.panel');
    },
  };
}

async function resolveAppearanceScope(
  context: PluginContext,
  mode: AppearanceReadRequest['mode'],
  preferences: PalettePreferences,
  entityIds?: string[],
): Promise<AppearanceReadRequest> {
  let selectedIds: string[] = [];
  let selectedItems: SelectionItem[] = [];
  let activeNodeId: string | undefined;
  if (entityIds) {
    const selection = await context.capabilities.request<SelectionSnapshot>('selection.resolve@1', { ids: entityIds, mode: 'replace' });
    if (selection.ids.length !== entityIds.length) {
      throw new Error('指定调色的对象已经失效。');
    }
    selectedIds = selection.ids;
    selectedItems = selection.items;
  } else {
    try {
      const selection = await context.capabilities.request<SelectionSnapshot>('selection.read@1');
      selectedIds = selection.ids;
      selectedItems = selection.items;
    } catch {
      // Selection is optional; canvas appearance remains available without it.
    }
  }
  try {
    activeNodeId = await context.capabilities.request<string | undefined>('editor.activeNode@1');
  } catch {
    // Editor is optional; selected text nodes become the body-color scope.
  }
  if (entityIds && activeNodeId && !selectedIds.includes(activeNodeId)) activeNodeId = undefined;
  return {
    mode,
    selectedIds,
    selectedItems,
    activeNodeId,
    defaults: {
      'group-fill': preferences.groupBackground,
      'assistant-fill': preferences.assistantBackground ?? DEFAULT_ASSISTANT_COLOR,
      'annotation-marker': preferences.annotationColor,
    },
  };
}

async function resolveSelectionAnchor(
  context: PluginContext,
  selectedItems: SelectionItem[],
): Promise<ColorPickerOpenRequest['anchor']> {
  const selected = new Set(selectedItems.map((item) => item.id));
  let bounds: Array<{ x: number; y: number; width: number; height: number }> = [];
  try {
    const contributions = await context.capabilities.requestAll<SelectionCatalogContribution>(
      'selection.entities@1',
    );
    bounds = contributions.flatMap((contribution) => contribution.entities)
      .filter((entity) => selected.has(entity.id) && entity.bounds)
      .map((entity) => entity.bounds!);
  } catch {
    // A stopped canvas owner can leave a valid selection without a geometry provider.
  }
  let viewport: CanvasViewportSize = { width: globalThis.innerWidth || 1200, height: globalThis.innerHeight || 800 };
  try {
    viewport = await context.capabilities.request<CanvasViewportSize>('canvas.viewport@1');
  } catch {
    // The viewport fallback still gives the picker a deterministic on-screen position.
  }
  if (bounds.length === 0) {
    return {
      x: (viewport.left ?? 0) + viewport.width / 2 - 1,
      y: (viewport.top ?? 0) + viewport.height / 2 - 1,
      width: 2,
      height: 2,
    };
  }
  let camera: CameraState = { x: 0, y: 0, zoom: 1 };
  try {
    camera = await context.capabilities.request<CameraState>('canvas.camera@1');
  } catch {
    // Headless tests and a stopped canvas use identity world-to-screen conversion.
  }
  const left = Math.min(...bounds.map((item) => item.x));
  const top = Math.min(...bounds.map((item) => item.y));
  const right = Math.max(...bounds.map((item) => item.x + item.width));
  const bottom = Math.max(...bounds.map((item) => item.y + item.height));
  return {
    x: (viewport.left ?? 0) + camera.x + left * camera.zoom,
    y: (viewport.top ?? 0) + camera.y + top * camera.zoom,
    width: Math.max(1, (right - left) * camera.zoom),
    height: Math.max(1, (bottom - top) * camera.zoom),
  };
}

function workspaceStateTransaction(
  label: string,
  key: string,
  value: unknown,
  revealed?: ReturnType<typeof uiSurfaceRevealed>,
) {
  return {
    transaction: {
      label,
      history: false,
      patches: [{ op: 'set' as const, domain: 'workspace' as const, namespace: PALETTE_NAMESPACE, key, value }],
      ...(revealed ? {
        events: [{ type: UI_SURFACE_REVEALED_EVENT, payload: revealed }],
      } : {}),
    },
  };
}

function normalizePreferences(value: unknown): PalettePreferences {
  const themeId = isRecord(value) && (value.themeId === 'light' || value.themeId === 'dark')
    ? value.themeId
    : 'light';
  const theme = themeId === 'dark' ? DARK_THEME : LIGHT_THEME;
  const editorBackground = isRecord(value) && typeof value.editorBackground === 'string' &&
    isHexColor(value.editorBackground)
    ? value.editorBackground.toLowerCase()
    : theme.tokens.editor;
  const editorChromeBackground = isRecord(value) && typeof value.editorChromeBackground === 'string' &&
    isHexColor(value.editorChromeBackground)
    ? value.editorChromeBackground.toLowerCase()
    : theme.tokens.editorChrome;
  const toolbarBackground = isRecord(value) && typeof value.toolbarBackground === 'string' &&
    isHexColor(value.toolbarBackground)
    ? value.toolbarBackground.toLowerCase()
    : themeId === 'dark' ? '#1c1e23' : '#fafaf9';
  const annotationColor = isRecord(value) && typeof value.annotationColor === 'string' &&
    isHexColor(value.annotationColor)
    ? value.annotationColor.toLowerCase()
    : theme.tokens.annotation;
  const groupBackground = isRecord(value) && typeof value.groupBackground === 'string' &&
    isHexColor(value.groupBackground)
    ? value.groupBackground.toLowerCase()
    : theme.tokens.groupBackground;
  return {
    themeId,
    editorBackground,
    editorChromeBackground,
    toolbarBackground,
    annotationColor,
    groupBackground,
    assistantBackground: isRecord(value) && typeof value.assistantBackground === 'string' && isHexColor(value.assistantBackground) ? value.assistantBackground.toLowerCase() : DEFAULT_ASSISTANT_COLOR,
  };
}

function isPreferencesPatch(value: unknown): value is PalettePreferencesPatch {
  return isRecord(value) &&
    Object.keys(value).every((key) =>
      key === 'themeId' || key === 'editorBackground' || key === 'editorChromeBackground' ||
      key === 'toolbarBackground' || key === 'annotationColor' || key === 'groupBackground' || key === 'assistantBackground') &&
    (value.themeId === undefined || value.themeId === 'light' || value.themeId === 'dark') &&
    (value.editorBackground === undefined || typeof value.editorBackground === 'string' &&
      isHexColor(value.editorBackground)) &&
    (value.editorChromeBackground === undefined || typeof value.editorChromeBackground === 'string' &&
      isHexColor(value.editorChromeBackground)) &&
    (value.toolbarBackground === undefined || typeof value.toolbarBackground === 'string' &&
      isHexColor(value.toolbarBackground)) &&
    (value.annotationColor === undefined || typeof value.annotationColor === 'string' &&
      isHexColor(value.annotationColor)) &&
    (value.assistantBackground === undefined || typeof value.assistantBackground === 'string' && isHexColor(value.assistantBackground)) &&
    (value.groupBackground === undefined || typeof value.groupBackground === 'string' &&
      isHexColor(value.groupBackground));
}

function isAppearanceUpdateRequest(value: unknown): value is AppearanceUpdateRequest {
  return isRecord(value) &&
    (value.kind === 'canvas-background' || value.kind === 'connection-line' || value.kind === 'connection-junction' ||
      value.kind === 'connection-label-background' || value.kind === 'connection-label-text' ||
      value.kind === 'node-title' || value.kind === 'text-color' || value.kind === 'assistant-fill' ||
      value.kind === 'group-fill' || value.kind === 'annotation-marker') &&
    typeof value.color === 'string' && isHexColor(value.color) &&
    Array.isArray(value.entities) && value.entities.length > 0 &&
    value.entities.every((entity) => isRecord(entity) &&
      typeof entity.id === 'string' &&
      Number.isInteger(entity.revision) &&
      typeof entity.expectedColor === 'string' &&
      isHexColor(entity.expectedColor));
}

function isNodeTitleColorPickerOpenRequest(value: unknown): value is NodeTitleColorPickerOpenRequest {
  return isRecord(value) &&
    Array.isArray(value.targets) && value.targets.length > 0 &&
    value.targets.every((target) => isRecord(target) &&
      typeof target.id === 'string' &&
      Number.isInteger(target.revision) &&
      typeof target.expectedColor === 'string' &&
      isHexColor(target.expectedColor)) &&
    isRecord(value.anchor) &&
    Number.isFinite(value.anchor.x) &&
    Number.isFinite(value.anchor.y) &&
    Number.isFinite(value.anchor.width) && (value.anchor.width as number) >= 0 &&
    Number.isFinite(value.anchor.height) && (value.anchor.height as number) >= 0;
}

function isColorPickerOpenRequest(value: unknown): value is ColorPickerOpenRequest {
  return isRecord(value) &&
    typeof value.sessionId === 'string' && value.sessionId.length > 0 &&
    typeof value.color === 'string' && isHexColor(value.color) &&
    isPaletteAnchor(value.anchor);
}

function isColorPickerCommitRequest(value: unknown): value is ColorPickerCommitRequest {
  return isRecord(value) &&
    typeof value.sessionId === 'string' && value.sessionId.length > 0 &&
    typeof value.color === 'string' && isHexColor(value.color);
}

function isColorPickerCloseRequest(value: unknown): value is ColorPickerCloseRequest {
  return value === undefined || isRecord(value) &&
    (value.sessionId === undefined || typeof value.sessionId === 'string') &&
    (value.silent === undefined || typeof value.silent === 'boolean');
}

function isPaletteAnchor(value: unknown): value is ColorPickerOpenRequest['anchor'] {
  return isRecord(value) &&
    Number.isFinite(value.x) && Number.isFinite(value.y) &&
    Number.isFinite(value.width) && (value.width as number) >= 0 &&
    Number.isFinite(value.height) && (value.height as number) >= 0;
}

function appearanceLabel(input: AppearanceUpdateRequest, changed: number): string {
  const name = input.kind === 'canvas-background'
    ? '画布背景'
    : input.kind === 'connection-junction' ? '中转点' : input.kind === 'connection-line'
      ? '连接曲线'
      : input.kind === 'connection-label-background'
        ? '连接文字框'
        : input.kind === 'connection-label-text'
          ? '连接文字'
      : input.kind === 'node-title'
        ? '节点标题栏'
        : input.kind === 'text-color'
          ? '正文文字'
          : input.kind === 'group-fill'
            ? '群组'
            : '注释标记';
  return changed > 1 ? `修改 ${changed} 个${name}颜色` : `修改${name}颜色`;
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/iu.test(value);
}

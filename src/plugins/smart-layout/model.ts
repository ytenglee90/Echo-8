import { isRecord, type PluginDefinition } from '../../core/contracts.ts';
import { SpatialHashIndex } from '../../services/spatial-index.ts';
import type {
  ArrangeMode,
  GridArrangePlan,
  GridArrangePlanRequest,
  SmartSnapRequest,
  SmartSnapResult,
  SmartResizeSnapRequest,
  SmartResizeSnapResult,
  SmartLayoutSettings,
} from '../../protocols/layout.ts';
import type {
  SelectableEntity,
  SelectionCatalogContribution,
  SelectionSnapshot,
} from '../../protocols/selection.ts';
import type { WorldBounds } from '../../protocols/viewport.ts';
import { defineManifest } from '../manifest.ts';
import { defineOperations } from '../../ui/operation-contributions.ts';
import { snapDraggedBounds, snapResizedBounds } from './alignment.ts';

interface SnapEntity extends WorldBounds {
  id: string;
  kind: 'text-node' | 'group' | 'connection-junction' | 'assistant';
  contains?: string[];
}

const SNAP_SEARCH_MARGIN = 960;
const DISTANT_AXIS_REFERENCE_LIMIT = 36;
const ARRANGE_CYCLE_RESET_MS = 1_600;
const additionalOperations = defineOperations([
  { id: 'smart-layout.arrange-fixed-grid-shortcut', command: 'node.arrangeSelectedGrid', label: '将选中节点排列为宫格', category: '群组与排列' },
  { id: 'smart-layout.arrange-horizontal-shortcut', command: 'node.arrangeSelectedGrid.horizontal', label: '将选中节点横向排列', category: '群组与排列' },
  { id: 'smart-layout.arrange-vertical-shortcut', command: 'node.arrangeSelectedGrid.vertical', label: '将选中节点纵向排列', category: '群组与排列' },
]);

export function createSmartLayoutPlugin(arrangeGridActions?: unknown): PluginDefinition {
  return {
    manifest: defineManifest('smart-layout', '智能参考线与自动排列', {
      namespaces: ['smartLayout'], namespaceDomains: { smartLayout: 'workspace' },
      requiresCapabilities: ['selection.read@1', 'selection.entities@1', 'layout.gridPlan@1'],
      providesCapabilities: ['layout.snap@1', 'layout.resizeSnap@1', 'layout.settings@1'],
      commands: [
        'layout.toggleGuides@1', 'layout.toggleSnap@1',
        'layout.arrangeNodes@1',
        'node.arrangeSelectedCycle',
        'node.arrangeSelectedGrid',
        'node.arrangeSelectedGrid.horizontal',
        'node.arrangeSelectedGrid.vertical',
      ],
      events: ['plugin.lifecycle.changed', 'layout.settings.changed@1'],
      signals: ['content.catalog.invalidated', 'groups.invalidated', 'connections.invalidated', 'selection.entities.invalidated@1', 'canvas.snap.preview'],
      ui: ['smart-layout.arrange-grid'],
      actions: [
        'smart-layout.toggle-guides-action', 'smart-layout.toggle-snap-action',
        'smart-layout.arrange-grid-action',
      ],
      shortcuts: [
        ...additionalOperations.shortcuts,
        'smart-layout.toggle-guides-shortcut', 'smart-layout.toggle-snap-shortcut',
        'smart-layout.arrange-grid-shortcut',
      ],
      permissions: ['store.own.read', 'store.own.write', 'ui.top.contribute', 'ui.action.register', 'ui.shortcut.register'],
    }),

    async start(context) {
      additionalOperations.register(context);
      const settings = (): SmartLayoutSettings => ({
        guides: context.store.readValue<boolean>('smartLayout', 'guides') !== false,
        snap: context.store.readValue<boolean>('smartLayout', 'snap') !== false,
      });
      context.capabilities.provide({ key: 'layout.settings@1', invoke: settings });
      for (const [key, command, label] of [
        ['guides', 'layout.toggleGuides@1', '智能参考线'],
        ['snap', 'layout.toggleSnap@1', '自动吸附'],
      ] as const) {
        context.commands.register({ type: command, handle: () => {
          const next = { ...settings(), [key]: !settings()[key] };
          return { result: next, transaction: { label: `切换${label}`, history: false,
            patches: [{ op: 'set', domain: 'workspace', namespace: 'smartLayout', key, value: next[key] }],
            events: [{ type: 'layout.settings.changed@1', payload: next }] } };
        } });
        context.ui.shortcut({ id: `smart-layout.toggle-${key}-shortcut`, label: `打开或关闭${label}`, command, category: '选择与排列' });
        context.ui.action({ id: `smart-layout.toggle-${key}-action`, label: `打开或关闭${label}`, command,
          category: '设置', keywords: ['对齐', '拖动', '吸附', '参考线', 'snap', 'guides'], priority: key === 'guides' ? 50 : 51 });
      }
      context.events.subscribe('layout.settings.changed@1', () => context.signals.emit('canvas.snap.preview', { clear: true }));
      const allEntities = new SpatialHashIndex<SnapEntity>();
      const topLevelEntities = new SpatialHashIndex<SnapEntity>();
      let allEntityList: SnapEntity[] = [];
      let topLevelEntityList: SnapEntity[] = [];
      let refreshVersion = 0;

      const refreshReferences = async () => {
        const version = ++refreshVersion;
        const catalogs = await context.capabilities.requestAll<SelectionCatalogContribution>(
          'selection.entities@1',
        );
        if (version !== refreshVersion) return;
        const entities = catalogs
          .flatMap((catalog) => catalog.entities)
          .flatMap(toSnapEntity);
        const contained = new Set(
          entities.filter((entity) => entity.kind === 'group').flatMap((entity) => entity.contains ?? []),
        );
        const topLevel = entities.filter((entity) =>
          entity.kind === 'group' || !contained.has(entity.id));
        allEntityList = entities;
        topLevelEntityList = topLevel;
        allEntities.rebuild(entities, (entity) => entity.id, (entity) => entity);
        topLevelEntities.rebuild(topLevel, (entity) => entity.id, (entity) => entity);
      };
      const scheduleRefresh = () => {
        void refreshReferences().catch((error) => {
          context.diagnostics.warn('智能布局参考对象刷新失败', error);
        });
      };

      context.signals.subscribe('content.catalog.invalidated', scheduleRefresh);
      context.signals.subscribe('groups.invalidated', scheduleRefresh);
      context.signals.subscribe('connections.invalidated', scheduleRefresh);
      context.signals.subscribe('selection.entities.invalidated@1', scheduleRefresh);
      context.events.subscribe('plugin.lifecycle.changed', scheduleRefresh);
      await refreshReferences();

      context.capabilities.provide<SmartSnapRequest, SmartSnapResult>({
        key: 'layout.snap@1',
        invoke: (input) => {
          if (!isSmartSnapRequest(input)) throw new Error('智能吸附请求不正确');
          const state = settings();
          if (!state.guides && !state.snap) return { offsetX: 0, offsetY: 0, guides: [] };
          const moving = new Set(input.movingIds);
          const margin = Math.max(SNAP_SEARCH_MARGIN, input.threshold * 8);
          const index = input.mode === 'group' ? topLevelEntities : allEntities;
          const entityList = input.mode === 'group' ? topLevelEntityList : allEntityList;
          const nearby = index.query({
            x: input.dragged.x - margin,
            y: input.dragged.y - margin,
            width: input.dragged.width + margin * 2,
            height: input.dragged.height + margin * 2,
          });
          // Equal-spacing guides often need one distant sibling that sits well
          // beyond the ordinary pointer-neighbourhood. Keep the hot path bounded:
          // merge only the nearest entities on each axis, never scan pairs across
          // the entire document inside the alignment engine.
          const references = mergeSnapReferences(
            nearby,
            nearestOnAxes(input.dragged, entityList, DISTANT_AXIS_REFERENCE_LIMIT),
          ).filter((entity) =>
            !moving.has(entity.id) && !(entity.contains ?? []).some((id) => moving.has(id)));
          const result = snapDraggedBounds(input.dragged, references, input.threshold);
          return { offsetX: state.snap ? result.offsetX : 0, offsetY: state.snap ? result.offsetY : 0,
            guides: state.guides ? result.guides : [] };
        },
      });

      context.capabilities.provide<SmartResizeSnapRequest, SmartResizeSnapResult>({
        key: 'layout.resizeSnap@1',
        invoke: (input) => {
          if (!isSmartResizeSnapRequest(input)) throw new Error('缩放智能吸附请求不正确');
          const state = settings();
          if (!state.guides && !state.snap) return { width: input.resized.width, height: input.resized.height, guides: [] };
          const margin = Math.max(SNAP_SEARCH_MARGIN, input.threshold * 8);
          const nearby = allEntities.query({
            x: input.resized.x - margin,
            y: input.resized.y - margin,
            width: input.resized.width + margin * 2,
            height: input.resized.height + margin * 2,
          }).filter((entity) =>
            entity.id !== input.resizingId && !(entity.contains ?? []).includes(input.resizingId));
          const result = snapResizedBounds(input.resized, nearby, input.threshold);
          return { width: state.snap ? result.width : input.resized.width,
            height: state.snap ? result.height : input.resized.height, guides: state.guides ? result.guides : [] };
        },
      });

      const buildArrangement = async (mode: ArrangeMode, explicitIds?: string[]) => {
        const nodeIds = explicitIds ?? (await context.capabilities.request<SelectionSnapshot>('selection.read@1')).ids;
        const plan = await context.capabilities.request<GridArrangePlan>(
          'layout.gridPlan@1',
          { nodeIds, mode } satisfies GridArrangePlanRequest,
        );
        if (explicitIds && plan.selected !== explicitIds.length) throw new Error('需要排列的部分卡片已失效，请重新选中。');
        const modeLabel = mode === 'grid' ? '宫格' : mode === 'horizontal' ? '横排' : '竖排';
        return {
          plan,
          outcome: {
            result: {
              selected: plan.selected,
              changed: plan.changed,
              columns: plan.columns,
              mode,
            },
            transaction: plan.patches.length > 0 ? {
              label: `${modeLabel}排列 ${plan.selected} 个文本节点`,
              patches: plan.patches,
              events: plan.events,
            } : undefined,
          },
        };
      };
      context.commands.register<{ nodeIds: string[]; mode: ArrangeMode }>({
        type: 'layout.arrangeNodes@1',
        validate: (input): input is { nodeIds: string[]; mode: ArrangeMode } =>
          isRecord(input) && Object.keys(input).length === 2 && typeof input.mode === 'string' &&
          ['grid', 'horizontal', 'vertical'].includes(input.mode) &&
          Array.isArray(input.nodeIds) && input.nodeIds.length > 0 && input.nodeIds.length <= 100 &&
          input.nodeIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200) &&
          new Set(input.nodeIds).size === input.nodeIds.length,
        handle: async ({ mode, nodeIds }) => (await buildArrangement(mode, nodeIds)).outcome,
      });
      const arrange = (type: string, mode: ArrangeMode) => context.commands.register({
        type,
        handle: async () => {
          const { outcome } = await buildArrangement(mode);
          const result = outcome.result as {
            selected: number;
            changed: number;
            columns: number;
          };
          return {
            ...outcome,
            result: {
              selected: result.selected,
              changed: result.changed,
              columns: result.columns,
            },
          };
        },
      });
      let nextCycleMode: ArrangeMode = 'grid';
      let lastCycleAt = 0;
      context.commands.register({
        type: 'node.arrangeSelectedCycle',
        handle: async () => {
          const now = Date.now();
          if (now - lastCycleAt > ARRANGE_CYCLE_RESET_MS) nextCycleMode = 'grid';
          const mode = nextCycleMode;
          nextCycleMode = mode === 'grid' ? 'horizontal' : mode === 'horizontal' ? 'vertical' : 'grid';
          lastCycleAt = now;
          const { outcome } = await buildArrangement(mode);
          return {
            ...outcome,
            result: {
              ...(outcome.result as Record<string, unknown>),
              nextMode: nextCycleMode,
              resetAfterMs: ARRANGE_CYCLE_RESET_MS,
            },
          };
        },
      });
      arrange('node.arrangeSelectedGrid', 'grid');
      arrange('node.arrangeSelectedGrid.horizontal', 'horizontal');
      arrange('node.arrangeSelectedGrid.vertical', 'vertical');

      context.ui.contribute({
        id: 'smart-layout.arrange-grid',
        slot: 'top.primary',
        kind: 'view',
        label: '自动排列',
        group: 'appearance',
        component: arrangeGridActions,
        priority: 20,
      });
      context.ui.shortcut({
        id: 'smart-layout.arrange-grid-shortcut',
        chord: 'mod+shift+l',
        command: 'node.arrangeSelectedCycle',
        label: '自动排列选中文字节点（宫格、横排、竖排）',
        category: '选择与排列',
      });
      context.ui.action({
        id: 'smart-layout.arrange-grid-action',
        label: '自动排列选中文字节点（宫格、横排、竖排）',
        command: 'node.arrangeSelectedCycle',
        category: '选择与排列',
        keywords: ['排列', '宫格', '网格', '横排', '竖排', '对齐', '恢复大小', 'arrange', 'grid'],
        priority: 67,
      });
    },
  };
}

function toSnapEntity(entity: SelectableEntity): SnapEntity[] {
  if (!entity.bounds || (entity.kind !== 'text-node' && entity.kind !== 'group' && entity.kind !== 'connection-junction' && entity.kind !== 'assistant')) return [];
  const values = [entity.bounds.x, entity.bounds.y, entity.bounds.width, entity.bounds.height];
  if (!values.every(Number.isFinite)) return [];
  return [{
    id: entity.id,
    kind: entity.kind,
    ...entity.bounds,
    ...(entity.kind === 'connection-junction' ? {
      x: entity.bounds.x + entity.bounds.width / 2,
      y: entity.bounds.y + entity.bounds.height / 2,
      width: 0,
      height: 0,
    } : {}),
    ...(entity.contains ? { contains: [...entity.contains] } : {}),
  }];
}

function nearestOnAxes(
  dragged: WorldBounds,
  entities: SnapEntity[],
  limit: number,
): SnapEntity[] {
  const centerX = dragged.x + dragged.width / 2;
  const centerY = dragged.y + dragged.height / 2;
  const horizontal = entities
    .filter((entity) => rangesOverlap(
      dragged.y,
      dragged.y + dragged.height,
      entity.y,
      entity.y + entity.height,
    ))
    .sort((left, right) =>
      Math.abs(left.x + left.width / 2 - centerX) -
      Math.abs(right.x + right.width / 2 - centerX) || left.id.localeCompare(right.id))
    .slice(0, limit);
  const vertical = entities
    .filter((entity) => rangesOverlap(
      dragged.x,
      dragged.x + dragged.width,
      entity.x,
      entity.x + entity.width,
    ))
    .sort((left, right) =>
      Math.abs(left.y + left.height / 2 - centerY) -
      Math.abs(right.y + right.height / 2 - centerY) || left.id.localeCompare(right.id))
    .slice(0, limit);
  return mergeSnapReferences(horizontal, vertical);
}

function mergeSnapReferences(...collections: SnapEntity[][]): SnapEntity[] {
  const merged = new Map<string, SnapEntity>();
  for (const collection of collections) {
    for (const entity of collection) merged.set(entity.id, entity);
  }
  return [...merged.values()];
}

function rangesOverlap(firstStart: number, firstEnd: number, secondStart: number, secondEnd: number): boolean {
  return firstStart <= secondEnd && firstEnd >= secondStart;
}

function isSmartSnapRequest(value: unknown): value is SmartSnapRequest {
  if (!value || typeof value !== 'object') return false;
  const input = value as Partial<SmartSnapRequest>;
  const bounds = input.dragged;
  return Boolean(
    bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) &&
    Array.isArray(input.movingIds) && input.movingIds.every((id) => typeof id === 'string') &&
    (input.mode === 'nodes' || input.mode === 'group') &&
    Number.isFinite(input.threshold) && (input.threshold ?? 0) > 0,
  );
}

function isSmartResizeSnapRequest(value: unknown): value is SmartResizeSnapRequest {
  if (!value || typeof value !== 'object') return false;
  const input = value as Partial<SmartResizeSnapRequest>;
  const bounds = input.resized;
  return Boolean(
    bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) &&
    typeof input.resizingId === 'string' && input.resizingId.length > 0 &&
    Number.isFinite(input.threshold) && (input.threshold ?? 0) > 0,
  );
}

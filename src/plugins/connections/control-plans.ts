import { createId, type PluginContext } from '../../core/contracts.ts';
import { isConnectionLoopControl,normalizeConnectionLabelSize, DEFAULT_CONNECTION_LABEL_HEIGHT, DEFAULT_CONNECTION_LABEL_WIDTH, isTitleConnection, resolveConnectionEndpoints, normalizeAssistantConnectionV2, type ConnectionRecord } from '../../protocols/connections.ts';
import type { CanvasControlConnectionRequest, CanvasControlPatchPlan } from '../../protocols/canvas-control.ts';
import { validateCanvasControlActions } from '../../services/canvas-control-validation.ts';
import { assertJunctionChanges,logicalConnectionPaths } from './junctions.ts';

export function registerConnectionControlPlans(context: PluginContext, readConnections: () => Record<string, ConnectionRecord>): void {
  for (const version of [1, 2, 3] as const) {
  context.capabilities.provide<CanvasControlConnectionRequest, CanvasControlPatchPlan>({
    key: `canvasControl.connectionsPlan@${version}`,
    invoke: async input => {
      validateCanvasControlActions(input?.actions, false, version === 2 ? 3 : 1,version===3);
      if (input.actions.some(action => action.type !== 'create-connection' && action.type !== 'update-connection') || !Array.isArray(input.expected) || !Array.isArray(input.nodes)) throw new Error('连线操作计划无效');
      const originals = Object.values(readConnections());
      const connections = new Map(originals.map(edge => [edge.id, edge]));
      const nodes = new Map(input.nodes.map(node => [node.id, node]));
      const created: Record<string, string> = Object.create(null) as Record<string, string>;
      const changed: ConnectionRecord[] = [];
      for (const action of input.actions) {
        const current = action.type === 'update-connection' ? connections.get(action.id) : undefined;
        if (action.type === 'update-connection' && (!current || current.revision !== input.expected.find(edge => edge.id === action.id)?.revision)) throw new Error('连线已经变化，请重新生成操作计划');
        const control=input.connectionControls?.[action.type==='create-connection'?action.ref:action.id];
        if(control!==undefined&&!isConnectionLoopControl(control))throw new Error('循环线属性版本或轮数无效');
        if(current&&control&&action.from===undefined&&action.to===undefined){
          const edge={...current,control,revision:current.revision+1,...action.label!==undefined?{label:action.label}:{}};
          connections.set(edge.id,edge);changed.push(edge);continue;
        }
        const fromId = action.from ?? current?.from.nodeId, toId = action.to ?? current?.to.nodeId;
        const from = fromId && nodes.get(fromId), to = toId && nodes.get(toId);
        if (!from || !to || from.id === to.id || from.kind === 'junction' || to.kind === 'junction') throw new Error('连线端点须为不同的文字对象或群组');
        const assistant=from.kind==='assistant'||to.kind==='assistant';
        const dashed = assistant ? !(from.kind==='assistant'&&to.kind==='assistant') : action.line ? action.line === 'dashed' : Boolean(current && isTitleConnection(current));
        const automatic = resolveConnectionEndpoints(from, to);
        const edge: ConnectionRecord = normalizeAssistantConnectionV2({
          ...(current ?? { labelWidth: DEFAULT_CONNECTION_LABEL_WIDTH, labelHeight: DEFAULT_CONNECTION_LABEL_HEIGHT, createdAt: Date.now() }),
          id: current?.id ?? createId('connection'),
          from: { nodeId: from.id, ...(from.kind ? { kind: from.kind } : {}), side: from.kind==='assistant' ? 'right' : dashed && !from.kind ? 'title' : automatic.from.side },
          to: { nodeId: to.id, ...(to.kind ? { kind: to.kind } : {}), side: to.kind==='assistant' ? 'left' : dashed && !to.kind ? 'title' : automatic.to.side },
          titleRoute: dashed,
          revision: (current?.revision ?? 0) + 1,
          ...(control?{control}:{}),
          ...(action.label !== undefined ? { label: action.label } : {}),
          ...(action.type==='create-connection'&&input.initialLabelSizes?.[action.ref]?(()=>{const size=input.initialLabelSizes[action.ref]!;return {labelWidth:normalizeConnectionLabelSize(size.width,size.height).width,labelHeight:normalizeConnectionLabelSize(size.width,size.height).height};})():{}),
          ...(action.color ? { lineColor: action.color.toLowerCase() } : {}),
        });
        if (action.from !== undefined || action.to !== undefined || !dashed) delete edge.titleOrigin;
        const duplicate = [...connections.values()].some(other => other.id !== edge.id && isTitleConnection(other) === dashed &&
          ((other.from.nodeId === from.id && other.to.nodeId === to.id) || (!from.kind&&!to.kind&&other.from.nodeId === to.id && other.to.nodeId === from.id)));
        if (duplicate) throw new Error('计划中存在重复连线');
        connections.set(edge.id, edge); changed.push(edge);
        if (action.type === 'create-connection') created[action.ref] = edge.id;
      }
      assertJunctionChanges(originals, changed);
      const before=logicalConnectionPaths(originals).map(item=>item.record),after=logicalConnectionPaths([...connections.values()]).map(item=>item.record);
      const parts=await context.capabilities.requestAll<import('../../protocols/selection.ts').EntityDeletePlan>('connections.bindingChangesPlan@1',{changes:changed.map(edge=>({before:before.find(item=>item.id===edge.id),after:after.find(item=>item.id===edge.id)}))});
      return {
        created,
        patches: [...changed.map(edge => ({ op: 'set' as const, domain: 'document' as const, namespace: 'connections', key: edge.id, value: edge, schemaOwner: 'connections' })),...parts.flatMap(part=>part.patches)],
        events: [...changed.map(edge => ({ type: Object.values(created).includes(edge.id) ? 'connection.created' : 'connection.changed', payload: { id: edge.id } })),...parts.flatMap(part=>part.events??[])],
      };
    },
  });
  }
}

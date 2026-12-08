import { createId, isRecord, type PluginContext, type PatchOperation, type CommandOutcome } from '../../core/contracts.ts';
import type { AIToolsAccess, AIAutomationUpdate, AIAutomationResult } from '../../protocols/ai-agent.ts';
import type { PersonalTextAssetRecord } from '../../protocols/personal-assets.ts';
import { AI_COLLABORATION_NAMESPACE } from '../../protocols/ai-collaboration.ts';
import { AI_SESSION_NAMESPACE } from './transcript-storage.ts';

export const AI_TOOLS_ACCESS_NAMESPACE = 'aiToolsAccess';
export const AI_TOOLS_ACCESS_COMMANDS = ['ai.agent.toolsAccess.update@1','ai.agent.toolsAccess.update@2','ai.agent.toolsAccess.applyHandoff@1','ai.agent.toolsAccess.ensureScope@1','ai.agent.toolsAccess.restore@1','ai.agent.toolsAccess.persist@1'] as const;
const ASSET_KEY = 'assistant-tools-access@1';
const scopeKey = 'toolsScope@1';
const identity = (context: PluginContext, sessionId: string) => {
  const scope = context.store?.readValue<{ version: 1; id: string }>(AI_COLLABORATION_NAMESPACE, scopeKey);
  return scope?.version === 1 ? `${scope.id}:${sessionId}` : undefined;
};
export function readToolsAccess(context: PluginContext, sessionId: string): AIToolsAccess {
  const key = identity(context, sessionId);
  const record = key && context.store.readValue<AIToolsAccess>(AI_TOOLS_ACCESS_NAMESPACE, key);
  return record || { version: 1, enabled: false, revision: 0 };
}
export function parseToolsAccess(text: string): Record<string, AIToolsAccess> {
  if (text.length > 1024 * 1024) throw new Error('工具授权记录超过上限');
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.records) || Object.keys(value.records).length > 2048) throw new Error('未知本机工具授权格式，原记录已保留');
  const records: Record<string, AIToolsAccess> = Object.create(null);
  for (const [key, record] of Object.entries(value.records)) {
    if (!key || key.length > 450 || !isRecord(record) || record.version !== 1 || typeof record.enabled !== 'boolean' || !Number.isSafeInteger(record.revision) || Number(record.revision) < 1) throw new Error('工具授权记录无效');
    records[key] = { version: 1, enabled: record.enabled, revision: Number(record.revision) };
  }
  return records;
}
export async function registerToolsAccess(context: PluginContext, planAutomation: (input:AIAutomationUpdate)=>{graphRevision:number;transaction:NonNullable<CommandOutcome['transaction']>}): Promise<void> {
  let writable = true;
  const staged = new Map<string, { revision: number; records: Record<string, AIToolsAccess> }>();
  const handoffs=new Map<string,NonNullable<CommandOutcome['transaction']>>();
  context.commands.register({type:'ai.agent.toolsAccess.applyHandoff@1',validate:(v):v is {token:string}=>isRecord(v)&&typeof v.token==='string'&&Object.keys(v).length===1,handle:input=>{
    const transaction=handoffs.get(input.token);handoffs.delete(input.token);
    if(!transaction)throw new Error('自动交接提交已失效');
    return {transaction};
  }});
  const validSession = (v: unknown): v is Record<string,unknown> & { sessionId: string } => isRecord(v) && typeof v.sessionId === 'string' && v.sessionId.length > 0 && v.sessionId.length <= 200;
  context.queries.register({ type: 'ai.agent.toolsAccess@1', validate: validSession, handle: input => readToolsAccess(context, input.sessionId) });
  context.commands.register({type:'ai.agent.toolsAccess.update@2',validate:(v):v is AIAutomationUpdate=>validSession(v)&&typeof v.enabled==='boolean'&&Number.isSafeInteger(v.expectedAccessRevision)&&Number(v.expectedAccessRevision)>=0&&Number.isSafeInteger(v.expectedGraphRevision)&&Number(v.expectedGraphRevision)>=0&&Object.keys(v).every(key=>['sessionId','enabled','expectedAccessRevision','expectedGraphRevision'].includes(key)),handle:async input=>{
    if(!writable)throw new Error('本机工具授权当前不可写，原记录已保留');
    if(!context.store.readValue(AI_SESSION_NAMESPACE,input.sessionId))throw new Error('助手会话已不存在');
    const previous=readToolsAccess(context,input.sessionId);
    if(previous.revision!==input.expectedAccessRevision)throw new Error('自动操作与交接开关已变化，请重新打开设置');
    // Validate the entire graph change before persisting or publishing a grant.
    const plan=planAutomation(input),scope=context.store.readValue<{version:number;id:string}>(AI_COLLABORATION_NAMESPACE,scopeKey);
    if(scope&&(scope.version!==1||typeof scope.id!=='string'))throw new Error('未知工具授权范围版本');
    const scopeId=scope?.id??createId('tools-scope'),key=`${scopeId}:${input.sessionId}`;
    if(!context.store.readValue(AI_TOOLS_ACCESS_NAMESPACE,key)&&context.store.count(AI_TOOLS_ACCESS_NAMESPACE)>=2048)throw new Error('工具授权记录已达上限');
    const access:AIToolsAccess={version:1,enabled:input.enabled,revision:previous.revision+1};
    const text=JSON.stringify({version:1,records:{...context.store.readNamespace(AI_TOOLS_ACCESS_NAMESPACE),[key]:access}});parseToolsAccess(text);
    await context.commands.invoke('system.personalAssets.set',{key:ASSET_KEY,asset:{schemaVersion:1,text,updatedAt:Date.now()}});
    // The kernel keeps document and personal-workspace transactions separate.
    const token=createId('automation-handoff');
    handoffs.set(token,{...plan.transaction,history:false,patches:[...!scope?[{op:'set' as const,domain:'document' as const,namespace:AI_COLLABORATION_NAMESPACE,key:scopeKey,value:{version:1,id:scopeId}}]:[],...plan.transaction.patches]});
    try{await context.commands.invoke('ai.agent.toolsAccess.applyHandoff@1',{token});}
    catch(error){
      const priorText=JSON.stringify({version:1,records:context.store.readNamespace(AI_TOOLS_ACCESS_NAMESPACE)});
      await context.commands.invoke('system.personalAssets.set',{key:ASSET_KEY,asset:{schemaVersion:1,text:priorText,updatedAt:Date.now()}});
      throw error;
    }finally{handoffs.delete(token);}
    return {result:{version:1,access,graphRevision:plan.graphRevision} satisfies AIAutomationResult,transaction:{label:'设置助手自动操作与交接',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_TOOLS_ACCESS_NAMESPACE,key,value:access}],events:[{type:'ai.toolsAccess.changed@1',payload:{sessionId:input.sessionId}}]}};
  }});
  context.commands.register({ type: 'ai.agent.toolsAccess.ensureScope@1', handle: () => {
    const before = context.store.readValue<{ version: number; id: string }>(AI_COLLABORATION_NAMESPACE, scopeKey);
    if (before) { if (before.version !== 1 || typeof before.id !== 'string') throw new Error('未知工具授权范围版本'); return { result: before.id }; }
    const id = createId('tools-scope');
    return { result: id, transaction: { label: '登记当前书籍的本机授权范围', history: false, patches: [{ op: 'set', domain: 'document', namespace: AI_COLLABORATION_NAMESPACE, key: scopeKey, value: { version: 1, id } }] } };
  } });
  context.commands.register({ type: 'ai.agent.toolsAccess.update@1', validate: (v): v is { sessionId: string; enabled: boolean; expectedRevision: number } => validSession(v) && isRecord(v) && typeof v.enabled === 'boolean' && Number.isSafeInteger(v.expectedRevision) && Number(v.expectedRevision) >= 0 && Object.keys(v).every(key => ['sessionId', 'enabled', 'expectedRevision'].includes(key)), handle: async input => {
    if (!writable) throw new Error('本机工具授权当前不可写，原记录已保留');
    if (!context.store.readValue(AI_SESSION_NAMESPACE, input.sessionId)) throw new Error('助手会话已不存在');
    const previous = readToolsAccess(context, input.sessionId);
    if (previous.revision !== input.expectedRevision) throw new Error('工具开关已变化，请重新打开设置');
    await context.commands.invoke('ai.agent.toolsAccess.ensureScope@1');
    const key = identity(context, input.sessionId)!;
    if (!context.store.readValue(AI_TOOLS_ACCESS_NAMESPACE, key) && context.store.count(AI_TOOLS_ACCESS_NAMESPACE) >= 2048) throw new Error('工具授权记录已达上限');
    const next: AIToolsAccess = { version: 1, enabled: input.enabled, revision: previous.revision + 1 };
    // Prepare the durable personal asset before publishing the workspace grant.
    const records = { ...context.store.readNamespace(AI_TOOLS_ACCESS_NAMESPACE), [key]: next };
    const text = JSON.stringify({ version: 1, records }); parseToolsAccess(text);
    await context.commands.invoke('system.personalAssets.set', { key: ASSET_KEY, asset: { schemaVersion: 1, text, updatedAt: Date.now() } });
    return { result: next, transaction: { label: '设置助手自主操作与编排权限', history: false, patches: [{ op: 'set', domain: 'workspace', namespace: AI_TOOLS_ACCESS_NAMESPACE, key, value: next }], events: [{ type: 'ai.toolsAccess.changed@1', payload: { sessionId: input.sessionId } }] } };
  } });
  context.commands.register({ type: 'ai.agent.toolsAccess.persist@1', handle: async () => {
    if (!writable) return { result: { saved: false } };
    const text = JSON.stringify({ version: 1, records: context.store.readNamespace(AI_TOOLS_ACCESS_NAMESPACE) }); parseToolsAccess(text);
    await context.commands.invoke('system.personalAssets.set', { key: ASSET_KEY, asset: { schemaVersion: 1, text, updatedAt: Date.now() } });
    return { result: { saved: true } };
  } });
  context.commands.register({ type: 'ai.agent.toolsAccess.restore@1', validate: (v): v is { id: string } => isRecord(v) && typeof v.id === 'string', handle: input => {
    const prepared = staged.get(input.id); staged.delete(input.id);
    if (!prepared || prepared.revision !== context.store.revision(AI_TOOLS_ACCESS_NAMESPACE)) return {};
    const patches: PatchOperation[] = Object.entries(prepared.records).map(([key, value]) => ({ op: 'set', domain: 'workspace', namespace: AI_TOOLS_ACCESS_NAMESPACE, key, value }));
    return { transaction: { label: '恢复本机助手工具授权', history: false, patches, events: [{ type: 'ai.toolsAccess.changed@1', payload: {} }] } };
  } });
  const revision = context.store.revision(AI_TOOLS_ACCESS_NAMESPACE);
  try {
    const asset = await context.queries.ask<PersonalTextAssetRecord | undefined>('system.personalAssets.get', { key: ASSET_KEY });
    if (asset) { if(asset.schemaVersion!==1)throw new Error('未知本机工具授权资产版本');const id = createId('tools-restore'); staged.set(id, { revision, records: parseToolsAccess(asset.text) }); context.commands.defer('ai.agent.toolsAccess.restore@1', { id }); }
  } catch (error) { writable = false; context.diagnostics.warn('工具授权恢复失败，未开启任何新权限', error); }
}

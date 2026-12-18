import { isRecord,type PluginContext } from '../../core/contracts.ts';
import type { EditorInputReference,EditorInputRestoreRequest } from '../../protocols/editor-input.ts';
import { FILE_DOCUMENT_WRITTEN,type FileDocumentWritten } from '../../protocols/files.ts';
import { EditorInputJournal,parseEditorInput } from './input-journal.ts';

const isReference = (value: unknown): value is EditorInputReference => isRecord(value) &&
  typeof value.key === 'string' && value.key.length <= 240 && typeof value.token === 'string' && value.token.length <= 240;
const isRestore = (value: unknown): value is EditorInputRestoreRequest => isReference(value) &&
  isRecord(value) && (value.mode === 'source' || value.mode === 'copy');

/** Restore via ordinary owner plans and history; buffer cleanup follows durable commit. */
export function registerInputRecovery(context: PluginContext, journal: EditorInputJournal): void {
  let stopped = false;
  const hide = () => {
    journal.recoveryOpen=false;
    context.ui.deactivateSurface('overlay.modal','editor.inputRecovery');
    journal.changed();
  };
  const show = () => {
    journal.recoveryOpen=true;
    context.ui.activateSurface('overlay.modal','editor.inputRecovery','editor.inputs.close@1');
    journal.changed();
  };
  const load = async () => { await journal.load(); if (!stopped && journal.recovered.length) show(); };
  const current = async (input: EditorInputReference) => {
    const record = await journal.port.read(input.key);
    if (!record || record.token !== input.token) throw new Error('输入记录已经变化，请重新加载后核对');
    return parseEditorInput(record);
  };
  const matches = async (nodeId: string, start: number, expected: string, revision: number) => {
    for (let offset=0;offset<expected.length;offset+=64*1024) {
      const text=expected.slice(offset,offset+64*1024);
      const read=await context.capabilities.request('content.read@1',{nodeId,start:start+offset,length:text.length});
      if (read.revision!==revision || read.text!==text) return false;
    }
    return true;
  };
  const retireWrittenInputs = async (saved: FileDocumentWritten) => {
    if (!isRecord(saved) || !isRecord(saved.identity) || saved.identity.version!==1 || !Number.isSafeInteger(saved.identity.epoch) || !Number.isSafeInteger(saved.revision)) return;
    const isCurrent = async () => {
      const current=await context.queries.ask('system.document.revision');
      return current.identity?.epoch===saved.identity.epoch && current.revision===saved.revision;
    };
    if (!await isCurrent()) return;
    for (const record of await journal.port.list()) {
      if (record.format!=='editor.input@1') continue;
      const {input}=parseEditorInput(record);
      const copyId=input.restoredNodeId;
      const nodeId=copyId??input.sourceId;
      const source=(await context.capabilities.request('content.summariesById@1',{nodeIds:[nodeId]}))[0];
      const length=copyId?input.body.length:input.totalLength-input.base.length+input.body.length;
      if (!source || source.length!==length || !await matches(nodeId,copyId?0:input.windowStart,input.body,source.revision) || !await isCurrent()) continue;
      if (await journal.port.remove(record.key,record.token)) {
        await journal.retired(record.key,record.token);
      }
    }
    await journal.load();
  };
  context.signals.subscribe<FileDocumentWritten>(FILE_DOCUMENT_WRITTEN,message=>{
    void retireWrittenInputs(message.payload).catch(error=>{if(!stopped)journal.fail(error);});
  });
  context.commands.register({ type:'editor.inputs.show@1', handle: async () => { await load(); return {}; } });
  context.commands.register({ type:'editor.inputs.close@1', handle: () => { hide(); return {}; } });
  context.commands.register({ type:'editor.inputs.discard@1', validate:isReference, handle:async input => {
    await current(input);
    if (!await journal.port.remove(input.key,input.token)) throw new Error('输入已在其他窗口更新，未放弃新内容');
    await journal.load(); if (!journal.recovered.length) hide();
    return {};
  } });
  context.commands.register({ type:'editor.inputs.commit@1', validate:isRestore, handle:async input => {
    const {record,input:draft}=await current(input);
    if (input.mode==='source') {
      const source=(await context.capabilities.request('content.summariesById@1',{nodeIds:[draft.sourceId]}))[0];
      if (!source) throw new Error('原节点不存在，请恢复为新文本');
      if (source.length===draft.totalLength-draft.base.length+draft.body.length && await matches(draft.sourceId,draft.windowStart,draft.body,source.revision)) return {result:{nodeId:draft.sourceId,bufferToken:record.token}};
      if (source.revision!==draft.sourceRevision || !await matches(draft.sourceId,draft.windowStart,draft.base,source.revision)) throw new Error('原文已经变化，输入仍保留；请恢复为新文本后核对');
      const plan=await context.capabilities.request('content.deltaPlan@1',{nodeId:draft.sourceId,start:draft.windowStart,deleteCount:draft.base.length,insert:draft.body,expectedRevision:source.revision});
      return {result:{nodeId:draft.sourceId,bufferToken:record.token},transaction:{label:'恢复未提交输入',patches:plan.patches,events:plan.events}};
    }
    if (draft.restoredNodeId) {
      const nodeId=draft.restoredNodeId;
      const source=(await context.capabilities.request('content.summariesById@1',{nodeIds:[nodeId]}))[0];
      if (source?.length===draft.body.length) {
        if (await matches(nodeId,0,draft.body,source.revision)) return {result:{nodeId,bufferToken:record.token}};
      }
    }
    const plan=await context.capabilities.request('content.createPlan@1',{title:'恢复的输入 · '+draft.title,body:draft.body});
    const receipt=await journal.port.replace({key:record.key,format:record.format,value:{...draft,restoredNodeId:plan.nodeId}},record.token);
    if (!receipt.durable) throw new Error('本机输入存储不可用，未清除原输入');
    return {result:{nodeId:plan.nodeId,bufferToken:receipt.token},transaction:{label:'将未提交输入恢复为新文本',patches:plan.patches,events:plan.events}};
  } });
  context.commands.register({ type:'editor.inputs.restore@1', validate:isRestore, handle:async input => {
    const lease=await context.capabilities.request('execution.lease@1',{action:'acquire',key:'editor-input:'+input.key});
    if (typeof lease==='boolean') throw new Error('未取得输入恢复锁');
    try {
      await current(input);
      const result=await context.commands.invoke('editor.inputs.commit@1',input);
      const barrier=await context.capabilities.request('persistence.barrier@1');
      if (barrier.mode!=='journal') throw new Error('恢复结果尚未确认落盘，原输入继续保留');
      if (barrier.restoresSession) {
        await journal.port.remove(input.key,result.bufferToken);
      } else journal.retainRestored(input.key);
      await journal.load(); if (!journal.recovered.length) hide();
      context.commands.defer('editor.open',{id:result.nodeId});
      return {result:{nodeId:result.nodeId,durable:true}};
    } finally { await lease.release(); }
  } });
  context.resources.track('other',()=>{stopped=true;journal.close();});
  void load().catch(error => { if (!stopped) journal.fail(error); });
}

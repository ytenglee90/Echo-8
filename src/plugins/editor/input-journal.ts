import { createId,isRecord } from '../../core/contracts.ts';
import type { LocalBufferPortV1,LocalBufferReceipt,LocalBufferRecord } from '../../protocols/local-buffers.ts';

export const EDITOR_INPUT_FORMAT = 'editor.input@1';
export type EditorInputSource = { title: string; revision: number; totalLength: number };
export type EditorInputValue = {
  version: 1;
  sourceId: string;
  title: string;
  sourceRevision: number;
  totalLength: number;
  windowStart: number;
  base: string;
  body: string;
  restoredNodeId?: string;
};
export interface RecoverableEditorInput { record: LocalBufferRecord; input: EditorInputValue }
interface PendingInput { key: string; sequence: number; write: Promise<LocalBufferReceipt> }

export function parseEditorInput(record: LocalBufferRecord): RecoverableEditorInput {
  const value = record.value;
  if (record.format !== EDITOR_INPUT_FORMAT || !isRecord(value) || value.version !== 1 ||
    typeof value.sourceId !== 'string' || !value.sourceId || value.sourceId.length > 200 ||
    typeof value.title !== 'string' || typeof value.base !== 'string' || typeof value.body !== 'string' ||
    value.restoredNodeId !== undefined && (typeof value.restoredNodeId !== 'string' || !value.restoredNodeId || value.restoredNodeId.length > 200) ||
    value.base.length + value.body.length > 1024 * 1024 ||
    typeof value.sourceRevision !== 'number' || !Number.isSafeInteger(value.sourceRevision) || value.sourceRevision < 0 ||
    typeof value.totalLength !== 'number' || !Number.isSafeInteger(value.totalLength) || value.totalLength < value.base.length ||
    typeof value.windowStart !== 'number' || !Number.isSafeInteger(value.windowStart) || value.windowStart < 0 || value.windowStart + value.base.length > value.totalLength) {
    throw new Error('未提交输入记录不是当前支持的格式');
  }
  return { record, input: { version: 1, sourceId: value.sourceId, title: value.title,
    sourceRevision: value.sourceRevision, totalLength: value.totalLength, windowStart: value.windowStart,
    base: value.base, body: value.body, ...(typeof value.restoredNodeId==='string'?{restoredNodeId:value.restoredNodeId}:{}) } };
}

/** The journal never writes document state; restoration goes through editor commands. */
export class EditorInputJournal {
  private readonly pending = new Map<string, PendingInput>();
  private readonly keys = new Map<string, string>();
  private readonly restoredKeys = new Set<string>();
  private sequence = 0;
  private closed = false;
  private readonly listeners = new Set<() => void>();
  private version = 0;
  recovered: RecoverableEditorInput[] = [];
  recoveryOpen = false;
  status: 'idle' | 'saving' | 'durable' | 'error' = 'idle';
  error?: string;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getVersion = () => this.version;
  readonly port: LocalBufferPortV1;
  private readonly barrier: () => Promise<boolean>;
  constructor(port: LocalBufferPortV1, barrier: () => Promise<boolean>) { this.port=port; this.barrier=barrier; }

  async load(): Promise<void> {
    const records = await this.port.list();
    if (this.closed) return;
    const live = new Set(this.keys.values());
    this.recovered = records.filter(record => record.format === EDITOR_INPUT_FORMAT && !live.has(record.key) && !this.restoredKeys.has(record.key)).map(parseEditorInput);
    this.changed();
  }

  record(id: string, source: EditorInputSource, draft: { base: string; body: string; windowStart: number }): void {
    if (this.closed) return;
    const key = this.keys.get(id) ?? createId('editor-input');
    this.keys.set(id,key);
    const sequence = ++this.sequence;
    const value: EditorInputValue = { version: 1, sourceId: id, title: source.title, sourceRevision: source.revision,
      totalLength: source.totalLength, ...draft };
    this.status = 'saving'; this.error = undefined;
    let write: Promise<LocalBufferReceipt>;
    try { write = this.port.write({ key, format: EDITOR_INPUT_FORMAT, value }); }
    catch (error) { write = Promise.reject(error); }
    const pending = { key, sequence, write };
    this.pending.set(id,pending);
    void write.then(receipt => {
      if (this.pending.get(id) !== pending || this.closed) return;
      if (!receipt.durable) throw new Error('当前本机存储不可用，请复制未保存输入；尚未确认崩溃恢复');
      this.status='durable'; this.changed();
    }).catch(error => { if (this.pending.get(id) === pending && !this.closed) this.fail(error); });
    this.changed();
  }

  acknowledge(id: string): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    void (async () => {
      const receipt = await pending.write;
      if (!receipt.durable || !await this.barrier()) return;
      if (!await this.port.remove(pending.key,receipt.token)) return;
      if (this.pending.get(id) === pending) { this.pending.delete(id); this.status='idle'; this.changed(); }
    })().catch(error => { if (!this.closed) this.fail(error); });
  }

  discard(id: string): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    void (async () => {
      const receipt=await pending.write;
      if (!await this.port.remove(pending.key,receipt.token)) throw new Error('输入已经更新，较新的内容仍保存在本机');
      if (this.pending.get(id) === pending) { this.pending.delete(id); this.status='idle'; this.changed(); }
    })().catch(error => { if (!this.closed) this.fail(error); });
  }

  resetDocument() { this.keys.clear(); this.restoredKeys.clear(); this.pending.clear(); this.status='idle'; this.error=undefined; this.changed(); }
  retainRestored(key: string) { this.restoredKeys.add(key); this.recovered=this.recovered.filter(item=>item.record.key!==key); this.status='durable'; this.changed(); }
  async retired(key: string, token: string) {
    this.restoredKeys.delete(key);
    for (const [id,pending] of this.pending) {
      if (pending.key===key && (await pending.write).token===token && this.pending.get(id)===pending) this.pending.delete(id);
    }
    if (!this.pending.size && !this.restoredKeys.size) this.status='idle';
    this.changed();
  }
  close() { this.closed=true; this.listeners.clear(); }
  changed() { this.version++; for (const listener of this.listeners) listener(); }
  fail(error: unknown) { this.status='error'; this.error=error instanceof Error ? error.message : String(error); this.changed(); }
}

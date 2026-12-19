import { EditorInputJournal,type EditorInputSource } from './input-journal.ts';

interface Draft { base: string; body: string; windowStart: number }

/** Bounded editor-window buffers, shared by the dock and immersive view of one client. */
export class UncommittedEditorDrafts {
  private readonly entries = new Map<string, Draft>();
  readonly failures = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private version = 0;
  private readonly sources = new Map<string, EditorInputSource>();
  readonly journal?: EditorInputJournal;
  constructor(journal?: EditorInputJournal) { this.journal=journal; }
  epoch = 0;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getVersion = () => this.version;
  bindSource(id: string, source: EditorInputSource) { this.sources.set(id,source); }

  preview(id: string, previous: string, body: string, windowStart: number) {
    const draft = this.entries.get(id);
    if (draft && draft.windowStart !== windowStart) throw new Error('请先恢复当前窗口中尚未保存的输入');
    this.entries.set(id, { base: draft?.base ?? previous, body, windowStart });
    const source = this.sources.get(id);
    if (source) this.journal?.record(id,source,this.entries.get(id)!);
  }

  committed(id: string, body: string, authority?: { revision: number; totalLength: number }) {
    const source = this.sources.get(id);
    if (source && authority) this.sources.set(id,{ ...source, ...authority });
    const draft = this.entries.get(id);
    if (!draft) return;
    if (draft.body === body) { this.entries.delete(id); this.journal?.acknowledge(id); }
    else {
      this.entries.set(id, { ...draft, base: body });
      const source = this.sources.get(id);
      if (source) this.journal?.record(id,source,this.entries.get(id)!);
    }
  }

  fail(id: string, previous: string, body: string, windowStart: number) {
    if (!this.entries.has(id)) this.preview(id, previous, body, windowStart);
    this.failures.add(id);
    this.changed();
  }

  get(id: string): Readonly<Draft> | undefined {
    const draft = this.entries.get(id);
    return draft && { ...draft };
  }

  resume(id: string) { this.failures.delete(id); this.changed(); }
  discard(id: string) { this.entries.delete(id); this.failures.delete(id); this.journal?.discard(id); this.changed(); }
  replaceDocument() { this.epoch++; this.entries.clear(); this.sources.clear(); this.failures.clear(); this.journal?.resetDocument(); this.changed(); }
  private changed() { this.version++; for (const listener of this.listeners) listener(); }
}


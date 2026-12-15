export type DetachedWindowIntentV2 = { version: 2; action: 'float' | 'dock' };
export type DetachedWindowMode = 'docked' | 'floating';

/** UI-owned browser resources. The same portal container moves without remounting its editor. */
export class DetachedWindow {
  private readonly home: HTMLElement;
  readonly container: HTMLElement;
  private readonly bindWindow: (window: Window, onEscape: () => void) => () => void;
  private floating?: Window;
  private disposed = false;
  private disposers = new Map<Window, () => void>();
  private readonly closeWithParent = () => this.dock();
  private listeners = new Set<() => void>();
  private snapshot = { mode: 'docked' as DetachedWindowMode, error: '' };

  constructor(
    home: HTMLElement,
    container: HTMLElement,
    bindWindow: (window: Window, onEscape: () => void) => () => void,
  ) {
    this.home = home;
    this.container = container;
    this.bindWindow = bindWindow;
    container.className = 'ui-detached-surface is-docked';
    home.appendChild(container);
    home.ownerDocument.defaultView?.addEventListener('pagehide', this.closeWithParent);
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.snapshot;

  async execute(intent: DetachedWindowIntentV2): Promise<void> {
    if (this.disposed || intent.version !== 2) return;
    if (intent.action === 'dock') { this.dock(); return; }
    if (intent.action === 'float') {
      if (this.floating && !this.floating.closed) { this.floating.focus(); return; }
      const parent = this.home.ownerDocument.defaultView!;
      const popup = parent.open('about:blank', '_blank', 'popup,width=620,height=760');
      if (!popup) { this.update({ error: '浮窗被浏览器拦截，请允许弹出窗口后重试。' }); return; }
      this.floating = popup;
      this.prepare(popup, () => this.dock());
      this.move(popup.document.body);
      this.update({ mode: 'floating', error: '' });
      popup.focus();
      return;
    }
  }

  focus() { this.floating?.focus(); }

  private dock() {
    if (this.snapshot.mode === 'docked' && !this.floating) return;
    this.move(this.home);
    const popup = this.floating;
    this.floating = undefined;
    if (popup) this.release(popup);
    this.update({ mode: 'docked', error: '' });
  }

  private prepare(window: Window, onClose: () => void) {
    const doc = window.document;
    const base = doc.createElement('base');
    base.href = this.home.ownerDocument.baseURI;
    doc.head.appendChild(base);
    for (const style of this.home.ownerDocument.querySelectorAll('style, link[rel="stylesheet"]')) {
      doc.head.appendChild(style.cloneNode(true));
    }
    doc.documentElement.lang = this.home.ownerDocument.documentElement.lang;
    doc.title = 'Echo-8 文本浮窗';
    const unbind = this.bindWindow(window, onClose);
    // Return the live surface before the browser discards its document.
    window.addEventListener('beforeunload', onClose);
    window.addEventListener('pagehide', onClose);
    this.disposers.set(window, () => {
      window.removeEventListener('beforeunload', onClose);
      window.removeEventListener('pagehide', onClose);
      unbind();
    });
  }

  private move(parent: HTMLElement) {
    const focused = this.container.ownerDocument.activeElement as HTMLElement | null;
    const selection = this.container.ownerDocument.getSelection();
    const range = selection?.rangeCount && selection.anchorNode && selection.focusNode &&
      this.container.contains(selection.anchorNode) && this.container.contains(selection.focusNode)
      ? { anchor: selection.anchorNode, anchorOffset: selection.anchorOffset,
        focus: selection.focusNode, focusOffset: selection.focusOffset } : undefined;
    const scroll = [...this.container.querySelectorAll<HTMLElement>('*')].filter(element => element.scrollTop || element.scrollLeft)
      .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }));
    parent.appendChild(this.container);
    if (focused && this.container.contains(focused)) focused.focus({ preventScroll: true });
    if (range && this.container.contains(range.anchor) && this.container.contains(range.focus)) {
      const nextSelection = parent.ownerDocument.getSelection();
      nextSelection?.setBaseAndExtent(range.anchor, range.anchorOffset, range.focus, range.focusOffset);
    }
    for (const { element, top, left } of scroll) { element.scrollTop = top; element.scrollLeft = left; }
  }

  private release(window: Window) {
    this.disposers.get(window)?.();
    this.disposers.delete(window);
    if (!window.closed) window.close();
  }

  private update(change: Partial<typeof this.snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    this.container.className = `ui-detached-surface ${this.snapshot.mode === 'docked' ? 'is-docked' : 'is-external'}`;
    for (const listener of this.listeners) listener();
  }

  dispose() {
    this.disposed = true;
    this.home.ownerDocument.defaultView?.removeEventListener('pagehide', this.closeWithParent);
    this.dock();
    this.listeners.clear();
  }
}

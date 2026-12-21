import { Component,type ReactNode } from 'react';

interface Bookmark { key: string; start?: number; end?: number; length?: number }
function capture(): Bookmark | null {
  const element = document.activeElement as HTMLElement | null;
  const key = element?.dataset.uiFocusKey;
  if (!element || !key) return null;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return { key, start: element.selectionStart ?? undefined, end: element.selectionEnd ?? undefined };
  }
  const selection = element.ownerDocument.getSelection();
  if (!element.isContentEditable || !selection?.rangeCount) return { key };
  const selected = selection.getRangeAt(0);
  if (!element.contains(selected.startContainer) || !element.contains(selected.endContainer)) return { key };
  const prefix = selected.cloneRange();
  prefix.selectNodeContents(element); prefix.setEnd(selected.startContainer, selected.startOffset);
  const start = prefix.toString().length;
  return { key, start, end: start + selected.toString().length, length: element.textContent?.length ?? 0 };
}

function restore(bookmark: Bookmark): boolean {
  const element = [...document.querySelectorAll<HTMLElement>('[data-ui-focus-key]')].find(item => item.dataset.uiFocusKey === bookmark.key);
  if (!element || (bookmark.length ?? 0) > (element.textContent?.length ?? 0)) return false;
  element.focus({ preventScroll: true });
  if (bookmark.start === undefined || bookmark.end === undefined) return true;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    try { element.setSelectionRange(bookmark.start, bookmark.end); } catch { /* Numeric controls cannot expose a text selection. */ }
    return true;
  }
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const point = (offset: number): [Node, number] => {
    walker.currentNode = element;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (offset <= (node.textContent?.length ?? 0)) return [node, offset];
      offset -= node.textContent?.length ?? 0;
    }
    return [element, element.childNodes.length];
  };
  const range = document.createRange();
  range.setStart(...point(bookmark.start)); range.setEnd(...point(bookmark.end));
  const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
  return true;
}

/** Capture before DOM replacement; restore only public UI keys after the new view loads. */
export class ShellSwapBoundary extends Component<{ identity: unknown; children: ReactNode }> {
  private frame?: number;
  getSnapshotBeforeUpdate(previous: Readonly<{ identity: unknown; children: ReactNode }>): Bookmark | null {
    return previous.identity === this.props.identity ? null : capture();
  }
  componentDidUpdate(_previous: unknown, _state: unknown, bookmark: Bookmark | null) {
    if (!bookmark) return;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    const deadline = performance.now() + 1000;
    const attempt = () => {
      if (!restore(bookmark) && performance.now() < deadline) this.frame = requestAnimationFrame(attempt);
    };
    this.frame = requestAnimationFrame(attempt);
  }
  componentWillUnmount() { if (this.frame !== undefined) cancelAnimationFrame(this.frame); }
  render() { return this.props.children; }
}

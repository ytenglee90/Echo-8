interface TextBlock { node: ChildNode; text: string; start: number }
interface TextIndex {
  blocks: TextBlock[];
  positions: Map<Node, number>;
  dirty: Set<Node>;
  structural: boolean;
  observer: MutationObserver;
  text?: string;
}
const indexes = new WeakMap<HTMLDivElement, TextIndex>();

/** A disposable index of the mounted DOM projection, never document state. */
export function releaseTextDOMIndex(root: HTMLDivElement): void {
  indexes.get(root)?.observer.disconnect();
  indexes.delete(root);
}

function mutations(root: HTMLDivElement, index: TextIndex, records: MutationRecord[]) {
  for (const record of records) {
    let block: Node | null = record.target;
    while (block && block !== root && block.parentNode !== root) block = block.parentNode;
    if (!block || block === root || !index.positions.has(block)) index.structural = true;
    else index.dirty.add(block);
  }
}

export function textDOMIndex(root: HTMLDivElement): TextIndex | undefined {
  let index = indexes.get(root);
  if (!index) {
    const Observer = root.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return undefined;
    index = { blocks: [], positions: new Map(), dirty: new Set(), structural: true,
      observer: new Observer(records => mutations(root, index!, records)) };
    index.observer.observe(root, { childList: true, characterData: true, subtree: true });
    indexes.set(root, index);
  }
  mutations(root, index, index.observer.takeRecords());
  if (index.structural) {
    const nodes = [...root.childNodes];
    if (nodes.some(node => node.nodeType !== 1)) {
      releaseTextDOMIndex(root);
      return undefined;
    }
    let start = 0;
    index.blocks = nodes.map(node => {
      const text = node.textContent ?? '';
      const block = { node, text, start };
      start += text.length + 1;
      return block;
    });
    index.positions = new Map(nodes.map((node, at) => [node, at]));
    index.structural = false;
    index.dirty.clear();
    index.text = undefined;
  } else if (index.dirty.size) {
    let first = index.blocks.length;
    for (const node of index.dirty) {
      const at = index.positions.get(node)!;
      const block = index.blocks[at];
      const text = node.textContent ?? '';
      if (block.text !== text) { block.text = text; first = Math.min(first, at); }
    }
    if (first < index.blocks.length) {
      for (let at = first + 1; at < index.blocks.length; at++) {
        const previous = index.blocks[at - 1];
        index.blocks[at].start = previous.start + previous.text.length + 1;
      }
      index.text = undefined;
    }
    index.dirty.clear();
  }
  return index;
}

export function indexedPlainText(root: HTMLDivElement): string | undefined {
  const index = textDOMIndex(root);
  if (!index) return undefined;
  return index.text ??= index.blocks.map(block => block.text).join('\n');
}

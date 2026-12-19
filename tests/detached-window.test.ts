import assert from 'node:assert/strict';
import test from 'node:test';
import { DetachedWindow } from '../src/ui/detached-window.ts';

class ElementStub {
  ownerDocument: DocumentStub;
  className = '';
  textContent = '';
  href = '';
  onclick?: () => void;
  parent?: ElementStub;
  children: ElementStub[] = [];
  insertions = 0;
  constructor(ownerDocument: DocumentStub) { this.ownerDocument = ownerDocument; }
  appendChild(element: ElementStub) {
    this.insertions++;
    element.remove();
    element.ownerDocument = this.ownerDocument;
    element.parent = this;
    this.children.push(element);
    return element;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = undefined; }
  contains(element: unknown): boolean { return element === this || this.children.some(child => child.contains(element)); }
  querySelectorAll() { return []; }
}
class DocumentStub {
  defaultView: WindowStub;
  activeElement = null;
  baseURI = 'file:///Echo-8.html';
  title = '';
  documentElement = { lang: 'zh-CN' };
  body = new ElementStub(this);
  head = new ElementStub(this);
  constructor(window: WindowStub) { this.defaultView = window; }
  createElement() { return new ElementStub(this); }
  querySelectorAll() { return []; }
  getSelection() { return null; }
}
class WindowStub extends EventTarget {
  closed = false;
  innerWidth = 620;
  innerHeight = 760;
  document = new DocumentStub(this);
  popup?: WindowStub;
  openedName = '';
  open(_url: string, name: string) { this.openedName = name; return this.popup ?? null; }
  focus() {}
  close() { if (!this.closed) { this.closed = true; this.dispatchEvent(new Event('pagehide')); } }
}
function fixture() {
  const main = new WindowStub();
  const popup = main.popup = new WindowStub();
  const home = new ElementStub(main.document);
  const container = new ElementStub(main.document);
  const bound = new Set<Window>();
  const controller = new DetachedWindow(home as unknown as HTMLElement, container as unknown as HTMLElement,
    window => { bound.add(window); return () => { bound.delete(window); }; });
  const send = (action: 'float' | 'dock') => controller.execute({ version: 2, action });
  return { main, popup, home, container, bound, controller, send };
}

test('floating and docking preserve the portal and release every listener', async () => {
  const f = fixture();
  const insertions = f.home.insertions;
  await f.send('dock');
  assert.equal(f.home.insertions, insertions);
  await f.send('float');
  assert.equal(f.controller.getSnapshot().mode, 'floating');
  assert.equal(f.container.parent, f.popup.document.body);
  await f.send('float');
  assert.equal(f.bound.size, 1);
  await f.send('dock');
  assert.equal(f.container.parent, f.home);
  assert.equal(f.popup.closed, true);
  assert.equal(f.bound.size, 0);
  f.controller.dispose();
});

test('native close and parent navigation return the live editor', async () => {
  for (const close of ['pagehide', 'beforeunload', 'parent'] as const) {
    const f = fixture();
    await f.send('float');
    (close === 'parent' ? f.main : f.popup).dispatchEvent(new Event(close === 'parent' ? 'pagehide' : close));
    assert.equal(f.container.parent, f.home);
    assert.equal(f.popup.closed, true);
    assert.equal(f.controller.getSnapshot().mode, 'docked');
    assert.equal(f.bound.size, 0);
    f.controller.dispose();
  }
});

test('owner disposal closes the external window and rejects later requests', async () => {
  const f = fixture();
  await f.send('float');
  f.controller.dispose();
  await f.send('float');
  assert.equal(f.popup.closed, true);
  assert.equal(f.controller.getSnapshot().mode, 'docked');
  assert.equal(f.bound.size, 0);
});

test('retired v1 pin intents and unknown v2 actions leave the current window unchanged', async () => {
  const f = fixture();
  await f.send('float');
  for (const intent of [{ version: 1, action: 'pin' }, { version: 1, action: 'dock' }, { version: 2, action: 'pin' }]) {
    await Reflect.apply(f.controller.execute, f.controller, [intent]);
    assert.equal(f.controller.getSnapshot().mode, 'floating');
    assert.equal(f.popup.closed, false);
  }
  f.controller.dispose();
});

test('browser popups use a fresh target and return the same editor on close', async () => {
  const f = fixture();
  await f.send('float');
  assert.equal(f.main.openedName, '_blank');
  assert.equal(f.controller.getSnapshot().error, '');
  f.popup.close();
  assert.equal(f.controller.getSnapshot().mode, 'docked');
  assert.equal(f.container.parent, f.home);
  assert.equal(f.bound.size, 0);
  f.controller.dispose();
});

import { readPlainText,readSelectionRange,restoreSelectionRange } from '../../src/plugins/editor/dom-text-selection.ts';
import { releaseTextDOMIndex } from '../../src/plugins/editor/dom-text-index.ts';
import { releaseLiveMarkdown,syncLiveMarkdownSelection,writeLiveMarkdown } from '../../src/plugins/editor/markdown-live.ts';
import type { TextAssistDecoration } from '../../src/protocols/text-assist.ts';

const check = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
export function markdownProjectionContract(client: ViewClient) {
  const root = document.createElement('div');
  root.contentEditable = 'plaintext-only';
  document.body.appendChild(root);
  let comparisons = 0;
  const compare = (text: string, windowStart = 0, decorations: TextAssistDecoration[] = [], selection = { start: 0, end: 0 }) => {
    const fresh = document.createElement('div');
    writeLiveMarkdown(root, text, windowStart, decorations, selection);
    writeLiveMarkdown(fresh, text, windowStart, decorations, selection);
    check(root.innerHTML === fresh.innerHTML, 'incremental projection differs from a fresh full projection: ' + text.slice(0, 50));
    check(readPlainText(root) === text, 'raw UTF-16 text must survive projection');
    releaseLiveMarkdown(fresh);
    comparisons++;
  };
  try {
    for (const text of ['', '\n', '\n\n', '# 标题\n正文👩‍🚀e\u0301\n末段', '# 新标题\n正文👩‍🚀e\u0301\n末段',
      '# 新标题\n**正文**👩‍🚀e\u0301\n末段', '# 新标题\n增加一行\n**正文**👩‍🚀e\u0301\n末段',
      '# 新标题\n增加一行\n**正文**👩‍🚀e\u0301\n末段\n', '```\n**加粗**\n# 标题\n```\n最后',
      '\n**加粗**\n# 标题\n```\n最后', '~~~\n**加粗**\n# 标题\n~~~\n最后',
      '- [x] 项目\n> 引用\n1. 开始\n[安全](https://example.invalid)',
      '<script>window.__projectionExecuted=true</script>\n<img src=x onerror=alert(1)>']) compare(text);
    const text = '前文 **标记**\n中文👩‍🚀参考\n结尾';
    const decoration:TextAssistDecoration={id:'correction',kind:'correction',start:111,end:113,original:'中文',suggestions:['正文'],message:'首次提示'};
    compare(text,100,[decoration]);
    compare(text,100,[{...decoration,message:'更新提示'}]);
    compare(text,101,[{...decoration,message:'更新提示'}]);
    compare(text,101,[]);
    root.children[0].textContent='原生内容';
    compare('原生内容\n中文👩‍🚀参考\n结尾');
    root.children[1].appendChild(document.createTextNode('追加'));
    compare('原生内容\n中文👩‍🚀参考追加\n结尾');
    root.insertBefore(document.createTextNode('外部根文本'),root.firstChild);
    compare('外部根文本原生内容\n中文👩‍🚀参考追加\n结尾');
    compare(''); root.firstElementChild!.replaceChildren(); compare('');
    let random='# 标题\n'+('段落 **中文** 👩‍🚀 e\u0301\n'.repeat(20))+'```\n代码 *原文*\n```\n末尾';
    let seed=279;
    const inserts=['\n','**','`','~~','👩‍🚀','\u0301','\n~~~\n',''];
    for(let index=0;index<80;index++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const at=seed%(random.length+1);
      random=random.slice(0,at)+inserts[index%inserts.length]+random.slice(Math.min(random.length,at+index%4));
      compare(random);
    }
    const detachedDocument=document.implementation.createHTMLDocument('projection owner');
    detachedDocument.body.appendChild(root);
    compare('跨文档\n**仍然可编辑**\n👩‍🚀');
    document.body.appendChild(root);
    compare('返回主文档\n**仍然可编辑**\n👩‍🚀');
    compare('甲\n\n乙');
    for(const [start,end,expected]of [[0,0,[0]],[1,1,[0]],[2,2,[1]],[3,3,[2]],[0,1,[0]],[1,3,[0,1]],[2,3,[1]],[0,4,[0,1,2]]] as const){
      syncLiveMarkdownSelection(root,{start,end});
      const active=[...root.children].flatMap((node,index)=>node.classList.contains('markdown-line-active')?[index]:[]);
      check(JSON.stringify(active)===JSON.stringify(expected),'caret and range boundaries must activate the correct raw source lines');
    }

    const line='段落 **中文** 👩‍🚀 words 0123456789\n';
    const large=line.repeat(8000);
    compare(large);
    const before=[...root.children];
    const observer=new MutationObserver(()=>{}); observer.observe(root,{subtree:true,childList:true});
    const started=performance.now();
    writeLiveMarkdown(root,large+'输入',0,[],{start:large.length+2,end:large.length+2});
    const updateMs=performance.now()-started;
    const mutations=observer.takeRecords(); observer.disconnect();
    const retained=before.filter((node,index)=>node===root.children[index]).length;
    check(retained===before.length-1,'one trailing insertion must retain every unchanged paragraph');
    check(mutations.length<=4,'one trailing insertion must not rewrite the whole mounted window');
    const caret={start:large.length+2,end:large.length+2};
    check(syncLiveMarkdownSelection(root,caret)===false,'unchanged caret must not toggle every line');
    root.focus(); restoreSelectionRange(root,caret.start,caret.end,'after');
    const selection=readSelectionRange(root);
    check(selection?.start===caret.start&&selection.end===caret.end&&selection.text==='','collapsed caret must preserve source coordinates');
    compare(large+'输入',0,[],caret);
    compare('甲👩‍🚀e\u0301\n乙');
    restoreSelectionRange(root,1,8);
    check(readSelectionRange(root)?.text==='👩‍🚀e\u0301','noncollapsed Unicode selection must retain the exact source');
    restoreSelectionRange(root,0,0);
    const last=root.lastElementChild!;
    const textContent=Object.getOwnPropertyDescriptor(Node.prototype,'textContent')!.get!;
    let unrelatedReads=0;
    Object.defineProperty(last,'textContent',{configurable:true,get(){unrelatedReads++;return textContent.call(last);}});
    check(readSelectionRange(root)?.text==='','collapsed selection must stay empty');
    delete (last as unknown as {textContent?:string}).textContent;
    check(unrelatedReads===0,'collapsed selection must not read unrelated paragraph text');
    // Cached offsets must follow native text edits before MutationObserver callbacks,
    // block insertion/removal, nested spans, empty lines, and surrogate boundaries.
    compare('甲👩‍🚀\n\n**乙**\n末段');
    const verifyOffsets = () => {
      const text = [...root.children].map(block => block.textContent ?? '').join('\n');
      check(readPlainText(root) === text, 'indexed text must follow native DOM changes');
      for (let offset = 0; offset <= text.length; offset++) {
        restoreSelectionRange(root, offset, offset, 'after');
        check(readSelectionRange(root)?.start === offset, 'indexed caret differs at ' + offset);
      }
    };
    verifyOffsets();
    root.firstElementChild!.firstChild!.textContent = '原生😀新增';
    verifyOffsets();
    const inserted = document.createElement('div'); inserted.textContent = '插入段落';
    root.insertBefore(inserted, root.children[1]); verifyOffsets();
    root.children[2].remove(); verifyOffsets();
    releaseTextDOMIndex(root); verifyOffsets();
    compare('**已格式化** 普通尾部');
    const nativeLine = root.firstElementChild!;
    const plain = nativeLine.lastChild!.firstChild!;
    plain.textContent += '输入';
    writeLiveMarkdown(root, '**已格式化** 普通尾部输入', 0, []);
    check(root.firstElementChild === nativeLine, 'native plain-span typing must preserve its line and caret DOM');
    check(root.innerHTML.includes('markdown-bold'), 'retained native lines must keep their existing inline formatting');
    const decoratedSource='前文\n尾部';
    const prefixCorrection:TextAssistDecoration={id:'prefix-correction',kind:'correction',start:0,end:2,original:'前文',suggestions:['正文'],message:'前文提示'};
    const tailCorrection:TextAssistDecoration={id:'tail-correction',kind:'correction',start:3,end:5,original:'尾部',suggestions:['末段'],message:'末段提示'};
    compare(decoratedSource,0,[prefixCorrection,tailCorrection]);
    const prefixLine=root.firstElementChild,decoratedLine=root.lastElementChild!;
    const nativeCorrection=decoratedLine.querySelector('.text-assist-correction')!.firstChild!;
    nativeCorrection.textContent+='新';
    root.focus();
    const nativeCaret=document.createRange();nativeCaret.setStart(nativeCorrection,3);nativeCaret.collapse(true);
    document.getSelection()!.removeAllRanges();document.getSelection()!.addRange(nativeCaret);
    writeLiveMarkdown(root,decoratedSource+'新',0,[prefixCorrection,tailCorrection],{start:6,end:6});
    check(root.firstElementChild===prefixLine&&root.lastElementChild===decoratedLine,
      'typing into a final correction must retain the earlier paragraph and final block index');
    check(decoratedLine.querySelector('.text-assist-correction')?.textContent==='尾部',
      'new native input must remain outside the original half-open correction');
    check(document.getSelection()?.focusNode===nativeCorrection&&readSelectionRange(root)?.start===6,
      'repairing inherited correction markup must retain the native caret and exact source offset');
    compare(decoratedSource+'新',0,[prefixCorrection,tailCorrection]);
    compare(decoratedSource+'新',0,[{...prefixCorrection,message:'更新前文提示'},tailCorrection]);
    check(root.firstElementChild?.querySelector('.text-assist-correction')?.getAttribute('title')==='更新前文提示',
      'a prefix decoration change must update earlier paragraphs rather than taking the final-line path');
    navigationBeforeProjection(client);
    return {comparisons,retained,mutations:mutations.length,updateMs};
  } finally {releaseTextDOMIndex(root); releaseLiveMarkdown(root); root.remove();}
}
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ViewClient } from '../../src/core/contracts.ts';
import { DEFAULT_TEXT_DOCUMENT_FORMAT } from '../../src/protocols/formatting.ts';
import { PlainTextWritingArea } from '../../src/plugins/editor/EditorWritingArea.tsx';

// A native End action can precede selectionchange/keyup while a pending
// formatting render commits. That render must keep the live collapsed caret,
// rather than restoring the toolbar's older selected range and replacing text.
function navigationBeforeProjection(client: ViewClient) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const reactRoot = createRoot(container);
  const body = '**保留原正文**';
  const render = (fontSize: number) => flushSync(() => reactRoot.render(createElement(PlainTextWritingArea, {
    client, nodeId: 'projection-navigation', revision: 0, body,
    format: { ...DEFAULT_TEXT_DOCUMENT_FORMAT, fontSize }, marks: [], windowStart: 0,
    label: '投影导航回归', onPreview: () => {}, onEdit: async () => {}, onSelection: () => {},
    textAssist: { available: false, settings: { correctionEnabled: false, completionEnabled: false } },
  })));
  try {
    render(15);
    const writing = container.querySelector<HTMLDivElement>('.editor-writing-area')!;
    flushSync(() => writing.focus());
    restoreSelectionRange(writing, 2, body.length - 2);
    flushSync(() => writing.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true })));
    check(readSelectionRange(writing)?.text === '保留原正文', 'toolbar source range must first be selected');
    writing.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    restoreSelectionRange(writing, body.length, body.length, 'after');
    render(16);
    const caret = readSelectionRange(writing);
    check(caret?.start === body.length && caret.end === body.length,
      'a pending projection must respect native navigation before selectionchange or keyup');
    document.execCommand('insertText', false, '续写');
    check(readPlainText(writing) === body + '续写', 'typing after pending projection must retain all previously formatted text');
  } finally {
    flushSync(() => reactRoot.unmount());
    container.remove();
  }
}

import type { Page } from '@playwright/test';

export async function measureEditorInput(page: Page, sourceUnits: number) {
  await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
  await page.getByRole('button',{name:'新建文本',exact:true}).click();
  await page.locator('.text-node-card').getByRole('paragraph').dblclick({position:{x:60,y:60}});
  const editor = page.locator('.editor-writing-area');
  const line = '段落 **中文** 👩‍🚀 words 0123456789\n';
  const body = line.repeat(Math.ceil(sourceUnits / line.length)).slice(0,sourceUnits);
  await editor.fill(body);
  const barrier = async () => {
    await page.getByRole('button',{name:'命令面板',exact:true}).click();
    await page.getByRole('dialog',{name:'命令面板',exact:true}).press('Escape');
  };
  await barrier();
  const samples: Array<{frameMs:number;syncMs:number}> = [];
  for (let iteration=0; iteration<15; iteration++) {
    const sample = await editor.evaluate(root => new Promise<{frameMs:number;syncMs:number}>((done,reject) => {
      root.focus();
      const range = document.createRange();
      let tail: Node = root;
      while (tail.lastChild) tail = tail.lastChild;
      if (tail.nodeType === 3) range.setStart(tail,tail.textContent?.length ?? 0);
      else range.selectNodeContents(root);
      range.collapse(false);
      const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
      // Settle focus/caret before a frame-aligned keystroke, avoiding mixed frame phases.
      requestAnimationFrame(() => {
        const started = performance.now();
        if (!document.execCommand('insertText',false,'测')) { reject(new Error('Native insertion failed')); return; }
        const syncMs = performance.now() - started;
        requestAnimationFrame(() => done({syncMs,frameMs:performance.now()-started}));
      });
    }));
    if (iteration>=3) samples.push(sample);
    await barrier();
    const actual = await editor.evaluate(root => [...root.children].map(node => node.textContent ?? '').join('\n'));
    if (actual !== body + '测'.repeat(iteration+1)) throw new Error('Input measurement must preserve every source character');
  }
  const frames = samples.map(s=>s.frameMs).sort((a,b)=>a-b), sync = samples.map(s=>s.syncMs).sort((a,b)=>a-b);
  return {sourceUnits,samples:12,medianMs:frames[6],p95Ms:frames[11],medianSyncMs:sync[6],p95SyncMs:sync[11],measurements:samples};
}

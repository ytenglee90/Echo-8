import { expect, test } from '@playwright/test';
import type {} from '../tests/browser/architecture-fixture.tsx';
import { parseProject } from '../src/plugins/import-export/codec.ts';
import { readFile } from 'node:fs/promises';

test('native IndexedDB satisfies the same durable contract as disk SQLite',async({page})=>{
  await page.goto('/__echo8_contracts__/');
  await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible();
  expect((await page.evaluate(()=>window.__echo8Architecture.storageContract())).length).toBe(5);
});

test('native IndexedDB restores the same kernel document, history and unknown plugin data',async({page})=>{
  await page.goto('/__echo8_contracts__/');
  await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible();
  expect(await page.evaluate(()=>window.__echo8Architecture.recoveryContract())).toContain('recovered');
});

test('two complete shell layouts share one live kernel, focus, editing, undo, save and plugin lifecycle',async({page},info)=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
  await page.goto('/__echo8_contracts__/');
  await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
  await page.getByRole('button',{name:'新建文本',exact:true}).click();
  await page.locator('.text-node-card').getByRole('paragraph').dblclick({position:{x:60,y:60}});
  let editor=page.locator('.editor-writing-area');
  await editor.fill('替换前😀正文');await editor.press('End');
  await expect(page.locator('.text-node-card')).toContainText('替换前😀正文');
  const before=await page.evaluate(()=>window.__echo8Architecture.snapshot());
  await editor.dispatchEvent('compositionstart',{data:'测'});
  await page.evaluate(()=>window.__echo8Architecture.swap(true));
  await expect(page.locator('[data-alternate-shell="true"]')).toHaveCount(0);
  await editor.dispatchEvent('compositionend',{data:''});
  await expect(page.locator('[data-alternate-shell="true"]')).toBeVisible();
  await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeHidden();
  editor=page.locator('.editor-writing-area');await expect(editor).toHaveText('替换前😀正文');await expect(editor).toBeFocused();
  const after=await page.evaluate(()=>window.__echo8Architecture.snapshot());
  expect(after.source.document).toEqual(before.source.document);expect(after.history).toEqual(before.history);expect(after.identity).toEqual(before.identity);
  await page.keyboard.insertText('，接着写');await expect(editor).toHaveText('替换前😀正文，接着写');
  await page.keyboard.press('Control+z');await expect(editor).toHaveText('替换前😀正文');
  await page.keyboard.press('Control+y');await expect(editor).toHaveText('替换前😀正文，接着写');
  await editor.press('End');
  await page.evaluate(()=>window.__echo8Architecture.swap(false));
  await expect(page.locator('[data-alternate-shell]')).toHaveCount(0);await expect(editor).toBeFocused();
  await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeHidden();
  expect(await page.evaluate(()=>window.__echo8Architecture.stopAssist())).toBe(0);
  expect(await page.evaluate(()=>window.__echo8Architecture.startAssist())).toBeGreaterThan(0);
  const download=page.waitForEvent('download');await page.keyboard.press('Control+s');
  const path=info.outputPath('shell-swap.e8');await(await download).saveAs(path);
  const source=await parseProject(new Blob([await readFile(path)]));
  expect(JSON.stringify(source.document)).toContain('替换前😀正文，接着写');
  await page.getByRole('button',{name:'命令面板',exact:true}).click();
  const palette=page.getByRole('dialog',{name:'命令面板',exact:true});await expect(palette.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');await expect(palette).toBeHidden();
  expect(errors).toEqual([]);
});

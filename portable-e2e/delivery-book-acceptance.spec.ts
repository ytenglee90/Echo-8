import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {expect,test} from '@playwright/test';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
const book=process.env.ECHO8_ACCEPTANCE_BOOK;
test('a completed delivered native book opens with its assistant cards and makes no model request',async({page})=>{
 test.skip(!book,'Set ECHO8_ACCEPTANCE_BOOK for a local delivery acceptance.');test.setTimeout(60000);const errors:string[]=[],requests:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/chat\/completions|generateContent|\/responses/u.test(r.url()))requests.push(r.url());});
 await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles(resolve(book!));await waitForCanvasCommands(page);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(45);await expect(page.getByTestId('ai-collaboration-card').filter({has:page.getByRole('status').filter({hasText:'已完成'})})).toHaveCount(45);await page.screenshot({path:test.info().outputPath('delivered-native-book.png'),fullPage:true});expect(errors).toEqual([]);expect(requests).toEqual([]);
});

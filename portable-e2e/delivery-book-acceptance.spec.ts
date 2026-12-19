import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {expect,test} from '@playwright/test';
import {waitForCanvasCommands} from '../e2e/helpers/canvas-ready.ts';
import {workflowHarness,workflowTask} from '../tests/helpers/workflow-harness.ts';

async function deliveredBook(){
 const harness=await workflowHarness();
 try{
  const tasks=Array.from({length:5},(_,chain)=>Array.from({length:9},(_,step)=>
   workflowTask(`delivery-${chain}-${step}`,step?[`delivery-${chain}-${step-1}`]:[]))).flat();
  await harness.plan(tasks,4);await harness.dispatch('ai.collaboration.start@1');
  const done=await harness.wait(state=>state.run?.state==='completed');
  expect(Object.values(done.run!.tasks).filter(task=>task.status==='published')).toHaveLength(45);
  expect(harness.requests).toHaveLength(45);
  await harness.reopen();
  expect((await harness.state()).run!.state).toBe('completed');
  expect(harness.requests).toHaveLength(45);
  return Buffer.from(await(await harness.book()).arrayBuffer());
 }finally{await harness.stop();}
}
test('a completed delivered native book opens with its assistant cards and makes no model request',async({page})=>{
 test.setTimeout(60000);const errors:string[]=[],requests:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/chat\/completions|generateContent|\/responses/u.test(r.url()))requests.push(r.url());});
 const book=await deliveredBook();
 await page.goto(pathToFileURL(resolve('artifacts/Echo-8.html')).href);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'synthetic-current-delivery.e8',mimeType:'application/octet-stream',buffer:book});await waitForCanvasCommands(page);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(45);await expect(page.getByTestId('ai-collaboration-card').filter({has:page.getByRole('status').filter({hasText:'已完成'})})).toHaveCount(45);await page.screenshot({path:test.info().outputPath('delivered-native-book.png'),fullPage:true});expect(errors).toEqual([]);expect(requests).toEqual([]);
});

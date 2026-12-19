import { expect, test } from '@playwright/test';
import type {} from '../tests/browser/architecture-fixture.tsx';

test('incremental Markdown projection equals fresh rendering and keeps unchanged paragraph nodes',async({page},info)=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/__echo8_contracts__/');
  await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible();
  const result=await page.evaluate(()=>window.__echo8Architecture.markdownProjectionContract());
  expect(result.comparisons).toBeGreaterThan(100);
  expect(result.retained).toBe(8000);
  expect(result.mutations).toBeLessThanOrEqual(4);
  expect(errors).toEqual([]);
  await info.attach('projection-metrics',{body:JSON.stringify(result,null,2),contentType:'application/json'});
});

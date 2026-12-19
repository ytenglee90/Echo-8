import { expect,test } from '@playwright/test';

test('fourteen concurrent isolated sessions reach the live library within five seconds before mounting the workspace', async ({browser,baseURL},info) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(Array.from({length:14}, () => browser.newContext()));
  const errors: string[] = [];
  try {
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    const measurements = await Promise.all(pages.map(async (page,index) => {
      page.on('pageerror',error => errors.push(error.message));
      await page.goto(baseURL!);
      const started = performance.now();
      await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible({timeout:5_000});
      const libraryMs = performance.now() - started;
      expect(libraryMs).toBeLessThan(5_000);
      await expect(page.locator('.canvas-host')).toHaveCount(0);
      return {index,libraryMs};
    }));
    for (const page of [pages[0],pages[13]]) {
      await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
      await page.getByRole('button',{name:'新建文本',exact:true}).click();
      await expect(page.locator('.text-node-card')).toHaveCount(1);
      await page.getByRole('button',{name:'返回首页',exact:true}).click();
      await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible();
      await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
      await expect(page.locator('.text-node-card')).toHaveCount(1);
    }
    expect(errors).toEqual([]);
    await info.attach('fourteen-session-startup',{body:JSON.stringify(measurements,null,2),contentType:'application/json'});
  } finally { await Promise.all(contexts.map(context => context.close())); }
});

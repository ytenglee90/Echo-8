import { expect,test } from '@playwright/test';

test('fourteen concurrent isolated sessions reach the live library within five seconds before mounting the workspace', async ({browser,baseURL},info) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(Array.from({length:14}, () => browser.newContext()));
  const errors: string[] = [];
  try {
    const pages = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all(pages.map(page=>page.addInitScript(()=>{
      const results:boolean[]=[];
      Reflect.set(window,'__textAssistWorkerResults',results);
      const NativeWorker=window.Worker;
      window.Worker=class extends NativeWorker {
        constructor(url:string|URL,options?:WorkerOptions) {
          super(url,options);
          this.addEventListener('message',(event:MessageEvent<unknown>)=>{
            const data=event.data;
            if(data&&typeof data==='object'&&'id' in data&&typeof data.id==='string'&&data.id.startsWith('text-assist:worker:')) {
              const result='result' in data?data.result:undefined;
              results.push('ok' in data&&data.ok===true&&result!==null&&typeof result==='object'&&
                'issues' in result&&Array.isArray(result.issues)&&result.issues.length===0);
            }
          });
        }
      };
    })));
    const measurements = await Promise.all(pages.map(async (page,index) => {
      page.on('pageerror',error => errors.push(error.message));
      await page.goto(baseURL!);
      const started = performance.now();
      try {
        await expect(page.getByRole('region',{name:'Echo-8 书库'})).toBeVisible({timeout:5_000});
      } catch (error) {
        await page.screenshot({path:info.outputPath(`test-failed-session-${index}.png`),timeout:5_000})
          .catch(reason=>{info.annotations.push({type:'diagnostic',description:String(reason)});});
        throw error;
      }
      const libraryMs = performance.now() - started;
      expect(libraryMs).toBeLessThan(5_000);
      await expect(page.locator('.canvas-host')).toHaveCount(0);
      return {index,libraryMs};
    }));
    await info.attach('fourteen-session-startup',{body:JSON.stringify(measurements,null,2),contentType:'application/json'});
    await expect.poll(async()=>Promise.all(pages.map(page=>page.evaluate(()=>{
      const results:unknown=Reflect.get(window,'__textAssistWorkerResults');
      return Array.isArray(results)&&results.length>0&&results.every(value=>value===true);
    })))).toEqual(Array(14).fill(true));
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
  } finally { await Promise.all(contexts.map(context => context.close())); }
});

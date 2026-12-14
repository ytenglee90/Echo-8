import {expect,test,type Page} from '@playwright/test';
import {workflowHarness,workflowTask} from '../../tests/helpers/workflow-harness.ts';
import {openEngineBook} from './assistant-engine-scenario.ts';
import {openModelSettings} from './model-settings.ts';

async function configure(page:Page){
  await page.getByTestId('ai-collaboration-card').first().locator('.ai-collaboration-card-name').dblclick();await openModelSettings(page);
  const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});
  await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('gemini');await provider.getByLabel('API KEY',{exact:true}).fill('fake-gemini-fixture-key');
  await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://gemini-tool-format.test');
  await provider.locator('summary').filter({hasText:'高级选项'}).click();await provider.getByLabel('模型上下文上限（token）',{exact:true}).fill('16000');await provider.getByRole('button',{name:'保存连接',exact:true}).click();
  await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
  const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
  const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
}
async function book(){const h=await workflowHarness();try{await h.plan([workflowTask('协作经理',[],['collaboration-manager'])]);return Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}}
type Wire={contents:Array<{role:string;parts:Array<{text?:string}>}>;tools?:unknown;toolConfig?:{functionCallingConfig?:{mode:string}}};
const texts=(wire:Wire)=>wire.contents.flatMap(turn=>turn.parts.map(part=>part.text??''));
const envelope=(name:string,args:unknown)=>JSON.stringify({agent_tool:{name,arguments:args}});
const success=(text:string)=>({candidates:[{content:{role:'model',parts:[{text}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:50,candidatesTokenCount:20}});
const malformed=()=>({candidates:[{finishReason:'MALFORMED_FUNCTION_CALL',finishMessage:'UNTRUSTED_PROVIDER_MESSAGE',content:{role:'model',parts:[{functionCall:{name:'plan_collaboration',args:{unsafe:'DO_NOT_EXECUTE'}}},{text:'INVALID_PARTIAL_REPLY'}]}}],usageMetadata:{promptTokenCount:50,candidatesTokenCount:20}});

export function geminiToolFormatScenarios(url:string){
  for(const first of ['empty','function'] as const)test(`Gemini ${first==='empty'?'error-button retry preserves the original goal':'complete single function needs no paid format correction'} and completes the actual workflow`,async({page},info)=>{
    test.setTimeout(60000);const fixture=await book();let manager=0,generations=0;const goal='创建一本2万字的小说流程并启动';
    await page.route('https://gemini-tool-format.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as Wire,parts=texts(wire);let text:string;
      if(parts.some(part=>part.startsWith('任务要求：'))){generations++;text=generations===1?'EMPTY_RECOVERY_OUTLINE_713':'EMPTY_RECOVERY_DRAFT_624';}
      else{
        manager++;
        if(manager===1)return route.fulfill({headers:{'access-control-allow-origin':'*','content-type':'text/event-stream'},body:'data: '+JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:first==='empty'?[]:[{text:' '},{thoughtSignature:'PRIVATE_SIGNATURE'},{functionCall:{name:'read_collaboration',willContinue:false}}]}}],usageMetadata:{promptTokenCount:41,candidatesTokenCount:0}})+'\n\n'});
        const step=manager+(first==='function'?1:0);
        if(step===2){
          if(first==='empty'){expect(wire.contents.at(-1)?.role).toBe('user');expect(parts.at(-1)).toContain(goal);expect(parts.at(-1)).not.toBe('重试');}
          text=envelope('read_collaboration',{});
        }else if(step===3){
          const graph=parts.map(part=>{try{return JSON.parse(part.slice(part.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(value=>value?.result?.graph)!.result!.graph!;
          text=envelope('plan_collaboration',{version:1,expectedRevision:graph.revision,concurrency:2,tasks:[workflowTask('Gemini大纲'),workflowTask('Gemini正文',['Gemini大纲'])]});
        }else{expect(step).toBe(4);text=envelope('control_collaboration',{action:'start'});}
      }
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:success(text)});
    });
    await openEngineBook(page,url,fixture);await configure(page);const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.locator('.ai-composer textarea').fill(goal);await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    if(first==='empty'){
      await expect(chat.locator('.ai-status-error')).toContainText('停止原因 STOP');expect(manager).toBe(1);expect(generations).toBe(0);
      await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('尚未启动 · 0/1 份成果');await chat.getByRole('button',{name:'重试上一次发送',exact:true}).click();
    }
    await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('2/2 份成果',{timeout:30000});expect(manager).toBe(first==='function'?3:4);expect(generations).toBe(2);await expect(chat.locator('.ai-status-error')).toHaveCount(0);await page.screenshot({path:info.outputPath('gemini-empty-recovered.png')});
  });

  for(const reason of ['MAX_TOKENS','SAFETY'] as const)test(`Gemini ${reason} is visible without automatic paid retries or phantom workflow progress`,async({page},info)=>{
    test.setTimeout(60000);const fixture=await book();let calls=0;
    await page.route('https://gemini-tool-format.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      calls++;return route.fulfill({headers:{'access-control-allow-origin':'*','content-type':'text/event-stream'},body:'data: '+JSON.stringify({...(reason==='SAFETY'?{promptFeedback:{blockReason:'SAFETY'}}:{candidates:[{finishReason:'MAX_TOKENS',content:{parts:[]}}]}),usageMetadata:{promptTokenCount:41,candidatesTokenCount:0,thoughtsTokenCount:19}})+'\n\n'});
    });
    await openEngineBook(page,url,fixture);await configure(page);const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.locator('.ai-composer textarea').fill('创建一本2万字的小说流程');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(chat.locator('.ai-status-error')).toContainText(reason);await expect(chat.locator('.ai-status-error')).toContainText('输入 Token 41，输出 19，思考 19');
    await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('尚未启动 · 0/1 份成果');await expect(chat.getByRole('button',{name:'重试上一次发送',exact:true})).toBeEnabled();expect(calls).toBe(1);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(1);
    await page.screenshot({path:info.outputPath('gemini-response-diagnostic.png')});
  });

  for(const afterPlan of [false,true])test(`Gemini ${afterPlan?'SSE after configuration':'JSON before configuration'} malformed tool output recovers once and starts one real workflow`,async({page},info)=>{
    test.setTimeout(60000);const fixture=await book();let manager=0,generations=0,plannedIds:string[]=[];const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://gemini-tool-format.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as Wire,parts=texts(wire);expect(wire.tools).toBeUndefined();expect(wire.toolConfig?.functionCallingConfig?.mode).toBe('NONE');
      let text:string;
      if(parts.some(part=>part.startsWith('任务要求：'))){generations++;text=generations===1?'GEMINI_OUTLINE_RECEIPT_581':'GEMINI_DRAFT_RECEIPT_921';}
      else{
        manager++;const failure=afterPlan?3:2;
        if(manager===failure){
          const plan=parts.map(part=>{try{return JSON.parse(part.slice(part.indexOf('{'))) as {result?:{cards?:Array<{id:string}>}};}catch{return undefined;}}).findLast(value=>value?.result?.cards);
          if(afterPlan){plannedIds=plan!.result!.cards!.map(card=>card.id);expect(plannedIds).toHaveLength(2);}
          return route.fulfill({headers:{'access-control-allow-origin':'*','content-type':afterPlan?'text/event-stream':'application/json'},body:afterPlan?'data: '+JSON.stringify({candidates:[{content:{parts:[{text:'INVALID_PARTIAL_REPLY'}]}}]})+'\n\ndata: '+JSON.stringify(malformed())+'\n\n':JSON.stringify(malformed())});
        }
        if(manager===failure+1){expect(parts.at(-1)).toContain('上一轮模型工具格式无法按当前传输接纳');expect(JSON.stringify(parts)).not.toContain('UNTRUSTED_PROVIDER_MESSAGE');expect(JSON.stringify(parts)).not.toContain('INVALID_PARTIAL_REPLY');if(afterPlan)for(const id of plannedIds)expect(JSON.stringify(parts)).toContain(id);}
        if(manager===1)text=envelope('read_collaboration',{});
        else if(manager===(afterPlan?2:3)){
          const graph=parts.map(part=>{try{return JSON.parse(part.slice(part.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(value=>value?.result?.graph)!.result!.graph!;
          text=envelope('plan_collaboration',{version:1,expectedRevision:graph.revision,concurrency:2,tasks:[workflowTask('Gemini大纲'),workflowTask('Gemini正文',['Gemini大纲'])]});
        }else{expect(manager).toBe(4);text=envelope('control_collaboration',{action:'start'});}
      }
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:success(text)});
    });
    await openEngineBook(page,url,fixture);await configure(page);const chat=page.getByRole('region',{name:'AI 助手',exact:true});
    await chat.locator('.ai-composer textarea').fill('创建一本2万字的小说流程并启动');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('2/2 份成果',{timeout:30000});expect(manager).toBe(4);expect(generations).toBe(2);
    await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(2);await expect(chat.locator('.ai-status-error')).toHaveCount(0);await expect(chat.locator('.ai-chat-bubble.assistant')).not.toContainText(['INVALID_PARTIAL_REPLY']);
    await page.screenshot({path:info.outputPath('gemini-format-recovered.png')});expect(errors).toEqual([]);
  });

  test('Gemini repeated malformed output ends with a visible bounded failure and creates no phantom tasks',async({page})=>{
    test.setTimeout(60000);const fixture=await book();let calls=0;
    await page.route('https://gemini-tool-format.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      calls++;return route.fulfill({headers:{'access-control-allow-origin':'*'},json:malformed()});
    });
    await openEngineBook(page,url,fixture);await configure(page);const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.locator('.ai-composer textarea').fill('创建一本2万字的小说流程');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(chat.locator('.ai-status-error')).toContainText('一次兼容纠正后仍无效');expect(calls).toBe(2);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(1);await expect(chat.getByRole('button',{name:'重试上一次发送',exact:true})).toBeVisible();
  });
}

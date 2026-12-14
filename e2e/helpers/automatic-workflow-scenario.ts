import {expect,test} from '@playwright/test';
import {workflowHarness,workflowTask} from '../../tests/helpers/workflow-harness.ts';
import {configureEngineModel,openEngineBook} from './assistant-engine-scenario.ts';
import {exportLifecycleBook,lifecycleRun} from './workflow-artifacts.ts';

export function automaticWorkflowScenarios(url:string){
  test('daily model quota has clear recovery guidance and opens connection settings without another request',async({page},info)=>{
    test.setTimeout(60000);const h=await workflowHarness();let book:Buffer;
    try{await h.plan([{...workflowTask('协作经理',[],['collaboration-manager']),instruction:''},workflowTask('大纲'),workflowTask('正文',['大纲'])]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0;await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      return ++calls===1?route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'QUOTA_PRESERVED_OUTLINE'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}}):route.fulfill({status:429,headers:{'access-control-allow-origin':'*'},json:{error:{message:'You exceeded your current quota. '+('See platform usage and rate limits. '.repeat(22))+'Generate content requests per day limit exceeded on Free Tier; limit: 500.'}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page);await page.getByRole('region',{name:'助手卡：大纲',exact:true}).getByRole('button',{name:'运行大纲流程',exact:true}).click();const writer=page.getByRole('region',{name:'助手卡：正文',exact:true});await expect(writer.getByRole('status')).toContainText('模型每日额度已用尽');expect(calls).toBe(2);
    await page.getByRole('region',{name:'助手卡：协作经理',exact:true}).locator('.ai-collaboration-card-name').dblclick();const chat=page.getByRole('region',{name:'AI 助手',exact:true}),progress=chat.locator('[aria-label="实际流程进度"]');await expect(progress).toContainText('模型每日额度已用尽');await expect(progress).toContainText('无需重建流程');await expect(progress).not.toContainText('Generate content requests per day');
    await page.screenshot({path:info.outputPath('daily-quota-guidance.png')});await progress.getByRole('button',{name:'打开模型连接设置',exact:true}).click();await expect(page.getByRole('region',{name:'AI 模型连接与密钥',exact:true})).toBeVisible();expect(calls).toBe(2);
    await expect(page.getByRole('article',{name:'文本节点：大纲成果',exact:true})).toContainText('QUOTA_PRESERVED_OUTLINE');
  });

  test('a running card stop button fences a late response and never starts the next assistant',async({page})=>{
    test.setTimeout(60000);await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('大纲'),workflowTask('正文',['大纲']),workflowTask('检查',['正文'])]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0,settled=false,release=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const ordinal=++calls;if(ordinal===2)await gate;
      try{await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:ordinal===1?'STOP_KEEP_OUTLINE':'LATE_BODY_MUST_NOT_PUBLISH'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});}finally{if(ordinal===2)settled=true;}
    });
    try{
      await openEngineBook(page,url,book!);await configureEngineModel(page);await page.getByRole('region',{name:'助手卡：大纲',exact:true}).getByRole('button',{name:'运行大纲流程',exact:true}).click();await expect.poll(()=>calls).toBe(2);
      const writer=page.getByRole('region',{name:'助手卡：正文',exact:true});await writer.getByRole('button',{name:'停止协作流程（正文）',exact:true}).click();await expect(writer.getByRole('status')).toContainText('已停止');release();await expect.poll(()=>settled).toBe(true);
      await expect(page.getByRole('region',{name:'助手卡：检查',exact:true}).getByRole('status')).toContainText('已停止');await expect(page.getByRole('article',{name:'文本节点：正文成果',exact:true})).toHaveCount(0);expect(calls).toBe(2);
      const run=await lifecycleRun(await exportLifecycleBook(page));expect(run.state).toBe('cancelled');expect(Object.values(run.tasks).flatMap(task=>task.outputs)).toHaveLength(1);
    }finally{release();}
  });

  test('assistant card pause and play buttons suspend handoff and resume without reopening settings',async({page},info)=>{
    test.setTimeout(60000);const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('大纲'),workflowTask('正文',['大纲'])]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0,release=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const ordinal=++calls;if(ordinal===1)await gate;else expect(JSON.stringify(route.request().postDataJSON())).toContain('CARD_PAUSED_UPSTREAM');
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:ordinal===1?'CARD_PAUSED_UPSTREAM':'卡片继续后的正文'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    try{
      await openEngineBook(page,url,book!);await configureEngineModel(page);const first=page.getByRole('region',{name:'助手卡：大纲',exact:true}),second=page.getByRole('region',{name:'助手卡：正文',exact:true});
      await first.getByRole('button',{name:'运行大纲流程',exact:true}).click();await expect.poll(()=>calls).toBe(1);
      const pause=first.getByRole('button',{name:'暂停协作流程（大纲）',exact:true});await expect(pause.locator('[data-icon="pause"]')).toHaveCount(1);await pause.click();
      await expect(second.getByRole('status')).toContainText('已暂停');await expect(first.getByRole('button',{name:'继续协作流程（大纲）',exact:true}).locator('[data-icon="play"]')).toHaveCount(1);
      release();await expect(first.getByRole('status')).toContainText('已暂停');expect(calls).toBe(1);await expect(page.getByRole('dialog',{name:'助手设置',exact:true})).toHaveCount(0);
      await page.screenshot({path:info.outputPath('card-paused-play-stop.png')});
      await second.getByRole('button',{name:'继续协作流程（正文）',exact:true}).click();await expect(second.getByRole('status')).toContainText('已完成');expect(calls).toBe(2);expect(errors).toEqual([]);
      await expect(first.locator('.ai-collaboration-stop')).toHaveCount(0);await expect(second.locator('.ai-collaboration-stop')).toHaveCount(0);
    }finally{release();}
  });

  test('a failed assistant card stops the current workflow while preserving upstream results and unlocking settings',async({page},info)=>{
    test.setTimeout(60000);await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('大纲'),workflowTask('正文',['大纲'])]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0;await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      return ++calls===1?route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'STOP_PRESERVED_OUTLINE'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}}):route.fulfill({status:429,headers:{'access-control-allow-origin':'*'},json:{error:{message:'Fixture quota exhausted'}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page);const first=page.getByRole('region',{name:'助手卡：大纲',exact:true}),second=page.getByRole('region',{name:'助手卡：正文',exact:true});
    await first.getByRole('button',{name:'运行大纲流程',exact:true}).click();await expect(second.getByRole('status')).toContainText('失败');expect(calls).toBe(2);
    await expect(second.getByRole('button',{name:'重试正文',exact:true})).toBeVisible();const stop=second.getByRole('button',{name:'停止协作流程（正文）',exact:true});await expect(stop.locator('[data-icon="stop"]')).toHaveCount(1);
    await page.screenshot({path:info.outputPath('card-failed-retry-stop.png')});await stop.click();await expect(second.getByRole('status')).toContainText('已停止');await expect(first.getByRole('status')).toContainText('已完成');
    const saved=await exportLifecycleBook(page),run=await lifecycleRun(saved);expect(run.state).toBe('cancelled');expect(Object.values(run.tasks).flatMap(task=>task.outputs)).toHaveLength(1);expect(calls).toBe(2);
    await expect(page.getByRole('article',{name:'文本节点：大纲成果',exact:true})).toContainText('STOP_PRESERVED_OUTLINE');
    await second.locator('.ai-collaboration-card-name').dblclick();const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await expect(settings.getByRole('button',{name:'保存助手设置',exact:true})).toBeEnabled();
  });

  test('a function-shaped tool reply is corrected before any chapter is saved or handed off',async({page},info)=>{
    test.setTimeout(60000);const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('正文',[],['builtin/fiction-longform']),workflowTask('检查',['正文'])]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    const clean='风停了，林砚将抽屉锁好，带着旧信走出了修表铺。';let calls=0;const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      calls++;const wire=JSON.stringify(route.request().postDataJSON());let content:string;
      if(calls===1)content='run_skill_script({"id":"inspect-text","script":"script","text":"错误工具文本不应成为章节"})';
      else if(calls===2){expect(wire).toContain('未执行的工具调用文本不能作为成果');content=clean;}
      else{expect(calls).toBe(3);expect(wire).toContain(clean);expect(wire).not.toContain('错误工具文本不应成为章节');content='当前章检查完成。';}
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:30}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page);
    const writer=page.getByRole('region',{name:'助手卡：正文',exact:true});await writer.getByRole('button',{name:'运行正文流程',exact:true}).click();await expect(writer.getByRole('status')).toContainText('已完成');
    await expect(page.getByRole('region',{name:'助手卡：检查',exact:true}).getByRole('status')).toContainText('已完成');const output=page.getByRole('article',{name:'文本节点：正文成果',exact:true});await expect(output).toContainText(clean);await expect(output).not.toContainText('run_skill_script');expect(calls).toBe(3);expect(errors).toEqual([]);
    await page.screenshot({path:info.outputPath('clean-tool-reply-chapter.png')});
  });
  test('sending from an empty middle outline card skips its empty manager and automatically hands off through every later role',async({page},info)=>{
    test.setTimeout(60000);const h=await workflowHarness();let book:Buffer;
    try{await h.plan(['协作经理','大纲','卷纲','章纲','正文'].map((name,index)=>({...workflowTask(name,index?[['协作经理','大纲','卷纲','章纲'][index-1]!]:[]),instruction:'',agentOptions:{version:1,mode:'auto',skillIds:[]}})));book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0,release=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});const roles=['大纲','卷纲','章纲','正文'];
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as {messages:Array<{content:string}>},index=calls++;expect(index).toBeLessThan(4);
      const task=wire.messages.find(message=>message.content.startsWith('任务要求：'))!.content;
      if(index===0){expect(task).toContain('写大纲 MID_CARD_652');await gate;}else{expect(task).toContain(roles[index]!);expect(JSON.stringify(wire)).toContain('MID_ARTIFACT_'+(index-1));}
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{content:'MID_ARTIFACT_'+index},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    try{
      await openEngineBook(page,url,book!);await configureEngineModel(page);
      await page.getByRole('region',{name:'助手卡：大纲',exact:true}).locator('.ai-collaboration-card-name').dblclick();const chat=page.getByRole('region',{name:'AI 助手',exact:true});
      await chat.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
      await chat.locator('.ai-composer textarea').fill('写大纲 MID_CARD_652');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
      await expect.poll(()=>calls).toBe(1);await expect(page.getByRole('region',{name:'助手卡：卷纲',exact:true}).getByRole('status')).toContainText('等待上游成果');await expect(page.getByRole('region',{name:'助手卡：协作经理',exact:true}).getByRole('status')).toContainText('待执行');
      release();await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('4/4 份成果',{timeout:30000});expect(calls).toBe(4);await expect(chat.locator('.ai-status-error')).toHaveCount(0);await expect(chat).not.toContainText('请补全每个助手');
      await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(5);await expect(page.getByRole('region',{name:'助手卡：正文',exact:true}).getByRole('status')).toContainText('已完成');
      await page.screenshot({path:info.outputPath('middle-card-auto-handoff.png')});
    }finally{release();}
  });

  test('sending a card task immediately runs the dependency chain, and another card button only inspects its own status',async({page},info)=>{
    test.setTimeout(60000);
    await page.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([{...workflowTask('大纲'),instruction:'',autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[]}},{...workflowTask('正文',['大纲']),autoPublish:false}]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0,release=()=>{};const gate=new Promise<void>(r=>{release=r;});
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=JSON.stringify(route.request().postDataJSON());calls++;
      if(calls===1){expect(wire).toContain('CHAT_ENTRY_521');await gate;}else expect(wire).toContain('UPSTREAM_ACTUAL_681');
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:calls===1?'UPSTREAM_ACTUAL_681':'NOVEL_ACTUAL_372'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    try{
      await openEngineBook(page,url,book!);await configureEngineModel(page);
      const first=page.getByRole('region',{name:'助手卡：大纲',exact:true}),second=page.getByRole('region',{name:'助手卡：正文',exact:true});
      await first.getByRole('button',{name:'输入大纲任务',exact:true}).click();const chat=page.getByRole('region',{name:'AI 助手',exact:true});
      await chat.locator('.ai-composer textarea').fill('写一份小说大纲，保留凭证 CHAT_ENTRY_521。');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
      await expect.poll(()=>calls).toBe(1);await expect(second.getByRole('status')).toContainText('等待上游成果');
      await expect(first.locator('.ai-collaboration-run')).toHaveAttribute('aria-busy','true');await expect(first.locator('.ai-collaboration-run [data-icon="pause"]')).toHaveCount(1);
      await expect(second.locator('.ai-collaboration-run')).not.toHaveAttribute('aria-busy','true');await expect(second.locator('.ai-collaboration-run [data-icon="play"]')).toHaveCount(1);await expect(first.locator('.ai-execution-symbol')).toHaveCount(0);await expect(second.locator('.ai-execution-symbol')).toHaveCount(0);
      await chat.getByRole('button',{name:'关闭AI 助手',exact:true}).click();await page.screenshot({path:info.outputPath('card-buttons-running-waiting.png')});await second.getByRole('button',{name:'查看正文执行状态',exact:true}).click();
      const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await expect(settings.getByRole('button',{name:'暂停整个流程',exact:true})).toBeVisible();
      expect(calls).toBe(1);await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();release();
      await expect(second.getByRole('status')).toContainText('已完成');expect(calls).toBe(2);await expect(first).not.toContainText('待交接');
      await expect(first.locator('.ai-collaboration-run [data-icon="check"]')).toHaveCount(1);await expect(second.locator('.ai-collaboration-run [data-icon="check"]')).toHaveCount(1);await expect(second.locator('.ai-collaboration-run')).not.toHaveAttribute('aria-busy','true');
      const saved=await exportLifecycleBook(page),run=await lifecycleRun(saved);expect(run.state).toBe('completed');expect(Object.keys(run.automation!.outputGroups)).toHaveLength(2);
      for(const card of run.graph.cards){const group=run.automation!.outputGroups[card.id]!;expect(group).toMatch(/^group:/u);expect(run.tasks[card.id]!.status).toBe('published');}
      await page.screenshot({path:info.outputPath('automatic-chat-handoff.png')});expect(errors).toEqual([]);
    }finally{release();}
  });

  test('a chat builds an executable novel workflow with real cards, then automatically delivers every stage',async({page})=>{
    test.setTimeout(60000);
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('流程经理')]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let management=0,generations=0;
    const tool=(name:string,args:unknown)=>JSON.stringify({agent_tool:{name,arguments:args}});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as {messages:Array<{content:string}>};let text:string;
      if(wire.messages.some(m=>m.content.startsWith('任务要求：'))){generations++;text=generations===1?'OUTLINE_REAL_526':'DRAFT_REAL_982';if(generations===2)expect(JSON.stringify(wire)).toContain('OUTLINE_REAL_526');}
      else if(++management===1)text=tool('read_collaboration',{});
      else if(management===2){
        const result=wire.messages.map(m=>{try{return JSON.parse(m.content.slice(m.content.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(v=>v?.result?.graph);if(!result?.result?.graph)throw new Error('缺少真实流程修订：'+JSON.stringify(wire.messages.slice(-2)));const graph=result.result.graph;
        expect(graph.revision).toBeGreaterThanOrEqual(1);
        text=tool('plan_collaboration',{version:1,expectedRevision:graph.revision,concurrency:4,tasks:[{...workflowTask('小说大纲'),autoPublish:false},{...workflowTask('小说正文',['小说大纲']),autoPublish:false}]});
      }else{text=tool('control_collaboration',{action:'start'});}
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page);await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
    const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await chat.locator('.ai-composer textarea').fill('搭建自动写小说流程，大纲完成后交给正文助手，并立即开始执行。');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(page.getByRole('region',{name:'助手卡：小说正文',exact:true}).getByRole('status')).toContainText('已完成',{timeout:30000});
    expect(management).toBe(3);expect(generations).toBe(2);await expect(chat).toContainText('已提交后台协作执行');
  });

  test('an oversized real tool receipt is read back within 16000 tokens and the novel workflow still completes',async({page},info)=>{
    test.setTimeout(60000);
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    const h=await workflowHarness();let book:Buffer,sourceId:string;
    try{
      sourceId=(await h.dispatch<{id:string}>('node.create',{title:'长资料预算回归',body:'BUDGET_SOURCE_642：'+'<证据>'.repeat(3000),x:-500,y:300})).id;
      await h.plan([workflowTask('流程经理')]);book=Buffer.from(await(await h.book()).arrayBuffer());
    }finally{await h.stop();}
    let management=0,generations=0;
    const tool=(name:string,args:unknown)=>JSON.stringify({agent_tool:{name,arguments:args}});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as {messages:Array<{content:string}>};let text:string;
      if(wire.messages.some(m=>m.content.startsWith('任务要求：'))){generations++;text=generations===1?'BUDGET_OUTLINE_721':'BUDGET_DRAFT_721';}
      else if(++management===1)text=tool('load_tools',{names:['inspect_canvas_objects','read_canvas_text']});
      else if(management===2)text=tool('inspect_canvas_objects',{mode:'search',query:'长资料预算回归'});
      else if(management===3)text=tool('read_canvas_text',{id:sourceId!,start:0,length:8192});
      else if(management===4){expect(wire.messages.some(m=>m.content.includes('实际工具结果已归档'))).toBe(true);text=tool('read_tool_result',{receiptId:'receipt-3',start:0,length:1000});}
      else if(management===5){expect(JSON.stringify(wire.messages)).toContain('BUDGET_SOURCE_642');text=tool('read_collaboration',{});}
      else if(management===6){
        const result=wire.messages.map(m=>{try{return JSON.parse(m.content.slice(m.content.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(v=>v?.result?.graph);
        expect(result?.result?.graph?.revision).toBeGreaterThanOrEqual(1);
        text=tool('plan_collaboration',{version:1,expectedRevision:result!.result!.graph!.revision,concurrency:4,tasks:[workflowTask('预算大纲'),workflowTask('预算正文',['预算大纲'])]});
      }else text=tool('control_collaboration',{action:'start'});
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page,16000);await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
    const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await chat.locator('.ai-composer textarea').fill('先读取长资料预算回归，再搭建大纲到正文的自动写小说流程，并立即开始执行。');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(page.getByRole('region',{name:'助手卡：预算正文',exact:true}).getByRole('status')).toContainText('已完成',{timeout:30000});
    expect(management).toBe(7);expect(generations).toBe(2);await expect(chat).not.toContainText('工具结果超过当前模型上下文预算');
    await page.screenshot({path:info.outputPath('context-budget-workflow-completed.png')});expect(errors).toEqual([]);
  });
  test('plain model assurances cannot replace configuration or a separate start, and live progress stays visible in chat',async({page},info)=>{
    test.setTimeout(60000);
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('协作经理')]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let management=0,generations=0,release=()=>{};const gate=new Promise<void>(r=>{release=r;});
    const tool=(name:string,args:unknown)=>JSON.stringify({agent_tool:{name,arguments:args}});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as {messages:Array<{content:string}>};let text:string;
      if(wire.messages.some(m=>m.content.startsWith('任务要求：'))){generations++;if(generations===1)await gate;text=generations===1?'VERIFIED_OUTLINE_581':'VERIFIED_DRAFT_921';}
      else if(++management===1)text='已为您规划好了2万字小说的完整流程，可以发送启动。';
      else if(management===2){expect(wire.messages.at(-1)!.content).toContain('不是执行回执');text=tool('read_collaboration',{});}
      else if(management===3){
        const result=wire.messages.map(m=>{try{return JSON.parse(m.content.slice(m.content.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(v=>v?.result?.graph);
        text=tool('plan_collaboration',{version:1,expectedRevision:result!.result!.graph!.revision,concurrency:2,tasks:[workflowTask('真实大纲'),workflowTask('真实正文',['真实大纲'])]});
      }else if(management===4)text='已规划好多个步骤，正在自动运行。';
      else if(management===5)text='已向后台提交启动指令，正在运行创作与审校协作流程。';
      else {expect(management).toBe(6);expect(wire.messages.at(-1)!.content).toContain('不是执行回执');text=tool('control_collaboration',{action:'start'});}
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    try{
      await openEngineBook(page,url,book!);await configureEngineModel(page,16000);await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
      const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
      const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
      await chat.locator('.ai-composer textarea').fill('创建一本2万字小说的流程');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
      await expect(chat).toContainText('已配置流程，共 2 位助手');expect(management).toBe(4);expect(generations).toBe(0);
      await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(2);
      const progress=chat.locator('[aria-label="实际流程进度"]');await expect(progress).toBeVisible();await expect(progress).toContainText('尚未启动');
      await chat.locator('.ai-composer textarea').fill('启动');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
      await expect.poll(()=>generations).toBe(1);expect(management).toBe(6);await expect(progress).toContainText('执行中');await expect(progress).toContainText('等待上游成果');await expect(progress).toBeInViewport();
      release();await expect(progress).toContainText('已完成');await expect(progress).toContainText('2/2 份成果');expect(generations).toBe(2);
      await page.screenshot({path:info.outputPath('verified-workflow-chat-feedback.png')});
    }finally{release();}
  });

  test('repeated invented workflow success produces a visible error without creating or starting tasks',async({page})=>{
    test.setTimeout(60000);
    const h=await workflowHarness();let book:Buffer;
    try{await h.plan([workflowTask('协作经理')]);book=Buffer.from(await(await h.book()).arrayBuffer());}finally{await h.stop();}
    let calls=0;
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      calls++;return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'已规划并启动小说流程。'},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page,16000);await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
    const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await chat.locator('.ai-composer textarea').fill('创建一本2万字小说的流程并启动');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    await expect(chat.locator('.ai-status-error')).toContainText('没有收到');expect(calls).toBe(2);await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(1);
    await expect(chat.locator('[aria-label="实际流程进度"]')).toContainText('尚未启动');await expect(chat.getByRole('button',{name:'重试上一次发送',exact:true})).toBeVisible();
  });

  test('a coordinator skill receives an overall goal before empty worker validation and can configure all six existing cards',async({page},info)=>{
    test.setTimeout(60000);
    const h=await workflowHarness();let book:Buffer,cards:Array<{id:string;name:string}>,initialRevision:number;
    try{
      const tasks=[workflowTask('协作经理',[],['collaboration-manager']),workflowTask('人物设计',['协作经理']),workflowTask('大纲',['协作经理']),workflowTask('卷纲',['大纲','人物设计']),workflowTask('章纲',['卷纲']),workflowTask('正文',['章纲'])].map(task=>({...task,instruction:''}));
      await h.plan(tasks);const state=await h.state();cards=state.graph.cards;initialRevision=state.graph.revision;book=Buffer.from(await(await h.book()).arrayBuffer());
    }finally{await h.stop();}
    let management=0,generations=0;
    const tool=(name:string,args:unknown)=>JSON.stringify({agent_tool:{name,arguments:args}});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const wire=route.request().postDataJSON() as {messages:Array<{content:string}>};let text:string;
      if(wire.messages.some(m=>m.content.startsWith('任务要求：'))){generations++;text='EXISTING_CARD_DELIVERY_'+generations;}
      else if(++management<=3){
        if(management===1){expect(JSON.stringify(wire.messages)).toContain('按用户交办的总目标');expect(JSON.stringify(wire.messages)).toContain('不让用户逐卡填空');expect(wire.messages.some(m=>m.content.startsWith('<active-agent-skills>')&&m.content.includes('references/configuration.md'))).toBe(true);}
        text=tool('read_collaboration',{cursor:(management-1)*2});
      }else if(management<=9){
        const result=wire.messages.map(m=>{try{return JSON.parse(m.content.slice(m.content.indexOf('{'))) as {result?:{graph?:{revision:number}}};}catch{return undefined;}}).findLast(v=>v?.result?.graph);
        const revision=result!.result!.graph!.revision;if(management===4){expect(revision).toBeGreaterThanOrEqual(initialRevision!);initialRevision=revision;}else expect(revision).toBe(initialRevision!+management-4);
        text=tool('update_collaboration_task',{cardId:cards![management-4]!.id,expectedRevision:revision,changes:{instruction:'用户总目标：写一个2万字的小说。本卡负责'+cards![management-4]!.name+'，根据实际已连接上游交付对应完整成果。',autoPublish:true}});
      }else{expect(management).toBe(10);text=tool('control_collaboration',{action:'start'});}
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:20}}});
    });
    await openEngineBook(page,url,book!);await configureEngineModel(page,16000);await page.getByTestId('ai-collaboration-card').first().locator('.ai-collaboration-card-name').dblclick();
    const chat=page.getByRole('region',{name:'AI 助手',exact:true});await chat.getByRole('button',{name:'助手设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('switch',{name:'自动操作与交接',exact:true}).click();await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await chat.locator('.ai-composer textarea').fill('写一个2万字的小说');await chat.getByRole('button',{name:'发送给模型',exact:true}).click();
    const progress=chat.locator('[aria-label="实际流程进度"]');await expect(progress).toContainText('6/6 份成果',{timeout:30000});expect(management).toBe(10);expect(generations).toBe(6);
    await expect(chat).not.toContainText('请补全每个助手的任务要求');await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(6);await expect(progress).toBeInViewport();
    const area=await chat.locator('.ai-chat-workflow-progress').boundingBox(),input=await chat.locator('.ai-chat-input-area').boundingBox();
    expect(area!.height).toBeLessThanOrEqual(180);expect(Math.abs(input!.y-area!.y-area!.height)).toBeLessThanOrEqual(1);
    await page.screenshot({path:info.outputPath('manager-configures-empty-existing-cards.png')});
  });
}

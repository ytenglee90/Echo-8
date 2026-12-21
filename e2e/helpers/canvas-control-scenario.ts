import {goToAssistantChat} from './assistant-settings.ts';
import { fulfillGoalVerification, fulfillSemanticDecomposition, fulfillMainAgentDelegation } from './semantic-model-fixture.ts';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { CanvasControlPlan } from '../../src/protocols/canvas-control.ts';
import { parseProject, serializeProject } from '../../src/plugins/import-export/codec.ts';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createSelectionPlugin } from '../../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import { createConnectionsPlugin } from '../../src/plugins/connections/model.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import { installLocalLanguageAssets } from './local-language-assets.ts';
import { openModelSettings } from './model-settings.ts';
import { waitForCanvasCommands } from './canvas-ready.ts';
import {createZip} from '../../src/services/zip-archive.ts';
import { progressiveRequestScenarios } from './progressive-request-scenario.ts';

const LOCAL_MIXED_GRAPH = '创建一张「主角｜林渊」，一张「主角」的文本框，一张「正文｜第001章」，把「主角｜林渊」改成#a83d44，把「主角｜林渊」和「主角」组成一个群组名为「主角组」，「主角｜林渊」虚线连接到「正文｜第001章」，「主角组」连接到「正文｜第001章」';

const plan: CanvasControlPlan = { version: 1, actions: [
  { type: 'create-node', ref: 'hero', title: '主角｜林渊', text: '修钟学徒。\n\n寻找父亲🧭', color: '#a83d44' },
  { type: 'create-node', ref: 'heading', title: '主角', presentation: 'text-box', color: '#a83d44' },
  { type: 'create-node', ref: 'chapter', title: '正文｜第001章', text: '旧钟响了第十三下。', color: '#454851' },
  { type: 'create-group', ref: 'people', title: '主角组', members: ['hero', 'heading'] },
  { type: 'create-connection', ref: 'quote', from: 'hero', to: 'chapter', line: 'dashed', label: '引用' },
  { type: 'create-connection', ref: 'order', from: 'people', to: 'chapter', line: 'solid', label: '展开' },
] };

async function submitAndWaitForStatus(assistant: Locator, prompt: string, expected: string) {
  const input = assistant.locator('.ai-composer textarea');
  await input.click();
  await expect(input).toBeFocused();
  await input.fill(prompt);
  await expect(input).toHaveValue(prompt);
  await expect(assistant.getByRole('button', { name: /^(?:发送给模型|执行本地指令)$/u })).toBeEnabled();
  await input.press('Enter');
  await expect(assistant.getByRole('status')).toContainText(expected);
  await expect(input).toHaveValue('');
}

function expectBoundContentTools(value: unknown): void {
  // Native content submission supplies prose only, without canvas mutation arguments.
  if (value === undefined) return;
  expect(Array.isArray(value)).toBe(true);
  const tools = value as Array<{ function: { name: string; parameters: { additionalProperties?: boolean } } }>;
  expect(tools).toHaveLength(1);
  expect(['submit_generated_content', 'submit_compound_content']).toContain(tools[0]!.function.name);
  expect(tools[0]!.function.parameters.additionalProperties).toBe(false);
}

export function canvasControlScenarios(url: string): void {
  progressiveRequestScenarios(url, configure);
  test('request inspection explains a real manager request, expands skills and tools, and pages the exact wire body without more model calls', async ({ page }, info) => {
    const sent: string[] = [], errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      sent.push(route.request().postData()!);
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { role: 'assistant', content: '大纲组织全书，卷纲安排各卷，章纲落实每章事件。' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20 } } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.getByRole('button', { name: '助手设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true });
    await settings.getByRole('checkbox', { name: '协作经理', exact: true }).check();
    await settings.getByRole('switch', { name: '自动操作与交接' }).click();
    await expect(settings.getByRole('switch', { name: '自动操作与交接' })).toHaveAttribute('aria-checked', 'true');
    await settings.getByRole('button', { name: '保存助手设置', exact: true }).click();
    const prompt = '只讨论方法，不创建对象：解释小说创作中大纲、卷纲和章纲的区别。';
    await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('大纲组织全书，卷纲安排各卷');
    const calls = sent.length;
    await ai.getByRole('button', { name: '查看发送内容', exact: true }).last().click();
    const dialog = page.getByRole('dialog', { name: '本轮发送内容', exact: true });
    const request = dialog.locator('section[aria-label^="实际请求"]').filter({ hasText: prompt }).last();
    await expect(request.getByLabel('发送内容概览')).toBeVisible();
    await expect(request.getByLabel('本轮要求')).toContainText(prompt);
    await expect(request.getByLabel('实际请求正文')).toHaveCount(0);
    await dialog.screenshot({ path: info.outputPath('readable-request-desktop.png') });
    await request.locator('summary').filter({ hasText: /^已加载技能 ·/u }).click();
    await request.locator('summary').filter({ hasText: /^协作经理 · 修订/u }).click();
    await expect(request.getByLabel(/^协作经理 · 修订/u)).toContainText('# 协作经理');
    await request.locator('summary').filter({ hasText: /^可用工具 ·/u }).click();
    await expect(request.getByRole('heading', { name: '创建流程（plan_collaboration）', exact: true })).toBeVisible();
    await dialog.screenshot({ path: info.outputPath('readable-request-expanded.png') });
    await request.locator('summary').filter({ hasText: /^已加载技能 ·/u }).click();
    await request.locator('summary').filter({ hasText: /^可用工具 ·/u }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await request.getByLabel('发送内容概览').scrollIntoViewIfNeeded();
    await expect.poll(() => dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.screenshot({ path: info.outputPath('readable-request-narrow.png') });
    await request.locator('summary').filter({ hasText: /^原始请求 JSON$/u }).click();
    const raw = request.getByLabel('实际请求正文', { exact: true }), next = request.getByRole('navigation', { name: '实际请求正文分页' }).getByRole('button', { name: '下一段', exact: true });
    let reconstructed = '';
    for (let part = 0; part < 20; part++) {
      const chunk = await raw.textContent(); expect(chunk!.length).toBeLessThanOrEqual(8192); reconstructed += chunk;
      if (!await next.count() || await next.isDisabled()) break;
      await next.click();
    }
    expect(sent).toContain(reconstructed);
    expect(sent.length).toBe(calls); expect(errors).toEqual([]);
    await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  });
  test('reported connection labels and new title links keep the original line and use zero model calls',async({page})=>{
    // Three reviewed plans, selection and undo share one integration test and its full sequence budget.
    test.setTimeout(60_000);
    let calls=0;
    await page.route('https://canvas-control.test/**',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});calls++;return route.fulfill({status:500});});
    await seedCanvas(page,url,[{title:'未命名节点',body:'原文甲🧭'},{title:'周明瑞',body:'原文乙🧭'}],true,true);
    await configure(page,url,'openai',undefined,'review',false);
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});const input=ai.locator('.ai-composer textarea');const control=page.getByRole('region',{name:'画布控制',exact:true});
    const body=page.locator('.connection-path:not(.title-connection):not(.draft)');await expect(body).toHaveCount(1);
    const originalId=await page.locator('.connection-hit-area').getAttribute('data-connection-id');expect(originalId).toBeTruthy();
    await input.fill('周明瑞的连线添加文本，你好');await input.press('Enter');await control.getByRole('button',{name:'应用整份计划',exact:true}).click();
    await expect(page.locator('.connection-label-text')).toHaveText('你好');await expect(body).toHaveCount(1);
    await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手'}).click();
    const originalHit=page.locator(`.connection-hit-area[data-connection-id="${originalId}"]`);
    await originalHit.focus();await originalHit.press('Enter');await expect(originalHit).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
    await input.fill('给选中的连接线添加文本，你好呀');await input.press('Enter');await control.getByRole('button',{name:'应用整份计划',exact:true}).click();
    await expect(page.locator('.connection-label-text')).toHaveText('你好呀');await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();
    const originalPath=await body.getAttribute('d');expect(originalPath).toBeTruthy();
    await input.fill('未命名节点连接到周明瑞的标题');await input.press('Enter');await expect(control).toContainText('新建');
    await expect(control.getByRole('region',{name:'画布操作计划',exact:true}).first()).not.toContainText('修改连线');await control.getByRole('button',{name:'应用整份计划',exact:true}).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);await expect(body).toHaveCount(1);
    await expect(page.locator(`.connection-hit-area[data-connection-id="${originalId}"]`)).toHaveCount(1);await expect(body).toHaveAttribute('d',originalPath!);await expect(page.locator('.connection-label-text')).toHaveText('你好呀');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('输入 0');expect(calls).toBe(0);
    await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手'}).click();await page.getByRole('button',{name:'撤销',exact:true}).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);await expect(body).toHaveCount(1);await expect(page.locator('.connection-label-text')).toHaveText('你好呀');
    await expect(page.getByRole('article',{name:'文本节点：未命名节点',exact:true})).toContainText('原文甲🧭');await expect(page.getByRole('article',{name:'文本节点：周明瑞',exact:true})).toContainText('原文乙🧭');
  });
  test('Gemini app corrections end on a user turn and continue through actual canvas query results',async({page})=>{
    let calls=0;
    await page.route('https://generativelanguage.googleapis.com/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      calls++;const body=route.request().postDataJSON();
      if(body.contents.at(-1)?.role!=='user'||!body.contents.at(-1).parts.some((part:{text?:string})=>part.text?.trim()))return route.fulfill({status:400,headers:{'access-control-allow-origin':'*'},json:{error:{message:'Requests ending with a model turn are not supported.'}}});
      expect(body.generationConfig.temperature).toBeUndefined();
      if(calls===2){expect(body.contents.some((turn:{role:string})=>turn.role==='model')).toBe(true);expect(body.systemInstruction.parts[0].text).toContain('空目录不能证明整个画布为空');}
      if(calls===3)expect(JSON.stringify(body.contents)).toContain('connections');
      const text=calls===1?'没有找到已有连线，需要我查询吗？':calls===2?JSON.stringify({canvas_tool:{name:'query_canvas',arguments:{mode:'all'}}}):'实际查询确认这两张卡之间已有一条连线。';
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{candidates:[{content:{parts:[{text}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:20}}});
    });
    await seedCanvas(page,url,[{title:'未命名节点',body:'原文甲'},{title:'周明瑞',body:'原文乙'}],true,true);await configure(page,url,'gemini','gemini-3.5-flash-lite','direct',false);
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.locator('.ai-composer textarea').fill('只问：周明瑞和未命名节点之间有没有连线？');await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('实际查询确认这两张卡之间已有一条连线。');await expect(ai).not.toContainText('HTTP 400');expect(calls).toBe(3);
    await expect(page.locator('.connection-path:not(.title-connection):not(.draft)')).toHaveCount(1);
  });
  test('reported editor-area opening and trailing dashed connection stay local with zero tokens and node-only mentions',async({page})=>{
    let calls=0;
    await page.route('https://canvas-control.test/**',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});calls++;await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'不应调用模型'},finish_reason:'stop'}]}});});
    await seedCanvas(page,url,[{title:'周明瑞',body:'正文原句🧭，保持不变。'},{title:'未命名节点',body:'另一张原文。'}],true);
    await configure(page,url,'openai',undefined,'review',false);
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});const input=ai.locator('.ai-composer textarea');
    await input.fill('@');const mentions=page.getByRole('listbox',{name:'引用画布节点'});await expect(mentions.getByRole('option')).toHaveCount(2);
    await expect(mentions.getByRole('option',{name:/@画布操作|@翻译|@缩写|@记忆/u})).toHaveCount(0);await page.keyboard.press('Escape');
    await input.fill('打开周明瑞编辑区');await input.press('Enter');await expect(page.locator('.editor-writing-area').first()).toContainText('正文原句🧭，保持不变。');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('输入 0');await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('输出 0');
    await input.fill('周明瑞连接到未命名节点，虚线');await input.press('Enter');
    const control=page.getByRole('region',{name:'画布控制',exact:true});await expect(control.getByRole('button',{name:'应用整份计划',exact:true})).toBeVisible();
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('输入 0');await expect(ai.locator('.ai-chat-bubble.assistant').last()).not.toContainText('估算');
    await control.getByRole('button',{name:'应用整份计划',exact:true}).click();await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    expect(calls).toBe(0);await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手'}).click();
    await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);await expect(page.locator('.editor-writing-area').first()).toContainText('正文原句🧭，保持不变。');
  });
  test('one user goal survives five-call rejection, prepares a missing-edge repair and reaccepts actual results',async({page})=>{
    let main=0,audits=0,source='';
    await page.route('https://canvas-control.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
      const body=route.request().postDataJSON();const isAudit=body.messages[0]?.content.startsWith('你只核对原任务是否有遗漏。');
      const call=(name:string,args:unknown,id='call')=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
      let calls:unknown[];
      if(isAudit){
        audits++;const data=JSON.parse(body.messages[1].content.split('<untrusted-current-canvas>\n')[1].split('\n</untrusted-current-canvas>')[0]);const node=data.state.nodes.find((n:{title:string})=>n.title==='交接记录');
        if(audits===1)calls=Array.from({length:5},(_,i)=>call('query_canvas',{mode:'all'},'oversized-'+i));
        else if(audits===2){expect(body.messages.filter((m:{role:string;content:string})=>m.role==='tool'&&m.content.includes('整批均未执行'))).toHaveLength(5);calls=[call('query_canvas',{mode:'all'})];}
        else if(audits===3)calls=[call('propose_goal_repair',{findings:['缺少来源虚线'],plan:{version:1,actions:[{type:'create-connection',ref:'edge',from:node.id,to:source,line:'dashed',label:'依据'}]}})];
        else calls=[call('report_goal_acceptance',{status:'complete',checks:[{requirement:'补齐来源虚线',status:'pass',kind:'metadata',evidence:[node.id,source]}]})];
      }else{
        main++;
        if(main===1)calls=[call('query_canvas',{mode:'search',query:'来源'})];
        else{source=/"id":"([^"]+)"/u.exec(body.messages.at(-1).content)![1]!;calls=[call('propose_canvas_plan',{plan:{version:1,actions:[{type:'create-node',ref:'r',title:'交接记录',text:'验收正文'}]}})];}
      }
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'',tool_calls:calls},finish_reason:'tool_calls'}],usage:{prompt_tokens:10,completion_tokens:10}}});
    });
    await seedCanvas(page,url,[{title:'来源',body:'原文保留🧭'}],true);await configure(page,url,'openai',undefined,'direct',false);
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.locator('.ai-composer textarea').fill('新建交接记录，正文写“验收正文”；从新卡到来源建立标签“依据”的虚线。');await ai.locator('.ai-composer textarea').press('Enter');
    const control=page.getByRole('region',{name:'画布控制',exact:true});await expect(control.getByRole('button',{name:'应用整份计划',exact:true})).toBeVisible();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);await control.getByRole('button',{name:'应用整份计划',exact:true}).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('逐项通过');
    expect(main).toBe(2);expect(audits).toBe(4);await expect(ai.locator('.ai-chat-bubble.user')).toHaveCount(1);
    await control.getByRole('button',{name:'关闭画布控制',exact:true}).click();await ai.getByRole('button',{name:'关闭AI 助手'}).click();await page.getByRole('button',{name:'撤销',exact:true}).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);await expect(page.getByRole('article',{name:'文本节点：交接记录',exact:true})).toHaveCount(1);
  });
  test('an unterminated native tool stream cannot create a node and retry commits it exactly once',async({page})=>{
    let requests=0;
    await page.route('https://canvas-control.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      if(await fulfillGoalVerification(route))return;
      requests++;
      const data=JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'stream-boundary-'+requests,type:'function',function:{name:'submit_generated_content',arguments:JSON.stringify({texts:['完整提交一次。']})}}]}}]});
      const terminal=requests===1?'':`data: ${JSON.stringify({choices:[{delta:{},finish_reason:'tool_calls'}]})}\n\ndata: [DONE]\n\n`;
      await route.fulfill({contentType:'text/event-stream',headers:{'access-control-allow-origin':'*'},body:`data: ${data}\n\n${terminal}`});
    });
    await configure(page,url,'openai',undefined,'direct');const before=await page.locator('.text-node-card').count();const ai=page.getByRole('region',{name:'AI 助手',exact:true});
    await ai.locator('.ai-composer textarea').fill('创建一张人物卡，并写一段人物小传');await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('工具调用流中断');await expect(page.locator('.text-node-card')).toHaveCount(before);await expect(page.getByRole('article',{name:'文本节点：人物卡',exact:true})).toHaveCount(0);
    await ai.getByRole('button',{name:'重试上一次发送',exact:true}).click();await expect(page.locator('.text-node-card')).toHaveCount(before+1);await expect(ai.getByRole('button',{name:/^(?:发送给模型|执行本地指令)$/u,exact:true})).toBeVisible();
    await ai.getByRole('button',{name:'关闭AI 助手'}).click();await page.getByRole('button',{name:'撤销',exact:true}).click();await expect(page.locator('.text-node-card')).toHaveCount(before);
  });
  test('workspace native tools load a skill, observe real sizes and open the actual wider card', async ({ page }) => {
    let rounds = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON();
      const payload = JSON.parse(body.messages[1].content);
      expect(JSON.stringify(body)).not.toContain('WORKSPACE-BODY-PRIVATE');
      const reply = async (value: unknown, native = false) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: native ? value : { role: 'assistant', content: JSON.stringify(value) }, finish_reason: native ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10 } } });
      if (!payload.directory) return reply({ actions: ['node.inspect', 'editor.open'], clarification: '' });
      rounds++;
      const tool = (name: string, args: unknown) => reply({ role: 'assistant', content: null, tool_calls: [{ id: 'workspace-call-' + rounds, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, true);
      expect(body.tools.map((item: { function: { name: string } }) => item.function.name)).toContain('observe_workspace');
      if (rounds === 1) return tool('load_skill', { id: 'canvas-workflow' });
      expect(body.messages.at(-1).role).toBe('tool');
      if (rounds === 2) {
        expect(body.messages.at(-1).content).toContain('保留用户整句要求');
        const cards = payload.directory.nodes.filter((node: { title: string }) => ['甲卡', '乙卡'].includes(node.title));
        return tool('observe_workspace', { version: 2, phase: 'observe', steps: cards.map((node: { id: string }, i: number) => ({ id: 'q' + i, action: 'node.inspect', arguments: { target: { id: node.id } } })),
          coverage: [{ requirementId: 'r1', status: 'observing', stepIds: cards.map((_node: unknown, i: number) => 'q' + i) }, { requirementId: 'r2', status: 'pending', stepIds: [] }], clarification: '' });
      }
      const rows = payload.observations[0] as Array<{ id: string; result: { id: string; width: number; title: string } }>;
      const widest = rows.reduce((a, b) => a.result.width > b.result.width ? a : b);
      expect(widest.result.title).toBe('乙卡');
      expect(JSON.parse(body.messages.at(-1).content).observations).toHaveLength(2);
      return tool('submit_workspace_plan', { version: 2, phase: 'final', steps: [{ id: 'open', action: 'editor.open', arguments: { target: { id: widest.result.id } } }],
        coverage: [{ requirementId: 'r1', status: 'observed', stepIds: rows.map(row => row.id) }, { requirementId: 'r2', status: 'planned', stepIds: ['open'] }], clarification: '' });
    });
    await seedCanvas(page, url, [{ title: '甲卡', width: 300, body: 'WORKSPACE-BODY-PRIVATE-甲' }, { title: '乙卡', width: 700, body: 'WORKSPACE-BODY-PRIVATE-乙' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('先查看甲乙卡片谁更宽，再把更宽的卡片打开'); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(1);
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toContainText('WORKSPACE-BODY-PRIVATE-乙');
    expect(rounds).toBe(3);
  });
  test('bound prose native submission or JSON compatibility creates one owner-bound card and undoes once', async ({ page }) => {
    let calls = 0; let rejectNative = false;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillGoalVerification(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls++; const body = route.request().postDataJSON();
      if (rejectNative && body.tools) return route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { error: { message: 'tools unsupported' } } });
      const args = { texts: ['通过阶段工具提交的实际人物小传。'] };
      if (body.tools) expectBoundContentTools(body.tools);
      const message = body.tools ? { role: 'assistant', content: null, tool_calls: [{ id: 'body-native', type: 'function', function: { name: 'submit_generated_content', arguments: JSON.stringify(args) } }] }
        : { role: 'assistant', content: JSON.stringify({ agent_tool: { name: 'submit_generated_content', arguments: args } }) };
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message, finish_reason: body.tools ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10 } } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    for (const fallback of [false, true]) {
      rejectNative = fallback; const before = calls;
      await input.fill('创建一张人物卡，并写一段人物小传');
      await expect(ai.getByRole('button', { name: '发送给模型', exact: true })).toBeEnabled();
      await input.press('Enter');
      const card = page.getByRole('article', { name: /文本节点：人物卡$/u });
      await expect(card).toHaveCount(1); await expect(card).toContainText('通过阶段工具提交的实际人物小传');
      await expect(input).toHaveValue('');
      expect(calls - before).toBe(fallback ? 2 : 1);
      await page.getByRole('button', { name: '撤销', exact: true }).click(); await expect(card).toHaveCount(0);
    }
  });
  test('general skill loading keeps JSON transport after a model rejects native tools', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON(); calls++;
      if (calls === 1) {
        expect(body.tools.some((tool: { function: { name: string } }) => tool.function.name === 'load_skill')).toBe(true);
        return route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { error: { message: 'tools unsupported' } } });
      }
      expect(body.tools).toBeUndefined();
      expect(body.agentToolTransport).toBeUndefined();
      expect(body.messages.some((message: { role: string }) => message.role === 'tool')).toBe(false);
      const text = calls === 2 ? JSON.stringify({ agent_tool: { name: 'load_skill', arguments: { id: 'evidence-review' } } }) : '按原文查证流程回答，兼容模式已接续。';
      if (calls === 3) expect(JSON.stringify(body.messages)).toContain('明确用户问的对象、主题、时间和范围');
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10 } } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('项目验收通常检查哪些事项？只讨论一般方法。');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('兼容模式已接续');
    expect(calls).toBe(3);
  });
  test('main agent loads a skill then queries and range reads real canvas content before answering', async ({ page }) => {
    let calls = 0;
    const marker = 'SKILL-LOOP-7J';
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON(); calls++;
      const message = (name: string, args: unknown) => ({ role: 'assistant', content: '', tool_calls: [{ id: 'step-' + calls, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
      let output: unknown;
      if (calls === 1) {
        expect(body.tools.some((tool: { function: { name: string } }) => tool.function.name === 'load_skill')).toBe(true);
        expect(JSON.stringify(body.messages)).not.toContain('明确用户问的对象、主题、时间和范围');
        output = message('load_skill', { id: 'evidence-review' });
      } else if (calls === 2) {
        expect(body.messages.at(-1).role).toBe('tool');
        expect(body.messages.at(-1).content).toContain('明确用户问的对象、主题、时间和范围');
        output = message('query_canvas', { mode: 'search', query: '验收卡' });
      } else if (calls === 3) {
        expect(body.messages.at(-1).content).toContain('验收卡');
        const id = /"id":"([^"]+)"/u.exec(body.messages.at(-1).content)?.[1];
        expect(id).toBeTruthy(); output = message('read_canvas', { id, start: 0, length: 100 });
      } else {
        expect(body.messages.at(-1).content).toContain(marker);
        output = { role: 'assistant', content: '验收代号为 ' + marker + '，已核对原文，未修改画布。' };
      }
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: output, finish_reason: calls < 4 ? 'tool_calls' : 'stop' }],
        usage: { prompt_tokens: 20, completion_tokens: 10 } } });
    });
    await seedCanvas(page, url, [{ title: '验收卡', body: '验收代号为 ' + marker + '。原文保留。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('画布上验收卡的验收代号是什么？只查询，不修改。');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText(marker);
    expect(calls).toBe(4);
    await expect(page.locator('.text-node-card')).toHaveCount(1);
  });
  test('per-assistant work options preload a selected skill without sending unsupported reasoning parameters', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      const body = route.request().postDataJSON(); calls++;
      expect(JSON.stringify(body.messages)).toContain('处理强度：深入');
      expect(JSON.stringify(body.messages)).toContain('明确用户问的对象、主题、时间和范围');
      expect(body.reasoning_effort).toBeUndefined();
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { content: '先确定验收范围，再核对真实证据。' }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10 } } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    await page.setViewportSize({ width: 420, height: 520 });
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.getByRole('button', { name: '助手设置', exact: true }).click();
    const options = page.getByRole('dialog', { name: '助手设置', exact: true });
    await expect(options.getByRole('button', { name: '保存助手设置', exact: true })).toBeInViewport({ ratio: 1 });
    const bounds = await options.boundingBox();
    expect(bounds).toBeTruthy(); expect(bounds!.y).toBeGreaterThanOrEqual(0); expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(520);
    await options.screenshot({ path: test.info().outputPath('agent-options-narrow.png') });
    
    await options.getByRole('combobox', { name: '任务处理强度' }).selectOption('deep');
    await options.getByRole('checkbox', { name: /原文查证/u }).check();
    await options.getByRole('button', { name: '保存助手设置', exact: true }).click();
    await expect(options).toHaveCount(0);
    const prompt = '项目验收通常检查哪些事项？只讨论一般方法。';
    await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('核对真实证据');
    expect(calls).toBe(1);
    await expect(ai.locator('.ai-chat-bubble.user').last()).toContainText(prompt);
    await ai.getByRole('button', { name: '助手设置', exact: true }).click();
    
    await expect(options.getByRole('combobox', { name: '任务处理强度' })).toHaveValue('deep');
    await expect(options.getByRole('checkbox', { name: /原文查证/u })).toBeChecked();
  });
  test('a local skill imports, updates and removes through the options dialog without changing canvas nodes',async({page})=>{
    await configure(page,url,'openai',undefined,'direct');
    const count=await page.locator('.text-node-card').count();
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();
    const options=page.getByRole('dialog',{name:'助手设置',exact:true});
    const markdown='---\nname: check-ledger\ndescription: 核对账目。\nversion: 1.0.0\n---\n按真实原文核对，不猜测金额。';
    await options.getByLabel('技能文件上传',{exact:true}).setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from(markdown)});
    const imported=options.locator('.ai-agent-skill-row').filter({has:page.getByRole('checkbox',{name:'check-ledger',exact:true})});
    await expect(imported).toContainText('1.0.0');await expect(imported.getByRole('checkbox')).toBeVisible();
    await options.getByLabel('技能文件上传',{exact:true}).setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from(markdown.replace('1.0.0','1.1.0'))});
    await expect(imported).toContainText('1.1.0');await expect(imported.getByRole('checkbox')).toBeVisible();
    await options.getByRole('button',{name:'删除 check-ledger',exact:true}).click();
    await expect(options.getByRole('checkbox',{name:/check-ledger/u})).toHaveCount(0);await expect(page.locator('.text-node-card')).toHaveCount(count);
  });
  test('a standard skill ZIP loads reference text only on demand without creating canvas nodes',async({page})=>{
    let calls=0;
    await page.route('https://canvas-control.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const request=route.request().postDataJSON();calls++;
      const native=async(name:string,args:unknown)=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:null,tool_calls:[{id:'bundle-call-'+calls,type:'function',function:{name,arguments:JSON.stringify(args)}}]},finish_reason:'tool_calls'}],usage:{prompt_tokens:20,completion_tokens:10}}});
      if(calls===1){expect(JSON.stringify(request)).not.toContain('RR-581');return native('load_skill',{id:'bundle-audit'});}
      if(calls===2){expect(JSON.stringify(request)).not.toContain('RR-581');expect(JSON.stringify(request)).toContain('references/check.md');return native('read_skill_resource',{id:'bundle-audit',path:'references/check.md',length:100});}
      expect(JSON.stringify(request)).toContain('RR-581');
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'凭证 RR-581。'},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:10}}});
    });
    await configure(page,url,'openai',undefined,'direct');const count=await page.locator('.text-node-card').count();
    const ai=page.getByRole('region',{name:'AI 助手',exact:true});await ai.getByRole('button',{name:'助手设置',exact:true}).click();
    const markdown='---\nname: bundle-audit\ndescription: >-\n  按检查表核对凭证编号。\nmetadata:\n  author: test\n---\n需要时阅读 references/check.md，引用原文。';
    const archive=createZip([{path:'bundle-audit/SKILL.md',data:new TextEncoder().encode(markdown)},{path:'bundle-audit/references/check.md',data:new TextEncoder().encode('本次检查凭证为 RR-581。')}]);
    const options=page.getByRole('dialog',{name:'助手设置',exact:true});await options.getByLabel('技能文件上传',{exact:true}).setInputFiles({name:'bundle-audit.zip',mimeType:'application/zip',buffer:Buffer.from(await archive.arrayBuffer())});
    const imported=options.locator('.ai-agent-skill-row').filter({has:page.getByRole('checkbox',{name:'bundle-audit',exact:true})});
    await expect(imported).toContainText('修订 1');await expect(imported.getByRole('checkbox')).toBeVisible();
    await options.getByRole('button',{name:'关闭',exact:true}).click();
    await ai.locator('.ai-composer textarea').fill('用刚导入的核对技能查检查表，只回答凭证编号，不改画布。');await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('RR-581');expect(calls).toBe(3);await expect(page.locator('.text-node-card')).toHaveCount(count);
  });
  test('three useful observation rounds continue to the actual editor without the former planning cutoff', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON();
      expect(JSON.stringify(body)).not.toContain('仅留在画布的正文');
      const payload = JSON.parse(body.messages[1].content);
      if (!payload.directory) return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        choices: [{ message: { role: 'assistant', content: JSON.stringify({ actions: ['node.inspect', 'editor.open'], clarification: '' }) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 10 },
      } });
      const nodes = ['甲卡', '乙卡', '丙卡'].map(title => payload.directory.nodes.find((node: { title: string }) => node.title === title));
      calls++;
      const output = calls <= 3 ? { version: 2, phase: 'observe',
        steps: [{ id: 'q', action: 'node.inspect', arguments: { target: { id: nodes[calls - 1].id } } }],
        coverage: [{ requirementId: 'r1', status: 'observing', stepIds: ['q'] }, { requirementId: 'r2', status: 'pending', stepIds: [] }], clarification: '' } :
        { version: 2, phase: 'final', steps: [{ id: 'open', action: 'editor.open', arguments: { target: { id: payload.observations[2][0].result.id } } }],
          coverage: [{ requirementId: 'r1', status: 'observed', stepIds: ['o1.q', 'o2.q', 'o3.q'] }, { requirementId: 'r2', status: 'planned', stepIds: ['open'] }], clarification: '' };
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 },
      } });
    });
    await seedCanvas(page, url, ['甲卡', '乙卡', '丙卡'].map(title => ({ title, body: title + '仅留在画布的正文' })), true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('先比较甲卡乙卡丙卡的实际尺寸，再把最后核对的那张打开');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toContainText('丙卡仅留在画布的正文');
    expect(calls).toBe(4);
    await expect(page.locator('.text-node-card')).toHaveCount(3);
  });
  test('a single long answer is followed by revision-bound middle readback without altering canvas content', async ({ page }) => {
    let calls = 0;
    const marker = 'BR-8Q2-READBACK';
    const longAnswer = 'Ordinary background notes. '.repeat(500) + '\n桥梁验收代号为 ' + marker + '。\n' + 'Unrelated tail notes. '.repeat(500);
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      calls++;
      if (calls === 2) {
        expect(body.messages.some(message => message.content.includes(marker))).toBe(true);
        expect(body.messages.some(message => message.content.includes('当前会话原文回查'))).toBe(true);
      }
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
        choices: [{ message: { content: calls === 1 ? longAnswer : marker }, finish_reason: 'stop' }],
      } });
    });
    await seedCanvas(page, url, [{ title: '原始资料', body: '画布原文保持不变。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    for (const prompt of ['项目说明通常包含哪些内容？只在这里讨论。', '继续，请告诉我桥梁验收代号。']) {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)'); const count = await replies.count();
      await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
    }
    await expect.poll(() => calls).toBe(2);
    await expect(ai.locator('.ai-chat-bubble.assistant').last().locator(':scope > p')).toHaveText(marker);
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await expect(page.getByRole('article', { name: /文本节点：原始资料$/u })).toContainText('画布原文保持不变');
    await expect(page.locator('.text-node-card')).toHaveCount(1);
  });
  test('long conversation checkpoints survive project export and reopen while original text and canvas controls remain intact', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    let answers = 0, compactions = 0;
    const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const longAnswer = '开头场景。'.repeat(300) + '中段人物动机需要保留。' + '结尾场景。'.repeat(300);
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = route.request().postDataJSON() as { messages: Array<{ role: string; content: string }> };
      requests.push(body);
      const compacting = body.messages[0]?.content.includes('把会话旧段整理');
      if (compacting) compactions++; else answers++;
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
        choices: [{ message: { content: compacting ? '人物讨论；发布日期十一月十九日；已讨论场景，继续核对人物动机。' : answers <= 2 ? longAnswer : '继续讨论，发布日期保持十一月十九日。' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 100 },
      }) });
    });
    await seedCanvas(page, url, [{ title: '原始资料', body: '画布原文始终保留。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const before = await replies.count();
      await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(before + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    await send('我们先讨论人物，发布日期必须保留为十一月十九日');
    await send('接着讨论这个人物的动机');
    await send('继续说明这个人物的选择');
    await send('再举一个例子，日期沿用之前的约定');
    expect(compactions).toBeGreaterThan(0);
    expect(requests.at(-1)!.messages.some(message => message.content.includes('会话检查点'))).toBe(true);
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    const card = page.getByRole('article', { name: /文本节点：原始资料$/u });
    await expect(card).toContainText('画布原文始终保留');
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('另存本地副本');
    const downloading = page.waitForEvent('download');
    await palette.getByRole('option', { name: /^另存本地副本/u }).click();
    const stream = await (await downloading).createReadStream();
    const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const buffer = Buffer.concat(chunks);
    const project = await parseProject(new Blob([buffer]));
    const sessions = Object.values(project.document.namespaces.aiSessions) as Array<{ continuity?: { version: number; checkpoint?: { summary: string } } }>;
    expect(sessions.some(session => session.continuity?.version === 1 && session.continuity.checkpoint?.summary.includes('十一月十九日'))).toBe(true);
    expect(JSON.stringify(project.document.namespaces.aiTranscriptChunks)).toContain('中段人物动机需要保留');
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({ name: '会话检查点.e8', mimeType: 'application/octet-stream', buffer });
    await expect(page.getByRole('article', { name: /文本节点：原始资料$/u })).toContainText('画布原文始终保留');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await expect(page.getByRole('region', { name: 'AI 助手', exact: true }).locator('.ai-chat-bubble.assistant').last()).toContainText('十一月十九日');
  });
  test('reported group and focus phrases execute locally while renamed labels show the real name', async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 1000 });
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '空白1' }, { title: '空白2' }, { title: '空白3' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (prompt: string) => {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const before = await replies.count();
      await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(before + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    const apply = async () => {
      const control = page.getByRole('region', { name: '画布控制', exact: true });
      await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
      await control.getByRole('button', { name: '关闭画布控制', exact: true }).click();
    };
    await ask('群组所有节点'); await apply();
    const frame = page.locator('.group-frame');
    await expect(frame).toHaveCount(1);
    await frame.hover({ position: { x: 40, y: 10 } });
    await page.getByRole('button', { name: '修改群组名称：新群组', exact: true }).click();
    const rename = page.getByRole('form', { name: '修改群组 1 名称' });
    await rename.getByRole('textbox', { name: '群组 1 名称', exact: true }).fill('实际显示的新标题');
    await rename.getByRole('button', { name: '保存群组名称', exact: true }).click();
    await expect(page.getByRole('button', { name: '修改群组名称：实际显示的新标题', exact: true })).toHaveText('实际显示的新标题');
    await ask('空白2踢出群组1'); await apply();
    await expect(frame).toHaveAttribute('aria-label', '群组：实际显示的新标题，包含 2 个节点');
    await expect(page.getByRole('article', { name: /文本节点：空白2$/u })).toBeVisible();
    await ask('空白2添加到群组1'); await apply();
    await expect(frame).toHaveAttribute('aria-label', '群组：实际显示的新标题，包含 3 个节点');
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
    await ask('解除群组1'); await apply();
    await expect(frame).toHaveCount(0);
    for (const title of ['空白1', '空白2', '空白3']) await expect(page.getByRole('article', { name: new RegExp('文本节点：' + title + '$', 'u') })).toBeVisible();
    for (const prompt of ['聚焦到所有节点中间', '聚焦到节点中间']) {
      await ask(prompt);
      await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('已聚焦到 3 个节点的中央');
    }
    await ask('我们一共说过几次聚焦');
    const countReply = ai.locator('.ai-chat-bubble.assistant').last();
    await expect(countReply).toContainText('你的消息 2 条');
    await expect(countReply).toContainText('我的回复 2 条');
    await expect(countReply).toContainText('2 个对话轮次');
    await expect(countReply).toContainText('聚焦到所有节点中间');
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
    await countReply.screenshot({ path: test.info().outputPath('conversation-mention-count.png') });
    expect(calls).toBe(0);
  });
  test('an authentication error clears the generating bubble and leaves retry available', async ({ page }) => {
    await page.route('https://canvas-control.test/**', route => route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 401,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ error: { message: 'Authentication failed' } }) }));
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('你好'); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('HTTP 401');
    await expect(ai.getByLabel('AI 正在流式生成', { exact: true })).toHaveCount(0);
    await expect(ai.getByRole('button', { name: '重试上一次发送', exact: true })).toBeEnabled();
  });
  test('review differences and execution feedback follow real apply undo and redo', async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 1000 });
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '甲卡', body: '需要完整保留的正文。' }], true);
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    await input.fill('把「甲卡」改成蓝色'); await input.press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const review = control.getByRole('region', { name: '画布控制内容', exact: true }).getByRole('region', { name: '画布操作计划', exact: true });
    await expect(review.getByLabel('计划改动摘要')).toContainText('修改 1 个对象');
    await expect(review).toContainText('#202124 → #3568a8');
    await expect(review.getByRole('status')).toHaveText('等待确认');
    await control.screenshot({ path: test.info().outputPath('review-before-apply.png') });
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(review.getByRole('status')).toHaveText('已应用');
    await expect(review).toContainText('已回读核对 1 项操作');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(review.getByRole('status')).toHaveText('已撤销');
    await expect(review).not.toContainText('已回读核对');
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(review.getByRole('status')).toHaveText('已应用');
    expect(calls).toBe(0);
  });
  test('same-request former and latter references preserve the actual editor target locally', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '甲卡', body: '甲的正文。' }, { title: '乙卡', body: '后者的真实正文。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const input = page.getByRole('region', { name: 'AI 助手', exact: true }).locator('.ai-composer textarea');
    await input.fill('打开「甲卡」和「乙卡」的正文，然后进入后者的沉浸写作'); await input.press('Enter');
    await expect(page.getByRole('button', { name: '退出沉浸写作', exact: true })).toBeVisible();
    await expect(page.locator('.immersive-editor .editor-writing-area')).toContainText('后者的真实正文。');
    expect(calls).toBe(0);
  });
  test('parallel local editor targets and unpunctuated immersive dependencies avoid all model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '甲卡', body: '甲卡正文。' }, { title: '乙卡', body: '乙卡正文。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true }); const input = ai.locator('.ai-composer textarea');
    await input.fill('打开「甲卡」和「乙卡」的正文'); await input.press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(2);
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await input.fill('关闭全部编辑器'); await input.press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(0);
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await input.fill('打开甲卡的正文并进入它的沉浸编辑');
    await expect(ai.getByRole('button', {name:/^(?:发送给模型|执行本地指令)$/u,exact:true})).toBeEnabled();
    await input.press('Enter');
    await expect(page.getByRole('button', { name: '退出沉浸写作', exact: true })).toBeVisible();
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('甲卡正文。');
    await page.getByRole('button', { name: '退出沉浸写作', exact: true }).click();
    expect(calls).toBe(0);
  });
  test.beforeEach(async ({page})=>installLocalLanguageAssets(page));
  test('expanded polite controls and same-request pronouns remain local with real editor state', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await page.setViewportSize({ width: 1800, height: 1000 });
    await seedCanvas(page, url, [{ title: '空白11', body: '同句指代必须打开这份正文' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (prompt: string) => {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)'); const before = await replies.count();
      await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(before + 1);
    };
    await ask('我希望去群组管理');
    await expect(page.getByRole('dialog', { name: '加入或移出已有群组', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '关闭群组成员管理', exact: true }).click();
    await ask('打开空白11的正文，然后进入它的沉浸写作模式');
    await expect(page.getByRole('button', { name: '退出沉浸写作', exact: true })).toBeVisible();
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('同句指代必须打开这份正文');
    await page.getByRole('button', { name: '退出沉浸写作', exact: true }).click();
    await ask('重置画布缩放');
    await expect(page.getByRole('textbox', { name: '画布缩放 100%', exact: true })).toHaveValue('100');
    await ask('我希望把主题切换到护眼好吗？');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('护眼');
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
    expect(calls).toBe(0);
  });
  test('incomplete model coverage is corrected before either editor opens', async ({ page }) => {
    let calls = 0; let selections = 0; let plans = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const payload = JSON.parse(body.messages[1]!.content);
      let result: unknown;
      if (!payload.directory) { selections++; result = { actions: ['editor.open'], clarification: '' }; }
      else {
        plans++;
        expect(payload.requirements).toHaveLength(2);
        expect(JSON.stringify(body)).not.toContain('甲卡的保密正文'); expect(JSON.stringify(body)).not.toContain('乙卡的保密正文');
        const a = payload.directory.nodes.find((node: { title: string }) => node.title === '甲卡');
        const b = payload.directory.nodes.find((node: { title: string }) => node.title === '乙卡');
        const first = { id: 'a', action: 'editor.open', arguments: { target: { id: a.id } } };
        if (plans === 1) result = { steps: [first], clarification: '' };
        else {
          expect(payload.feedback).toContain('覆盖');
          await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(0);
          result = { version: 2, phase: 'final', steps: [first, { id: 'b', action: 'editor.open', arguments: { target: { id: b.id }, mode: 'add' } }],
            coverage: [{ requirementId: 'r1', status: 'planned', stepIds: ['a'] }, { requirementId: 'r2', status: 'planned', stepIds: ['b'] }], clarification: '' };
        }
      }
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(result) }, finish_reason: 'stop' }], usage: { prompt_tokens: 30, completion_tokens: 10 } } });
    });
    await page.setViewportSize({ width: 1800, height: 1000 });
    await seedCanvas(page, url, [{ title: '甲卡', body: '甲卡的保密正文' }, { title: '乙卡', body: '乙卡的保密正文' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把甲卡送到右边编辑区，然后将乙卡也放进阅读窗格');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(2);
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('模型解析已完成');
    expect(plans).toBe(2); expect(calls).toBe(2 + selections); expect(calls).toBeLessThanOrEqual(3);
  });
  test('the selected model observes actual sizes before choosing and opening the wider card', async ({ page }) => {
    let calls = 0; let selections = 0; let plans = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const payload = JSON.parse(body.messages[1]!.content);
      expect(JSON.stringify(body)).not.toContain('只属于甲卡的秘密段落'); expect(JSON.stringify(body)).not.toContain('只属于乙卡的秘密段落');
      let result: unknown;
      if (!payload.directory) { selections++; result = { actions: ['node.inspect', 'editor.open'], clarification: '' }; }
      else if (++plans === 1) {
        const nodes = payload.directory.nodes.filter((node: { title: string }) => ['甲卡', '乙卡'].includes(node.title));
        result = { version: 2, phase: 'observe', steps: nodes.map((node: { id: string }, i: number) => ({ id: 'q' + i, action: 'node.inspect', arguments: { target: { id: node.id } } })),
          coverage: [{ requirementId: 'r1', status: 'observing', stepIds: nodes.map((_node: unknown, i: number) => 'q' + i) }, { requirementId: 'r2', status: 'pending', stepIds: [] }], clarification: '' };
      } else {
        const rows = payload.observations[0] as Array<{ id: string; result: { id: string; title: string; width: number } }>;
        const widest = rows.reduce((a, b) => a.result.width > b.result.width ? a : b);
        expect(widest.result.title).toBe('乙卡');
        result = { version: 2, phase: 'final', steps: [{ id: 'open', action: 'editor.open', arguments: { target: { id: widest.result.id } } }],
          coverage: [{ requirementId: 'r1', status: 'observed', stepIds: rows.map(row => row.id) }, { requirementId: 'r2', status: 'planned', stepIds: ['open'] }], clarification: '' };
      }
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(result) }, finish_reason: 'stop' }], usage: { prompt_tokens: 30, completion_tokens: 10 } } });
    });
    await seedCanvas(page, url, [{ title: '甲卡', width: 300, body: '只属于甲卡的秘密段落' }, { title: '乙卡', width: 700, body: '只属于乙卡的秘密段落' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('先查看甲乙卡片谁更宽，再把更宽的卡片打开');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(1);
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('只属于乙卡的秘密段落');
    expect(plans).toBe(2); expect(calls).toBe(2 + selections); expect(calls).toBeLessThanOrEqual(3);
  });
  test('unrecognized interface wording reaches the selected model once and executes without canvas metadata', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const payload = JSON.parse(body.messages[1]!.content);
      expect(payload.directory).toEqual({}); expect(payload.selectedIds).toEqual([]);
      expect(JSON.stringify(body)).not.toContain('不能发给解析模型的标题');
      expect(JSON.stringify(body)).not.toContain('不能发给解析模型的正文');
      const action = calls === 1 ? 'group.management.open' : 'settings.models.open';
      expect(payload.actions.some((entry: { id: string }) => entry.id === action)).toBe(true);
      const content = JSON.stringify({ steps: [{ action, arguments: {} }], clarification: '' });
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' },
        json: { choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 30, completion_tokens: 10 } } });
    });
    await page.setViewportSize({ width: 1800, height: 1000 });
    await seedCanvas(page, url, [{ title: '不能发给解析模型的标题', body: '不能发给解析模型的正文' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把分组的那个管理窗口叫出来');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.getByRole('dialog', { name: '加入或移出已有群组', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '关闭群组成员管理', exact: true }).click();
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await ai.locator('.ai-composer textarea').fill('显露模型连接的那个设置页面');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.getByRole('region', { name: 'AI 模型连接与密钥', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '关闭 AI 模型连接', exact: true }).click();
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    expect(calls).toBe(2);
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('模型解析已完成');
  });
  test('a weak title lookup reaches model parsing and returns real connection endpoints', async ({ page }) => {
    let calls = 0;
    let selections = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const payload = JSON.parse(body.messages[1]!.content);
      if (!payload.directory) {
        selections++;
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' },
          json: { choices: [{ message: { role: 'assistant', content: JSON.stringify({ actions: ['connection.inspect'], clarification: '' }) }, finish_reason: 'stop' }] } });
      }
      const edge = payload.directory.connections[0] as { id: string };
      expect(payload.selectedIds).toEqual([edge.id]);
      const content = JSON.stringify({ steps: [{ action: 'connection.inspect', arguments: { id: edge.id } }], clarification: '' });
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' },
        json: { choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] } });
    });
    await seedCanvas(page, url, [{ title: '端点甲' }, { title: '端点乙' }], true, true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    // Minimize the assistant so the selected line is reachable at every device scale.
    await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'关闭AI 助手',exact:true}).click();
    const edge = page.locator('.connection-hit-area').first();
    const point = await edge.evaluate(element => {
      const path = element as SVGPathElement; const position = path.getPointAtLength(path.getTotalLength() / 2);
      const transformed = new DOMPoint(position.x, position.y).matrixTransform(path.getScreenCTM()!);
      return { x: transformed.x, y: transformed.y };
    });
    await page.mouse.click(point.x, point.y);
    await expect(edge).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('找到选中连线的另一个端点');
    await ai.locator('.ai-composer textarea').press('Enter');
    const reply = ai.locator('.ai-chat-bubble.assistant').last();
    await expect(reply).toContainText('端点甲'); await expect(reply).toContainText('端点乙');
    await expect(reply).not.toContainText('没有找到名为');
    expect(calls).toBe(1 + selections); expect(calls).toBeLessThanOrEqual(2);
  });
  test('a real command-like title and a missing explicit target both remain local without paid guessing', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '选中连线的另一个端点', body: '这个标题必须保持字面值' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('找到选中连线的另一个端点');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('选中连线的另一个端点');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await ai.locator('.ai-composer textarea').fill('打开「确实不存在的卡片」的编辑器');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
    expect(calls).toBe(0);
  });
  test('switching to a configured model and opening the captured selected node use no model', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '本地打开测试', body: '应当由编辑器直接打开的正文。' }], true);
    await configure(page, url, 'openai', 'local-model-one', 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await openModelSettings(page);
    const provider = page.getByRole('region', { name: 'AI 模型连接与密钥', exact: true });
    await provider.getByRole('button', { name: '新建模型连接', exact: true }).click();
    await provider.getByRole('combobox', { name: '选择平台', exact: true }).selectOption('openai');
    await provider.getByLabel('模型', { exact: true }).fill('local-model-two');
    await provider.getByLabel('API KEY', { exact: true }).fill('test-key-not-real');
    await provider.getByRole('button', { name: '保存连接', exact: true }).click();
    await expect(provider.getByText('当前连接已就绪', { exact: true })).toBeVisible();
    await provider.getByRole('button', { name: '关闭 AI 模型连接', exact: true }).click();
    const ask = async (text: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await expect(ai.locator('.ai-error')).toHaveCount(0);
    };
    for (const model of ['local-model-one', 'local-model-two']) {
      await ask('切换模型为' + model);
      await expect(ai.getByRole('combobox', { name: '当前模型平台', exact: true }).locator('option:checked')).toHaveText(model);
    }
    await page.getByRole('article', { name: /文本节点：本地打开测试$/u }).click();
    await ask('打开选中的节点');
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('应当由编辑器直接打开的正文');
    await ask('关闭当前编辑器');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(0);
    await ask('打开「本地打开测试」');
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('应当由编辑器直接打开的正文');
    await ask('关闭「本地打开测试」');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(0);
    expect(calls).toBe(0);
  });
  test('simple surface sequences and assistant views execute without model requests', async ({ page }) => {
    test.setTimeout(60000);
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await page.setViewportSize({ width: 1800, height: 1000 });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (text: string) => {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text);
      await ai.locator('.ai-composer textarea').press('Enter');
    };
    for (const name of ['群组管理', '设置中心', '插件管理', '检索设置', 'AI模型连接', '云同步', '快捷键面板', '指令与偏好', '外观设置', '查找替换面板', '命令面板', '画布控制面板']) {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await send(`打开${name}，然后关闭${name}`);
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.locator('.ai-error')).toHaveCount(0);
      await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
      await expect(page.getByRole('region', { name: '设置中心', exact: true })).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: '加入或移出已有群组', exact: true })).toHaveCount(0);
    }
    for (const [request, region] of [['打开记忆中心', 'AI 记忆中心'], ['打开Prompt模板中心', '助手设置']]) {
      await send(request!);
      await expect(page.getByRole(region==='助手设置'?'dialog':'region', { name: region!, exact: true })).toBeVisible();
      if(region==='助手设置')await page.getByRole('button',{name:'关闭助手设置',exact:true}).click();
      await goToAssistantChat(page, ai);
    }
    await send('切回AI对话');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    expect(calls).toBe(0);
  });
  test('simple switches tools and missing-value acknowledgements never call a model', async ({ page }) => {
    test.setTimeout(60000);
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (text: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await expect(ai.locator('.ai-error')).toHaveCount(0);
      await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
    };
    for (const name of ['智能参考线', '吸附', '本地纠错', '本地补全', '自动保存', '联网搜索', '自动记忆候选']) {
      await ask('打开' + name);
      await ask('关闭' + name);
      await ask('切换' + name);
      await ask('关闭' + name);
    }
    await ask('打开自动取材');
    await ask('关闭自动取材');
    await ask('画布缩放到八成');
    await expect(page.getByRole('textbox', { name: '画布缩放 80%', exact: true })).toHaveValue('80');
    await ask('画布缩放为 一点五倍');
    await expect(page.getByRole('textbox', { name: '画布缩放 150%', exact: true })).toHaveValue('150');
    await ask('切到手形工具');
    await expect(page.getByRole('button', { name: /^手抓工具/u })).toHaveAttribute('aria-pressed', 'true');
    await ask('切到选择工具');
    await expect(page.getByRole('button', { name: /^选择工具/u })).toHaveAttribute('aria-pressed', 'true');
    await ask('打开小地图');
    await ask('不要关闭小地图');
    await expect(page.getByRole('region', { name: '画布小地图', exact: true })).toBeVisible();
    for (const prompt of ['切换画布工具', '打开节点']) await ask(prompt);
    expect(calls).toBe(0);
    await ai.locator('.ai-composer textarea').fill('关闭当前助手窗口');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toHaveCount(0);
    expect(calls).toBe(0);
  });
  test('settings page instructions execute locally with a configured provider and zero model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await page.setViewportSize({ width: 1800, height: 1000 });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    for (const [request, heading, close] of [
      ['打开指令与偏好', '指令与偏好', '关闭指令与偏好'],
      ['打开插件', '插件', '关闭插件中心'],
      ['打开检索', '检索', '关闭检索设置'],
      ['打开模型连接设置', 'AI 模型连接', '关闭 AI 模型连接'],
    ]) {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(request!);
      await ai.locator('.ai-composer textarea').press('Enter');
      const center = page.getByRole('region', { name: '设置中心', exact: true });
      await expect(center.getByRole('heading', { name: heading!, exact: true })).toBeVisible();
      await center.getByRole('button', { name: close!, exact: true }).click();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    }
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0');
    await expect(page.getByRole('navigation', { name: '主工具栏' }).getByRole('button', { name: '画布控制', exact: true })).toHaveCount(0);
    expect(calls).toBe(0);
  });
  test('delete-all means canvas nodes and remains a reviewed single undo with zero model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '删除甲', body: '正文甲' }, { title: '删除乙', body: '正文乙' }, { title: '删除丙', body: '正文丙' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('删除所有');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control).toContainText('删除甲');
    await expect(control).toContainText('删除乙');
    await expect(control).toContainText('删除丙');
    await expect(page.locator('.text-node-card')).toHaveCount(3);
    await control.getByRole('button', { name: /^应用/u }).click();
    await expect(page.locator('.text-node-card')).toHaveCount(0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.locator('.text-node-card')).toHaveCount(3);
    expect(calls).toBe(0);
  });
  test('switching a named card to a text box and entering immersive writing use no model', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '空白 11', body: '这是要保留的正文。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('切换空白11为文本框');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await control.getByRole('button', { name: /^应用/u }).click();
    await expect(page.locator('.text-node-card.text-box')).toContainText('空白 11');
    await control.getByRole('button', { name: '关闭画布控制', exact: true }).click();
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await ai.locator('.ai-composer textarea').fill('打开空白11的沉浸写作模式');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.getByRole('button', { name: '退出沉浸写作', exact: true })).toBeVisible();
    await expect(page.locator('.editor-writing-area').filter({ visible: true }).first()).toContainText('这是要保留的正文');
    await page.getByRole('button', { name: '退出沉浸写作', exact: true }).click();
    expect(calls).toBe(0);
  });
  test('semantic decomposition links a transformed result to a new object without sending unrelated prose', async ({ page }) => {
    const stages: string[] = [];
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillGoalVerification(route)) return;
      if(await fulfillMainAgentDelegation(route))return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      const body = route.request().postDataJSON();
      const headers = { 'access-control-allow-origin': '*' };
      let output: unknown;
      if (body.stream) {
        stages.push('generate');
        expect(JSON.stringify(body)).toContain('来源只记载他在雨中醒来');
        expect(JSON.stringify(body)).not.toContain('无关正文不应外发');
        const content = JSON.stringify({ texts: ['雨声惊醒了他。'] });
        return route.fulfill({ headers, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
      }
      const payload = JSON.parse(body.messages[1].content);
      expect(JSON.stringify(body)).not.toContain('来源只记载他在雨中醒来');
      expect(JSON.stringify(body)).not.toContain('无关正文不应外发');
      if (payload.stage === 'decompose') {
        stages.push('decompose'); expect(payload.directory).toBeUndefined(); expect(payload.actions).toBeUndefined();
        output = { version: 1, intents: [
          { id: 'new', kind: 'create', request: '创建名为周明瑞的新节点', objects: [], dependsOn: [], output: 'object' },
          { id: 'body', kind: 'transform', request: '将未命名节点正文换个说法', objects: [{ role: 'source', name: '未命名节点' }], dependsOn: [], output: 'text' },
          { id: 'fill', kind: 'write', request: '将改写结果填入新节点', objects: [{ role: 'source', from: 'body' }, { role: 'destination', from: 'new' }], dependsOn: ['new', 'body'] },
        ], coverage: [{ requirementId: 'r1', intentIds: ['body'] }, { requirementId: 'r2', intentIds: ['new', 'fill'] }, { requirementId: 'r3', intentIds: ['new'] }], clarification: '' };
      } else {
        stages.push('map'); expect(payload.semanticGraph.intents).toHaveLength(3); expect(payload.actions).toHaveLength(1);
        const source = payload.directory.nodes.find((node: { title: string }) => node.title === '未命名节点');
        output = { version: 2, phase: 'final', steps: [{ id: 'compose', action: 'text.composeAndWrite', arguments: { steps: [
          { id: 'new', kind: 'create-node', title: '周明瑞' },
          { id: 'body', kind: 'transform-text', sourceIds: [source.id], operation: 'rewrite', instruction: '换一种叙述，保留事实' },
          { id: 'fill', kind: 'fill-node', targetFrom: 'new', textFrom: 'body' },
        ] } }], coverage: ['new','body','fill'].map(requirementId => ({ requirementId, status: 'planned', stepIds: ['compose'] })), clarification: '' };
      }
      return route.fulfill({ headers, json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } } });
    });
    await seedCanvas(page, url, [{ title: '未命名节点', body: '来源只记载他在雨中醒来。' }, { title: '无关卡', body: '无关正文不应外发' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把未命名节点的正文换个说法，放到新节点，标题为周明瑞');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.getByRole('article', { name: /文本节点：周明瑞$/u })).toContainText('雨声惊醒了他。');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    expect(stages).toEqual(['decompose','map','generate']);
    await expect(ai.locator('.ai-chat-bubble.assistant').filter({hasText:'已识别 3 步'})).toHaveCount(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：周明瑞$/u })).toHaveCount(0);
    await expect(page.getByRole('article', { name: /文本节点：未命名节点$/u })).toContainText('来源只记载他在雨中醒来');
  });
  test('independent semantic actions in one clause cannot share one editor operation', async ({ page }) => {
    let decomposition = 0, mappings = 0, total = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if(await fulfillMainAgentDelegation(route))return;
      if (await fulfillGoalVerification(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      total++; const body = route.request().postDataJSON(); const payload = JSON.parse(body.messages[1].content);
      let output: unknown;
      if (payload.stage === 'decompose') {
        decomposition++;
        output = { version: 1, intents: ['甲卡','乙卡'].map((name,i) => ({ id: 'open' + i, kind: 'control', request: '打开' + name + '的正文', objects: [{ role: 'target', name }], dependsOn: [] })),
          coverage: [{ requirementId: 'r1', intentIds: ['open0','open1'] }], clarification: '' };
      } else if (!payload.directory) output = { actions: ['editor.open'], clarification: '' };
      else {
        mappings++; await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(0);
        const nodes = ['甲卡','乙卡'].map(title => payload.directory.nodes.find((node: { title: string }) => node.title === title));
        const steps = nodes.map((node,i) => ({ id: 'open' + i, action: 'editor.open', arguments: { target: { id: node.id }, mode: 'add' } }));
        output = { version: 2, phase: 'final', steps: mappings === 1 ? steps.slice(0,1) : steps, clarification: '',
          coverage: ['open0','open1'].map((requirementId,i) => ({ requirementId, status: 'planned', stepIds: ['open' + (mappings === 1 ? 0 : i)] })) };
      }
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }] } });
    });
    await seedCanvas(page, url, [{ title: '甲卡', body: '甲的正文。' }, { title: '乙卡', body: '乙的正文。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('让甲卡和乙卡的编辑器一起出现'); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.editor-writing-area').filter({ visible: true })).toHaveCount(2);
    expect(decomposition).toBe(1); expect(mappings).toBe(2); expect(total).toBeLessThanOrEqual(4);
  });
  test('semantic result dependencies also append to an existing node through review and one undo', async ({ page }) => {
    const stages: string[] = [];
    await page.route('https://canvas-control.test/**', async route => {
      if(await fulfillMainAgentDelegation(route))return;
      if (await fulfillGoalVerification(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      const body = route.request().postDataJSON(); const headers = { 'access-control-allow-origin': '*' };
      if (body.stream) {
        stages.push('generate'); const content = JSON.stringify({ text: '这是重述后的甲卡正文。' });
        return route.fulfill({ headers, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
      }
      const payload = JSON.parse(body.messages[1].content); let output: unknown;
      if (payload.stage === 'decompose') {
        stages.push('decompose'); output = { version: 1, intents: [
          { id: 'body', kind: 'transform', request: '重述甲卡正文', objects: [{ role: 'source', name: '甲卡' }], dependsOn: [], output: 'text' },
          { id: 'write', kind: 'write', request: '把结果追加到乙卡末尾', objects: [{ role: 'source', from: 'body' }, { role: 'destination', name: '乙卡' }], dependsOn: ['body'] },
        ], coverage: [{ requirementId: 'r1', intentIds: ['body'] }, { requirementId: 'r2', intentIds: ['write'] }], clarification: '' };
      } else {
        stages.push('map');
        const a = payload.directory.nodes.find((node: { title: string }) => node.title === '甲卡');
        const b = payload.directory.nodes.find((node: { title: string }) => node.title === '乙卡');
        output = { version: 2, phase: 'final', steps: [{ id: 'compose', action: 'text.composeAndWrite', arguments: { steps: [
          { id: 'body', kind: 'transform-text', sourceIds: [a.id], operation: 'rewrite', instruction: '重述甲卡正文' },
          { id: 'write', kind: 'fill-node', targetId: b.id, textFrom: 'body', mode: 'append' },
        ] } }], coverage: ['body','write'].map(requirementId => ({ requirementId, status: 'planned', stepIds: ['compose'] })), clarification: '' };
      }
      return route.fulfill({ headers, json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }] } });
    });
    await seedCanvas(page, url, [{ title: '甲卡', body: '甲卡原文。' }, { title: '乙卡', body: '乙卡原文必须保留。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('将甲卡的正文重述一遍，然后把结果追加到乙卡的末尾'); await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByRole('button', { name: /^应用/u })).toBeEnabled();
    const destination = page.getByRole('article', { name: /文本节点：乙卡$/u });
    await expect(destination).not.toContainText('这是重述后的甲卡正文');
    await control.getByRole('button', { name: /^应用/u }).click();
    await expect(destination).toContainText('这是重述后的甲卡正文'); await expect(destination).toContainText('乙卡原文必须保留');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(destination).not.toContainText('这是重述后的甲卡正文'); await expect(destination).toContainText('乙卡原文必须保留');
    expect(stages).toEqual(['decompose','map','generate']);
  });
  test('placeholder prose fails before creating an empty or misleading result', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++; const content = JSON.stringify({ texts: ['见下方改写正文。'] });
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
    });
    await seedCanvas(page, url, [{ title: '甲卡', body: '原正文。' }], true); await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('改写甲卡的正文，用新的节点填入内容，标题为失败结果'); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('模型没有返回符合本轮写入范围的正文');
    await expect(page.getByRole('article', { name: /文本节点：失败结果$/u })).toHaveCount(0); expect(calls).toBe(1);
    await expect(page.getByRole('article', { name: /文本节点：甲卡$/u })).toContainText('原正文。');
  });
  test('a complete previous rewrite can be put into a new node locally without generating it again', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const content = '这是一段已经生成、应当原样沿用的改写正文。';
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
    });
    await seedCanvas(page, url, [{ title: '原稿', body: '原来那段正文。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    await input.fill('改写原稿的正文'); await input.press('Enter');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('这是一段已经生成');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await input.fill('把刚才改写好的正文原样放进新节点，叫改写存稿'); await input.press('Enter');
    await expect(page.getByRole('article', { name: /文本节点：改写存稿$/u })).toContainText('这是一段已经生成、应当原样沿用的改写正文。');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible(); expect(calls).toBe(1);
    await expect(ai.getByLabel('本轮 Token 用量', { exact: true }).last()).toContainText('输入 0 · 输出 0');
  });
  for (const fieldOrder of ['rewrite-first', 'create-first', 'fill-without-title', 'created-first', 'created-body-field'] as const) test('rewrite into a named new node generates only prose and creates an undoable result: ' + fieldOrder, async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{content: string}>; tools?: unknown };
      expectBoundContentTools(body.tools);
      expect(JSON.stringify(body.messages)).toContain('原正文里只有这项事实');
      expect(JSON.stringify(body.messages)).toContain('应用已核对本轮写入目标和范围');
      const content = JSON.stringify({ texts: ['周明瑞在晨光中醒来，原正文里只有这项事实。'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' });
    });
    await seedCanvas(page, url, [{ title: '未命名节点', body: '原正文里只有这项事实。' }], true);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const resultTitle = fieldOrder === 'fill-without-title' ? '未命名节点 · 改写结果' : '周明瑞';
    await ai.locator('.ai-composer textarea').fill(fieldOrder === 'fill-without-title' ? '改写未命名节点的内容，用新的节点填入内容'
      : fieldOrder === 'created-first' ? '新建的节点插入内容，标题为周明瑞，内容为改写后的未命名节点的内容'
      : fieldOrder === 'created-body-field' ? '新建的节点，标题为周明瑞，正文内容为改写后的未命名节点内容'
      : fieldOrder === 'rewrite-first'
      ? '改写未命名节点的内容，用新的节点插入内容，标题为周明瑞'
      : '用新的节点插入内容，标题为周明瑞，内容为改写后的未命名节点的内容，');
    await ai.locator('.ai-composer textarea').press('Enter');
    const result = page.getByRole('article', { name: new RegExp('文本节点：' + resultTitle + '$', 'u') });
    await expect(result).toContainText('周明瑞在晨光中醒来');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await ai.locator('.ai-composer textarea').fill('选中未命名节点');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    await expect(page.getByRole('article', { name: /文本节点：未命名节点$/u })).toContainText('原正文里只有这项事实');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(result).toHaveCount(0);
    expect(calls).toBe(1);
  });
  test('stopping an active streamed answer closes its model connection and records cancellation', async ({ page }, info) => {
    await page.addInitScript(() => {
      const actualFetch = globalThis.fetch.bind(globalThis);
      const fixture = { calls: 0, aborted: false };
      Object.defineProperty(globalThis, '__modelStopFixture', { value: fixture });
      globalThis.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!url.startsWith('https://canvas-control.test/')) return actualFetch(input, init);
        fixture.calls++;
        return Promise.resolve(new Response(new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"尚未完成的流式内容"}}]}\n\n'));
            init?.signal?.addEventListener('abort', () => {
              fixture.aborted = true;
              controller.error(init.signal!.reason);
            }, { once: true });
          },
        }), { headers: { 'content-type': 'text/event-stream' } }));
      };
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('@通用 为什么海水会涨潮？');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('article', { name: 'AI 正在流式生成', exact: true })).toContainText('尚未完成的流式内容');
    await ai.screenshot({ path: info.outputPath('stop-streamed-answer.png') });
    await ai.locator('.ai-composer textarea').fill('下一条尚未发送的草稿');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.locator('.ai-composer textarea')).toHaveValue('下一条尚未发送的草稿');
    await ai.getByRole('button', { name: '停止本次生成', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__modelStopFixture'))).toEqual({ calls: 1, aborted: true });
    await expect(ai.getByRole('article', { name: 'AI 正在流式生成', exact: true })).toHaveCount(0);
    await expect(ai.locator('.ai-chat-bubble.assistant').filter({ hasText: '尚未完成的流式内容' })).toHaveCount(0);
    await ai.getByRole('button', { name: '打开实时操作日志', exact: true }).click();
    const logs = page.getByRole('region', { name: '实时操作日志', exact: true });
    await expect(logs.getByRole('listitem').filter({ hasText: 'AI 回答' }).first()).toContainText('已取消');
  });
  test('stopping context preparation remains available after reopening the assistant', async ({ page }, info) => {
    let waiting = false;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(/https:\/\/huggingface\.co\/Xenova\/bge-small-zh-v1\.5\//u, async route => {
      waiting = true;
      await gate;
      await route.fallback();
    });
    try {
      await configure(page, url, 'openai', undefined, 'direct');
      const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
      await ai.locator('.ai-composer textarea').fill('把这两张配成海港的感觉');
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect.poll(() => waiting).toBe(true);
      await expect(ai.getByRole('status')).toContainText('正在解析指令并核对工作区');
      await ai.getByRole('button', { name: '关闭AI 助手', exact: true }).click();
      await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
      await expect(ai.getByRole('button', { name: '停止本次生成', exact: true })).toBeEnabled();
      await ai.screenshot({ path: info.outputPath('stop-context-preparation.png') });
      await ai.getByRole('button', { name: '停止本次生成', exact: true }).click();
      await expect(ai.getByRole('status')).toContainText('已停止本次生成');
      release();
      await ai.locator('.ai-composer textarea').fill('新建一个叫「准备取消后」的节点');
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    } finally { release(); }
  });
  for (const mode of ['answer', 'planning'] as const) test(`stopping ${mode} aborts the model request and rejects its late response`, async ({ page }) => {
    let calls = 0;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls++;
      await held;
      await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        json: { choices: [{ message: { role: 'assistant', content: '迟到的模型答案不能写入' }, finish_reason: 'stop' }] } }).catch(() => undefined);
    });
    try {
      await configure(page, url, 'openai', undefined, 'direct');
      const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
      const input = ai.locator('.ai-composer textarea');
      await input.fill(mode === 'answer' ? '@通用 为什么海水会涨潮？' : '把画布背景调整得更护眼');
      await input.press('Enter');
      await expect.poll(() => calls).toBe(1);
      const aborted = page.waitForEvent('requestfailed', request => request.url().startsWith('https://canvas-control.test/'));
      await ai.getByRole('button', { name: '停止本次生成', exact: true }).click();
      await aborted;
      await expect(ai.getByRole('status')).toContainText('已停止本次生成');
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      release();
      await input.fill('新建一个叫「停止后仍可操作」的节点');
      await input.press('Enter');
      await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
      await expect(ai.locator('.ai-chat-bubble.assistant')).not.toContainText('迟到的模型答案不能写入');
      expect(calls).toBe(1);
    } finally { release(); }
  });
  test('reported zoom, autosave, shortcut and numbered immersive commands execute through actual owners without model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.fulfill({ status: 500, body: 'Unexpected model request' }); });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (text: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    await ask('画布缩放80%');
    await expect(page.getByRole('textbox', { name: '画布缩放 80%', exact: true })).toHaveValue('80');
    await ask('设置自动保存时间为1分钟');
    await expect(ai.getByRole('status')).toContainText('自动保存间隔为 60 秒');
    await ask('设置放大画布的快捷键为：ctrl+]');
    await expect(ai.getByRole('status')).toContainText('快捷键已保存为');
    await ask('新建一个叫「空白 31」的节点');
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    await ask('进入空白31的沉浸编辑');
    await expect(page.getByRole('region', { name: '沉浸式写作', exact: true })).toBeVisible();
    expect(calls).toBe(0);
  });
  test('group management exposes actual names, renaming and member counts', async ({ page }, info) => {
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('新建两张管理测试，两张管理测试打一个组');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 3 项操作');
    await page.getByRole('button', { name: '群组管理', exact: true }).click();
    const panel = page.getByRole('dialog', { name: '加入或移出已有群组', exact: true });
    await expect(panel.getByRole('region', { name: '全部群组' })).toBeVisible();
    await panel.getByRole('textbox', { name: '群组 1 名称', exact: true }).fill('我的人物组');
    await panel.getByRole('button', { name: '保存名称', exact: true }).click();
    await expect(panel.getByRole('form', { name: '管理群组 我的人物组', exact: true })).toContainText('2 个节点');
    await panel.getByRole('button', { name: '关闭群组成员管理', exact: true }).click();
    const frame = page.locator('.group-frame');
    await frame.hover({ position: { x: 40, y: 10 } });
    const badge = page.getByRole('button', { name: '修改群组名称：我的人物组', exact: true });
    await expect(badge).toHaveText('我的人物组');
    await expect(badge).toHaveAttribute('title', /我的人物组 · 2 个节点/u);
    await page.screenshot({ path: info.outputPath('group-hover-number.png') });
    await badge.click();
    const rename = page.getByRole('form', { name: '修改群组 1 名称' });
    await rename.getByRole('textbox', { name: '群组 1 名称', exact: true }).fill('直接改名的人物组');
    await page.screenshot({ path: info.outputPath('group-inline-rename.png') });
    await rename.getByRole('button', { name: '保存群组名称', exact: true }).click();
    await expect(frame).toHaveAttribute('aria-label', '群组：直接改名的人物组，包含 2 个节点');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(frame).toHaveAttribute('aria-label', '群组：我的人物组，包含 2 个节点');
  });
  for (const bodyUpdate of [false, true]) test(`local removal from a numbered group handles pending body update ${bodyUpdate} and undoes once`, async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls++;
      const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const input = JSON.parse(request.messages[1]!.content) as { directory?: { nodes: Array<{ id: string; title: string }>; groups: Array<{ id: string; number: number }> } };
      const group = input.directory?.groups.find(group => group.number === 1);
      const node = input.directory?.nodes.find(node => node.title.replaceAll(' ', '') === '空白1');
      const output = !input.directory ? { actions: ['group.remove'], clarification: '' } : {
        steps: [{ action: 'group.remove', arguments: { groupId: group!.id, nodeIds: [node!.id] } }], clarification: '',
      };
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        json: { choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }] } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (text: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text); await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    await ask('新建60张空白，60张空白打一个组');
    const frame = page.locator('.group-frame');
    await expect(frame).toHaveAttribute('aria-label', /包含 60 个节点/u);
    await ask('选中空白1');
    await expect(ai.getByRole('status')).toContainText('已选中');
    if (bodyUpdate) {
      await ask('把空白1打开在右侧');
      await expect(page.locator('.editor-writing-area').first()).toBeVisible();
    }
    await ask('空白1踢出群组1');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByRole('region', { name: '画布控制内容' })).toContainText('成员 ·');
    await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    if (bodyUpdate) {
      await page.locator('.editor-writing-area').first().fill('预览生成后补全的正文，应在移出和撤销后保留。');
      await page.getByRole('button', { name: '命令面板', exact: true }).click();
      const palette = page.getByRole('dialog', { name: '命令面板' });
      await palette.getByRole('textbox', { name: '搜索命令' }).fill('画布控制');
      await palette.getByRole('option', { name: /^画布控制/u }).click();
    }
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(frame).toHaveAttribute('aria-label', /包含 59 个节点/u);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(frame).toHaveAttribute('aria-label', /包含 60 个节点/u);
    if (bodyUpdate) await expect(page.locator('.editor-writing-area').first()).toContainText('预览生成后补全的正文，应在移出和撤销后保留。');
    expect(calls).toBe(0);
  });
  test('reported review supports select all, deselect all, editable titles and collision recovery without partial writes', async ({ page }, info) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const ask = async (text: string) => { await ai.locator('.ai-composer textarea').fill(text); await ai.locator('.ai-composer textarea').press('Enter'); };
    const savedObjects = async () => {
      await page.getByRole('button', { name: '命令面板', exact: true }).click();
      const palette = page.getByRole('dialog', { name: '命令面板' });
      await palette.getByRole('textbox', { name: '搜索命令' }).fill('另存本地副本');
      const downloading = page.waitForEvent('download');
      await palette.getByRole('option', { name: /^另存本地副本/u }).click();
      const stream = await (await downloading).createReadStream();
      const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      const project = await parseProject(new Blob([Buffer.concat(chunks)]));
      return Object.fromEntries(['textNode', 'groups', 'connections'].map(namespace =>
        [namespace, Object.keys(project.document.namespaces[namespace] ?? {}).sort()]));
    };
    await ask('新建一个叫「空白 1」的节点');
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    const before = await savedObjects();
    await openControl(page);
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await control.getByRole('combobox', { name: '画布生成方式', exact: true }).selectOption('review');
    await control.getByRole('button', { name: '关闭画布控制', exact: true }).click();
    await ask('生成60张空白，三张人物，两张角色，一张势力，一张地图，地图连接势力实线。60张空白打一个组');
    await expect(control.getByRole('checkbox')).toHaveCount(69);
    await expect(control.getByText('已选 69 / 69 项', { exact: true })).toBeVisible();
    await control.getByRole('button', { name: '取消全选', exact: true }).click();
    await expect(control.getByRole('button', { name: '应用选中的 0 项', exact: true })).toBeDisabled();
    await control.getByRole('button', { name: '全选', exact: true }).click();
    await control.getByRole('textbox', { name: '第 1 项新建标题', exact: true }).fill('空白 1');
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(control.getByRole('alert')).toContainText('已被使用');
    expect(await savedObjects()).toEqual(before);
    await control.getByRole('button', { name: '一键避开重名', exact: true }).click();
    await expect(control.getByRole('textbox', { name: '第 1 项新建标题', exact: true })).not.toHaveValue('空白 1');
    await control.getByRole('textbox', { name: '第 1 项新建标题', exact: true }).fill('我的第一张空白');
    await control.screenshot({ path: info.outputPath('select-all-and-edit-titles.png') });
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(control).toContainText('已回读核对 69 项操作');
    const applied = await savedObjects();
    expect(applied.textNode).toHaveLength(before.textNode!.length + 67);
    expect(applied.groups).toHaveLength(before.groups!.length + 1);
    expect(applied.connections).toHaveLength(before.connections!.length + 1);
    await expect(page.locator('.group-frame')).toHaveCount(1);
  });
  test('semantic fallback uses the chosen model and waits for confirmation while model selection stays beside the composer', async ({ page }, info) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls++;
      const body = JSON.stringify({ steps: [{ action: 'appearance.preset.apply', arguments: { id: 'eye-care' } }], clarification: '' });
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        json: { choices: [{ message: { role: 'assistant', content: body }, finish_reason: 'stop' }], usage: { prompt_tokens: 99, completion_tokens: 25 } } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把画布背景调整得更护眼');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('尚未执行');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByRole('list', { name: '模型解析步骤' })).toContainText('切换完整主题配色');
    expect(calls).toBe(2);
    await expect(page.locator('.canvas-surface')).not.toHaveCSS('background-color', 'rgb(228, 232, 218)');
    await expect(ai.getByRole('combobox', { name: '当前模型平台' })).toBeVisible();
    const model = await ai.getByRole('combobox', { name: '当前模型平台' }).boundingBox();
    const input = await ai.locator('.ai-composer textarea').boundingBox();
    expect(model!.y).toBeGreaterThanOrEqual(input!.y + input!.height);
    const footer = ai.locator('.ai-composer-footer');
    await expect(ai.getByRole('button', { name:'助手设置',exact:true })).toBeVisible();
    await expect(footer.getByRole('button', { name:/^Prompt：/u })).toHaveCount(0);
    expect(await footer.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(page.locator('.canvas-surface')).toHaveCSS('background-color', 'rgb(228, 232, 218)');
    await control.getByRole('button', { name: '关闭画布控制', exact: true }).click();
    await ai.locator('.ai-composer textarea').fill('帮我换成暗调'); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.locator('.canvas-surface')).toHaveCSS('background-color', 'rgb(24, 25, 27)');
    await ai.getByRole('button', { name: '查看发送内容', exact: true }).first().click();
    const inspection = page.getByRole('dialog', { name: '本轮发送内容', exact: true });
    await expect(inspection).toBeVisible();
    const ink = await inspection.evaluate(element => getComputedStyle(element).color);
    expect((ink.match(/\d+/gu) ?? []).slice(0, 3).every(value => Number(value) > 180)).toBe(true);
    await expect(inspection.getByLabel('发送内容概览').first()).toBeVisible();
    await expect(inspection.getByLabel('实际请求正文')).toHaveCount(0);
    await inspection.screenshot({ path: info.outputPath('model-plan-request-inspection.png') });
    await inspection.locator('summary').filter({ hasText: /^原始请求 JSON$/u }).first().click();
    await expect(inspection.getByLabel('实际请求正文').first()).toBeVisible();
  });
  test('conversational theme names apply all three complete presets locally and the chooser matches the interface', async ({ page }, info) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() !== 'OPTIONS') calls++;
      return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'Unexpected model request' });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    const colors = page.getByRole('region', { name: '全局颜色设置', exact: true });
    const openColors = async () => {
      await page.getByRole('button', { name: '命令面板', exact: true }).click();
      const commands = page.getByRole('dialog', { name: '命令面板' });
      await commands.getByRole('textbox', { name: '搜索命令' }).fill('打开全局颜色设置');
      await commands.getByRole('option', { name: /^打开全局颜色设置/u }).click();
    };
    for (const [prompt, label, background, toolbar] of [
      ['帮我换成暗调', 'B 暗调', 'rgb(24, 25, 27)', '#1c1e23'],
      ['能不能帮我把主题换成护眼？', 'C 护眼', 'rgb(228, 232, 218)', '#eaf0e2'],
      ['恢复明调', 'A 明调', 'rgb(239, 239, 236)', '#fafaf9'],
      ['切换主题到深色', 'B 暗调', 'rgb(24, 25, 27)', '#1c1e23'],
    ]) {
      await input.fill(prompt!); await input.press('Enter');
      await expect(ai.getByRole('status')).toContainText('完整配色已应用');
      await expect(page.locator('.canvas-surface')).toHaveCSS('background-color', background!);
      await expect.poll(() => page.locator('.top-bar').evaluate(element => getComputedStyle(element).getPropertyValue('--toolbar').trim())).toBe(toolbar!);
      await openColors();
      await expect(colors.getByRole('button', { name: new RegExp(`^${label}`, 'u') })).toHaveAttribute('aria-pressed', 'true');
      await colors.getByRole('button', { name: '关闭全局颜色设置', exact: true }).click();
      await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
      expect(calls).toBe(0);
    }
    await input.fill('切换主题'); await input.press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    for (const name of ['明调', '暗调', '护眼']) await expect(control.getByRole('button', { name, exact: true })).toBeVisible();
    await control.getByRole('button', { name: '护眼', exact: true }).click();
    await expect(page.locator('.canvas-surface')).toHaveCSS('background-color', 'rgb(228, 232, 218)');
    await openColors();
    await expect(colors.getByRole('button', { name: /^C 护眼/u })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('assistant-eye-care-theme.png') });
    expect(calls).toBe(0);
  });
  test('supported canvas controls keep themes backgrounds and annotations local with a configured model', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() !== 'OPTIONS') calls++;
      return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'Unexpected model request' });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string, expected: string) => {
      await submitAndWaitForStatus(ai, prompt, expected);
      await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
      expect(calls).toBe(0);
    };
    await send('切换主题到深色', '已切换为暗调主题');
    await send('把背景颜色改成浅蓝', '已准备画布背景颜色');
    await expect(control.getByLabel('画布背景预览')).toContainText('#add8e6');
    await control.getByRole('button', { name: '应用背景', exact: true }).click();
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('默认注释颜色改成红色', '已将默认注释颜色改为 #c43d49');
    await send('新建一个叫本地注释测试的节点', '已直接完成 1 项操作');
    await send('选中本地注释测试', '已选中 1 个节点');
    await send('添加注释：这条注释完全在本地添加', '已添加标注');
    await expect(page.getByRole('textbox', { name: '注释正文' })).toHaveValue('这条注释完全在本地添加');
    await send('放大画布', '已更新画布视图或选区');
    await send('取消选择', '已更新画布视图或选区');
    await send('把不存在的卡片改成蓝色', '没有找到');
    await send('执行本地命令：打开查找替换', '已提交本地命令');
    await expect(page.getByRole('region', { name: '查找替换', exact: true })).toBeVisible();
    expect(calls).toBe(0);
  });
  test('writing the last complete answer into a named card is a local operation with zero extra tokens', async ({ page }) => {
    let calls = 0;
    const draft = '雨夜里，他把最后一盏灯让给陌生人。';
    const unrelated = '正弦和余弦是三角函数。';
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content: calls === 1 ? draft : unrelated }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = (prompt: string, expected: string) => submitAndWaitForStatus(ai, prompt, expected);
    await send('新建一个叫草稿目标的节点', '已直接完成 1 项');
    await send('新建一个叫「草稿目标中」的节点', '已直接完成 1 项');
    await send('写入到草稿目标中', '没有找到可原样写入的完整草稿');
    expect(calls).toBe(0);
    await send('写一段人物小传，只回答正文', '回答完成');
    await expect(ai.getByRole('log')).toContainText(draft);
    await send('写入到草稿目标中', '已直接完成 1 项');
    await expect(page.getByRole('article', { name: /文本节点：草稿目标$/u })).toContainText(draft);
    const literal = page.getByRole('article', { name: /文本节点：草稿目标中$/u });
    await expect(literal).not.toContainText(draft);
    await send('什么是三角函数？', '回答完成');
    await expect(ai.getByRole('log')).toContainText(unrelated);
    await send('把上面那段人物小传填入草稿目标中', '已直接完成 1 项');
    await expect(literal).toContainText(draft);
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    expect(calls).toBe(2);
  });
  test('the reported character sequence connects the named nodes and writes directly into the role card', async ({ page }) => {
    let calls = 0;
    const biography = '林见秋在社区护理站值夜班。';
    const followup = '写一段人物小传，然后写入到角色中';
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ role: string; content: string }>; tools?: Array<{ function: { name: string } }> };
      const original = body.messages.at(-1);
      const askingIdentity = original?.content.endsWith('\n你是谁');
      if (askingIdentity) {
        expect(body.tools?.map(tool => tool.function.name)).toEqual(['load_skill','read_skill_resource']);
        expect(body.messages.filter(message => message.role !== 'system' && !message.content.startsWith('可用技能目录（'))).toEqual([original]);
        expect(JSON.stringify(body.messages)).not.toMatch(/林见秋|人物连接到角色中|设计出人物小传/u);
      } else {
        expectBoundContentTools(body.tools);
        expect(original).toEqual({ role: 'user', content: '用户要求（原文）：\n' + (calls === 1 ? '角色中，设计出人物小传' : followup) });
        expect(JSON.stringify(body.messages)).toContain('应用已核对本轮写入目标和范围');
      }
      const content = askingIdentity ? '我是 Echo-8 的画布助手。' : JSON.stringify({ text: biography });
      const chunk = JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: ['data: ' + chunk, 'data: [DONE]', ''].join('\n\n') });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    await input.fill('建一个角色，一个人物，四个空白，空白群组，人物连接到角色中。');
    await input.press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 8 项操作');
    await expect(input).toHaveValue('');
    await expect(page.locator('.connection-path:not(.title-connection)')).toHaveCount(1);
    await expect(page.locator('.group-frame')).toHaveCount(1);
    expect(calls).toBe(0);
    await input.fill('角色中，设计出人物小传');
    await expect(ai.getByRole('button', { name: '发送给模型', exact: true })).toBeEnabled();
    await input.press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    const role = page.getByRole('article', { name: /文本节点：角色$/u });
    await expect(role).toContainText(biography);
    await expect(input).toHaveValue('');
    await expect(page.getByRole('article', { name: /文本节点：人物$/u })).not.toContainText(biography);
    expect(calls).toBe(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(role).not.toContainText(biography);
    await expect(page.locator('.connection-path:not(.title-connection)')).toHaveCount(1);
    await input.fill(followup);
    await expect(ai.getByRole('button', { name: '发送给模型', exact: true })).toBeEnabled();
    await input.press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    await expect(role).toContainText(biography);
    await expect(input).toHaveValue('');
    await input.fill('你是谁');
    await expect(ai.locator('.ai-composer')).not.toContainText('使用历史记忆');
    await expect(ai.getByRole('button', { name: '发送给模型', exact: true })).toBeEnabled();
    await input.press('Enter');
    await expect(ai.getByRole('status')).toContainText('回答完成');
    expect(calls).toBe(3);
  });
  test('creating a card with prose asks the model only for text and writes the locally bound card', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }>; tools?: unknown };
      expectBoundContentTools(body.tools);
      expect(JSON.stringify(body.messages)).toContain('不要调用画布工具或输出操作计划');
      const content = JSON.stringify({ texts: ['她总替别人修伞，却从不肯为自己遮雨。'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('创建一张人物卡，并写一段人物小传');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(page.getByRole('article', { name: /文本节点：人物卡$/u })).toContainText('她总替别人修伞');
    expect(calls).toBe(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：人物卡$/u })).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：人物卡$/u })).toContainText('她总替别人修伞');
  });
  test('reported counted grouping keeps outside cards separate and unpunctuated targets receive generated prose', async ({ page }) => {
    const calls: string[] = [];
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }>; tools?: unknown };
      expectBoundContentTools(body.tools);
      expect(JSON.stringify(body.messages)).toContain('应用已核对本轮写入目标和范围');
      const prompt = body.messages.at(-1)!.content;
      calls.push(prompt);
      const content = JSON.stringify({ text: prompt.includes('武器') ? '武器卡的示例正文。' : '架空势力的示例正文。' });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
    };
    await send('生成一张角色，一张人物，3张空白，1张武器，3张空白群组，武器连接到人物。');
    await expect(ai.getByRole('status')).toContainText('已直接完成 8 项');
    const frame = page.locator('.group-frame');
    await expect(frame).toHaveCount(1);
    const frameBox = (await frame.boundingBox())!;
    const card = (title: string) => page.getByRole('article', { name: new RegExp(`文本节点：${title}$`, 'u') });
    for (const title of ['人物', '角色', '武器']) {
      const box = (await card(title).boundingBox())!;
      expect(box.y + box.height).toBeLessThan(frameBox.y);
    }
    expect(calls).toEqual([]);
    await send('武器 里生成一把武器设计');
    await expect(card('武器')).toContainText('武器卡的示例正文。');
    await send('空白 1里生成势力设计');
    await expect(card('空白 1')).toContainText('架空势力的示例正文。');
    await expect(card('空白 2')).not.toContainText('示例正文');
    expect(calls).toHaveLength(2);
  });

  test('a delegated biography name is generated once and updates only the bound field on approval', async ({ page }) => {
    await seedCanvas(page, url, [{ title: '角色', body: '人物小传\n姓名：沈昭秋\n年龄：34岁' }, { title: '人物' }]);
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }>; tools?: unknown };
      expectBoundContentTools(body.tools);
      expect(JSON.stringify(body.messages)).toContain('要求修改时给出与原值不同的新值');
      expect(JSON.stringify(body.messages)).toContain('沈昭秋');
      const content = JSON.stringify({ texts: ['沈砚舟'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const input = ai.locator('.ai-composer textarea');
    await input.fill('修改人物小传内容，改个姓名');
    await ai.getByRole('button',{name:'发送给模型',exact:true}).click();
    const role = page.getByRole('article', { name: /文本节点：角色$/u });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByRole('button', { name: '应用整份计划' })).toBeVisible();
    await expect(role).toContainText('姓名：沈昭秋');
    await input.fill('你决定');
    await expect(ai.getByRole('button',{name:'发送给模型',exact:true})).toBeEnabled();
    await input.press('Enter');
    await expect(ai.getByRole('log')).toContainText('仍待确认');
    expect(calls).toBe(1);
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(role).toContainText('姓名：沈砚舟');
    await expect(role).toContainText('年龄：34岁');
    await expect(page.getByRole('article', { name: /文本节点：人物$/u })).not.toContainText('沈砚舟');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(role).toContainText('姓名：沈昭秋');
  });
  for (const verb of ['造', '建', '新建', '创建']) test(`reported card batch with ${verb} groups blanks and connects roles offline`, async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill(verb + '一张角色，一张人物，4张空白卡，空白卡群组，角色连接到人物。');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 8 项操作');
    const cards = page.getByRole('article', { name: /文本节点：(角色|人物|空白 [1-4])$/u });
    await expect(cards).toHaveCount(6);
    await expect(page.locator('.group-frame')).toHaveCount(1);
    await expect(page.locator('.connection-path:not(.title-connection)')).toHaveCount(1);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText('本轮 Token：输入 0 · 输出 0');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(cards).toHaveCount(0);
    await expect(page.locator('.group-frame')).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(cards).toHaveCount(6);
    await expect(page.locator('.group-frame')).toHaveCount(1);
  });
  test('numbered dashed connections and all-dashed shared junctions use zero cloud tokens', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string, expected: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(ai.getByRole('status')).toContainText(expected);
    };
    await send('造一张角色，一张人物，4张空白卡，空白卡群组，角色连接到人物。', '已直接完成 8 项操作');
    await send('空白 1、2、3、4虚线连接到人物', '已直接完成 4 项操作');
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(4);
    await send('所有虚线，添加一个中转点', '已为 4 条虚线添加 1 个共用中转点');
    await expect(page.locator('.connection-junction')).toHaveCount(1);
    await expect(page.locator('.connection-path:not(.title-connection)')).toHaveCount(1);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(3).fill('本轮 Token：输入 0 · 输出 0'));
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.locator('.connection-junction')).toHaveCount(0);
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(4);
  });

  test('preview-only layout and status follow-ups remain local through apply and undo', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string, expected: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(ai.getByRole('status')).toContainText(expected);
    };
    await send('创建一张排版甲卡，一张排版乙卡', '已直接完成 2 项操作');
    await send('选中排版甲卡和排版乙卡', '已选中 2 个节点');
    await send('这几张卡排一行，先别执行，给我看看方案', '已生成 2 项画布操作计划');
    const apply = control.getByRole('button', { name: '应用整份计划' });
    await expect(apply).toBeVisible();
    await send('刚才那批到底执行了吗', '回答完成');
    await expect(ai).toContainText('仍待确认');
    await apply.click();
    await expect(control).toContainText('已回读核对 2 项操作');
    await send('刚才那批到底执行了吗', '回答完成');
    await expect(ai).toContainText('这项画布操作已经完成');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await send('刚才那批到底执行了吗', '回答完成');
    await expect(ai).toContainText('这项画布操作已经撤销');
    await send('新建一个叫独立草稿的节点', '已直接完成 1 项操作');
    await send('再建一份', '已直接完成 1 项操作');
    await expect(page.getByRole('article', { name: /文本节点：独立草稿(?: 2)?$/u })).toHaveCount(2);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(8).fill('本轮 Token：输入 0 · 输出 0'));
  });
  test('native assistant actions work offline and reject a changed cut selection', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string, expected: string) => {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(ai.getByRole('status')).toContainText(expected);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    await send('创建一张甲卡，一张乙卡', '已直接完成 2 项操作');
    await send('在「甲卡」上添加标注：「保留原文」', '已添加标注');
    const marker = page.getByRole('button', { name: '双击打开注释：保留原文' });
    await expect(marker).toHaveCount(1);
    await send('选中乙卡', '已选中 1 个节点');
    await send('复制选中节点', '已复制 1 个选中项');
    await send('粘贴到画布', '已粘贴 1 个选中项');
    await send('撤销上一步', '已撤销上一项');
    await send('导航栏颜色改成 #314159', '已将导航栏颜色改为 #314159');
    await send('选中甲卡', '已选中 1 个节点');
    await send('剪切选中的卡片', '请在画布控制中确认');
    await send('选中乙卡', '已选中 1 个节点');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('alert')).toContainText('选区已变化');
    await expect(page.getByRole('article', { name: '文本节点：甲卡' })).toHaveCount(1);
    await expect(page.getByRole('article', { name: '文本节点：乙卡' })).toHaveCount(1);
    await control.getByRole('button', { name: '放弃', exact: true }).click();
    await send('剪切选中的卡片', '请在画布控制中确认');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(ai.getByRole('status')).toContainText('已剪切 1 个选中项到内部剪贴板');
    await expect(page.getByRole('article', { name: '文本节点：甲卡' })).toHaveCount(1);
    await expect(page.getByRole('article', { name: '文本节点：乙卡' })).toHaveCount(0);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(11).fill('本轮 Token：输入 0 · 输出 0'));
  });

  test('a distant chosen draft sends one exact version and keeps its first sentence', async ({ page }) => {
    const requests: Array<{ messages: Array<{ role: string; content: string }>; max_tokens: number }> = [];
    const firstSentence = '午夜的钟响了。';
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      requests.push(route.request().postDataJSON() as (typeof requests)[number]);
      const content = requests.length === 1 ? '第一版：\n雨水落进旧井。\n\n第二版：\n' + firstSentence + '她推开门。' :
        requests.length === 2 ? '已记下你选的版本。' : requests.length === 3 ? '这里是独立问题的回答。' : '她穿过空荡荡的花房。';
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string, expected: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(ai.getByText(expected, { exact: false }).last()).toBeVisible();
      await expect(ai.getByRole('status')).toContainText('回答完成');
    };
    await send('请为第二幕写两个开头。', '她推开门。');
    await send('第二个更好，先留着。', '已记下你选的版本。');
    await send('什么是第三人称限知？', '这里是独立问题的回答。');
    await send('把第二版压到 200 字，第一句别动', firstSentence + '她穿过空荡荡的花房。');
    expect(requests).toHaveLength(4);
    expect(JSON.stringify(requests[2])).not.toContain(firstSentence);
    const sent = JSON.stringify(requests[3]);
    expect(requests[3]!.max_tokens).toBeLessThan(600);
    expect(sent.split(firstSentence).length).toBe(2);
    expect(sent).not.toContain('雨水落进旧井');
    expect(sent).not.toContain('这里是独立问题的回答');
  });

  test('implicit card creation creates six cards, a group and five edges locally without duplicates on follow-up', async ({ page }) => {
    const original = '创建一张世界观，一张能力，四张空白，空白打组，能力连接世界观，四张空白连接能力用虚线。';
    let round = 0;
    await page.route('https://api.deepseek.com/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      round++;
      return route.abort();
    });
    await configure(page, url, 'deepseek', 'deepseek-flash', 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
    };
    const cards = page.getByRole('article', { name: /文本节点：(世界观|能力|空白 [1-4])$/u });
    await send(original);
    await expect(cards).toHaveCount(6);
    await openControl(page);
    await expect(control).toContainText('已回读核对 12 项操作');
    await expect(page.locator('.group-frame')).toHaveCount(1);
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(4);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(cards).toHaveCount(0);
    await expect(page.locator('.group-frame')).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(cards).toHaveCount(6);
    await send('还是没有');
    await expect(ai).toContainText('上次的 12 项操作已经在画布上应用');
    await expect(cards).toHaveCount(6);
    expect(round).toBe(0);
  });

  test('local language understanding creates both requested cards with zero model calls and chats in one request', async ({ page }) => {
    test.setTimeout(60000);
    let round = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      round++;
      const request=route.request().postDataJSON() as {tools?:Array<{function:{name:string}}>};
      expect(request.tools?.map(tool=>tool.function.name)??[]).not.toContain('begin_canvas_task');
      return route.fulfill({contentType:'text/event-stream',headers:{'access-control-allow-origin':'*'},body:`data: ${JSON.stringify({choices:[{delta:{content:'可以先讨论利弊，再决定是否调整。'}}]})}\n\ndata: [DONE]\n\n`});
    });
    await page.goto(url);
    await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
    await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('造一个角色卡，一个人物卡');
    await ai.locator('.ai-composer textarea').press('Enter');
    const cards=page.getByRole('article',{name:/文本节点：(人物卡|角色卡)$/u});
    await expect(cards).toHaveCount(2,{timeout:30000});
    await expect(ai.getByRole('status')).toContainText('已直接完成 2 项操作');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    expect(round).toBe(0);
    await page.getByRole('button',{name:'撤销',exact:true}).click();
    await expect(cards).toHaveCount(0);
    await page.getByRole('button',{name:'重做',exact:true}).click();
    await expect(cards).toHaveCount(2);
    await ai.locator('.ai-composer textarea').fill('选中角色卡和人物卡');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('已选中 2 个节点');
    await ai.locator('.ai-composer textarea').fill('把这两张都弄成蓝色');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 2 项操作');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    await ai.getByRole('button',{name:'关闭AI 助手'}).click();
    await configure(page,url,'openai',undefined,'direct',false);
    await ai.locator('.ai-composer textarea').fill('这些想法值得继续讨论');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('可以先讨论利弊，再决定是否调整。');
    expect(round).toBe(1);
    await expect(cards).toHaveCount(2);
  });

  test('only checked preview items are applied and verified offline', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const ask = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
    };
    for (const [index, title] of ['甲项', '乙项', '丙项'].entries()) {
      await ask(`新建一个叫${title}的节点`);
      await expect(ai.getByLabel('本轮 Token 用量')).toHaveCount(index + 1);
    }
    await ask('把甲项改成蓝色，然后把乙项改成蓝色，再把丙项改成蓝色');
    const review = control.getByRole('region', { name: '画布操作计划', exact: true }).first();
    await expect(review.getByRole('checkbox')).toHaveCount(3);
    await control.getByRole('button', { name: '取消全选', exact: true }).click();
    await review.getByRole('checkbox', { name: '修改文字对象 · 甲项' }).check();
    await review.getByRole('checkbox', { name: '修改文字对象 · 丙项' }).check();
    await control.getByRole('button', { name: '应用选中的 2 项' }).click();
    await expect(review).toContainText('已回读核对 2 项操作');
    await expect(review).toContainText('修改文字对象 · 甲项');
    await expect(review).toContainText('修改文字对象 · 丙项');
    await expect(review).not.toContainText('修改文字对象 · 乙项');
  });

  test('a typo in a relative layout request uses current named cards and an exact gap after earlier canvas turns', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const ask = async (prompt: string) => {
      const replies = ai.locator('.ai-chat-bubble.assistant:not(.ai-streaming-response)');
      const count = await replies.count();
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(replies).toHaveCount(count + 1);
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
    };
    for (const prompt of ['新建一张角色卡，叫人物卡', '新建一个叫武器卡的节点', '新建一个叫干扰卡的节点', '选中干扰卡']) {
      await ask(prompt);
      await expect(ai.getByRole('status')).toContainText(/已直接完成|已选中/u);
    }
    await ask('武器卡排列杂人物卡上方，中间空20PX');
    await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('修改文字对象 · 武器卡');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('已回读核对 1 项操作');
    const first = page.getByRole('article', { name: /文本节点：武器卡$/u });
    const second = page.getByRole('article', { name: /文本节点：人物卡$/u });
    const gap = async () => {
      const scale = await page.locator('.canvas-world').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
      const moving = (await first.boundingBox())!;
      const anchor = (await second.boundingBox())!;
      return (anchor.y - moving.y - moving.height) / scale;
    };
    // The renderer snaps both edges to device pixels. The geometry unit tests check exact world coordinates.
    await expect.poll(async () => Math.abs(await gap() - 20)).toBeLessThan(1.25);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ask('间距改成35');
    await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('修改文字对象 · 武器卡');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('已回读核对 1 项操作');
    await expect.poll(async () => Math.abs(await gap() - 35)).toBeLessThan(1.25);
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
  });

  test('DeepSeek writes a biography into a uniquely named blank card in one request', async ({ page }) => {
    const prompt = '在角色里设计一个人物小传';
    const text = '林渊在钟楼修表，始终留着父亲失踪那天停下的怀表。';
    let requests = 0;
    await page.route('https://api.deepseek.com/chat/completions', async route => {
      if (await fulfillGoalVerification(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests++;
      const request = route.request().postDataJSON() as { messages: Array<{ role: string; content: string }>; tools?: unknown[] };
      expectBoundContentTools(request.tools);
      expect(request.messages.some(message => message.role === 'tool')).toBe(false);
      expect(request.messages.at(-1)?.content).toContain(prompt);
      const delta = { content: JSON.stringify({ text }) };
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'deepseek', 'deepseek-flash', 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const composer = ai.locator('.ai-composer textarea');
    const role = page.getByRole('article', { name: /文本节点：角色$/u });
    const person = page.getByRole('article', { name: /文本节点：人物$/u });
    await composer.fill('建一张角色，一张人物，四张空白卡');
    await composer.press('Enter');
    await expect(role).toBeVisible();
    await expect(person).toBeVisible();
    await expect(ai.getByRole('status')).toContainText('已直接完成 6 项');
    expect(requests).toBe(0);
    await composer.fill(prompt);
    await composer.press('Enter');
    await expect(role).toContainText(text);
    await expect(person).not.toContainText(text);
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项');
    expect(requests).toBe(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(role).toBeVisible();
    await expect(role).not.toContainText(text);
  });

  test('a named nonempty card continues in one request and preserves its previous paragraphs', async ({ page }) => {
    const oldText = '旧设定：来自钟楼，武器原先由城北的铜匠保管。';
    const newText = '新设定：用钟楼铜片铸成。';
    const fixture = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '模型协议回归' }),
      JSON.stringify({ type: 'node', id: 'weapon', category: '资料', name: '武器卡', text: oldText }),
      JSON.stringify({ type: 'node', id: 'other', category: '资料', name: '角色卡', text: '另一张卡。' }), JSON.stringify({ type: 'end' })].join('\n');
    let requests = 0;
    await page.route('https://api.deepseek.com/chat/completions', async route => {
      if (await fulfillGoalVerification(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests++;
      const request = route.request().postDataJSON() as { tools?: unknown[]; messages: Array<{ role: string; content: string }> };
      expectBoundContentTools(request.tools);
      expect(request.messages.some(message => message.content.includes(oldText))).toBe(true);
      expect(request.messages.some(message => message.content.includes('另一张卡。'))).toBe(false);
      const delta = { content: JSON.stringify({ text: newText }) };
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({ name: '模型协议.e8', mimeType: 'text/plain', buffer: Buffer.from(fixture) });
    await configure(page, url, 'deepseek', 'deepseek-flash', 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('给武器卡续写一段它的来历');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const card = page.getByRole('article', { name: /文本节点：资料｜武器卡$/u });
    await expect(control).toContainText('1 项操作');
    await expect(card).not.toContainText(newText);
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control).toContainText('已回读核对 1 项操作');
    await expect(card).toContainText(oldText);
    await expect(card).toContainText(newText);
    expect(requests).toBe(1);
  });

  test('bound summaries, field batches and range rewrites each write through one request', async ({ page }) => {
    const book = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '已绑定写入回归' }),
      JSON.stringify({ type: 'node', id: 'a', category: '人物组', name: '甲卡', text: '甲住钟楼。\n动机：' }),
      JSON.stringify({ type: 'node', id: 'b', category: '人物组', name: '乙卡', text: '乙在修桥。' }),
      JSON.stringify({ type: 'node', id: 'c', category: '人物组', name: '丙卡', text: '丙守城门。\n动机：保卫家园' }),
      JSON.stringify({ type: 'node', id: 'out', category: '资料', name: '总览卡', text: '保留第一段。\n\n保留第三段前的原段。\n\n保留第三段。' }),
      JSON.stringify({ type: 'end' })].join('\n');
    const replies = [{ text: '三人各自守护不同地点。' }, { texts: ['追查钟声', '让乡亲过河'] }, { text: '第二段改写为简报。' }];
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const request = route.request().postDataJSON() as { tools?: unknown; messages: Array<{ content: string }> };
      expectBoundContentTools(request.tools);
      const evidence = request.messages.map(message => message.content).join('\n');
      if (requests === 0) for (const fact of ['甲住钟楼。', '乙在修桥。', '丙守城门。']) expect(evidence).toContain(fact);
      if (requests === 1) {
        expect(evidence).toContain('甲住钟楼。');
        expect(evidence).toContain('乙在修桥。');
        expect(evidence).not.toContain('丙守城门。');
      }
      const delta = { content: JSON.stringify(replies[requests++]) };
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({ name: '写入.e8', mimeType: 'text/plain', buffer: Buffer.from(book) });
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const output = page.getByRole('article', { name: /文本节点：资料｜总览卡$/u });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
    };
    const apply = async (count: number) => {
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText(`${count} 项操作`);
      await control.getByRole('button', { name: '应用整份计划' }).click();
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText(`已回读核对 ${count} 项操作`);
      await control.getByRole('button', { name: '关闭画布控制' }).click();
    };
    await send('选中甲卡、乙卡和丙卡');
    await expect(ai.getByRole('status')).toContainText('已选中 3 个节点');
    await send('总结这三张卡，把结果写进总览卡');
    await apply(1);
    expect(requests).toBe(1);
    await expect(output).toContainText('三人各自守护不同地点。');
    await expect(output).toContainText('保留第一段。');
    await send('给人物组里缺动机的卡补上动机');
    await apply(2);
    expect(requests).toBe(2);
    await expect(page.getByRole('article', { name: /文本节点：人物组｜甲卡$/u })).toContainText('追查钟声');
    await expect(page.getByRole('article', { name: /文本节点：人物组｜乙卡$/u })).toContainText('让乡亲过河');
    await expect(page.getByRole('article', { name: /文本节点：人物组｜丙卡$/u })).toContainText('保卫家园');
    await send('@画布操作 @[资料｜总览卡] 改写第2段，保留其他段落。');
    await apply(1);
    expect(requests).toBe(3);
    await expect(output).toContainText('第二段改写为简报。');
    await expect(output).toContainText('保留第三段。');
    await expect(output).not.toContainText('保留第三段前的原段。');
  });

  test('unresolved narrative requests use the current model and a clarification never produces partial writes', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls++;
      return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ actions: [], clarification: '请补充人物资料和创建方式。' }) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 30, completion_tokens: 10 } }, headers: { 'access-control-allow-origin': '*' } });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const before = await page.locator('.text-node-card').count();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('让画布里出现一位等待第十三声钟的修钟学徒，写好他的资料。');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText(/本地|补充|说明|不能可靠/u);
    await expect(page.locator('.text-node-card')).toHaveCount(before);
    expect(calls).toBe(1);
    // Include the main Agent and decomposition requests (10/10 each) even if selection stops for clarification.
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 50 · 输出 30');
  });

  test('a rejecting model endpoint cannot interfere with a complete local canvas command', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.fulfill({ status: 400, body: 'tools unsupported' }); });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill(LOCAL_MIXED_GRAPH);
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('已直接完成 6 项');
    await expect(page.locator('.group-frame')).toHaveCount(1);
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    expect(calls).toBe(0);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.locator('.group-frame')).toHaveCount(0);
  });

  test('missing descriptive targets stay local and an exact follow-up can rename the real card', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '倾听者', body: '站在钟楼下偷听消息。' }]);
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把钟楼下偷听的那张卡改名为聆听者');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai.getByRole('status')).toContainText('没有找到');
    await expect(page.getByRole('article', { name: /文本节点：倾听者$/u })).toHaveCount(1);
    await ai.locator('.ai-composer textarea').fill('把倾听者改名为聆听者');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control).toContainText('1 项操作');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(page.getByRole('article', { name: /文本节点：聆听者$/u })).toContainText('钟楼下偷听');
    expect(calls).toBe(0);
  });

  test('reported all-node layouts run offline without selection and log scope, counts and commit states', async ({ page }) => {
    const book = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '全画布排列验收' }),
      ...Array.from({ length: 6 }, (_, index) => JSON.stringify({ type: 'node', id: 'layout-' + index, category: '对象', name: '节点' + (index + 1), text: '' })),
      JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '全画布排列.e8', mimeType: 'text/plain', buffer: Buffer.from(book) });
    await expect(library).toHaveCount(0);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    for (const prompt of ['垂直排列所有节点', '@画布操作 宫格排列所有节点', '水平排列节点']) {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('7 项操作');
      await expect(ai.getByRole('status')).toContainText('应用整份计划');
      await control.getByRole('button', { name: '应用整份计划' }).click();
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('已应用');
      await expect(ai.getByRole('status')).toContainText('已在画布应用 7 项操作');
      await control.getByRole('button', { name: '关闭画布控制' }).click();
    }
    await ai.getByRole('button', { name: '打开实时操作日志', exact: true }).click();
    const log = page.getByRole('region', { name: '实时操作日志', exact: true });
    await expect(log).toContainText('本地执行规则');
    await expect(log).toContainText('命中 7 个对象');
    await expect(log).toContainText('更新节点 7 项');
    await expect(log).toContainText('修改已提交到画布，可撤销');
    await log.getByText('步骤与执行详情', { exact: true }).first().click();
    await expect(log).toContainText('提交修改');
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(3).fill('本轮 Token：输入 0 · 输出 0'));
  });

  test('reported character-card writing binds the actual node and puts generated content into its reviewed plan', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls += 1;
      const request = route.request().postDataJSON() as { messages: Array<{ role: string; content: string }> };
      if (request.messages.some(message => message.role === 'system' && message.content.includes('应用已核对本轮写入目标和范围'))) {
        const content = JSON.stringify({ text: '姓名：沈无咎\n任务：了结祖父最后一笔未还的愿。' });
        return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
          body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
      }
      const directory = request.messages.find(message => message.content.startsWith('<untrusted-canvas-objects>'))?.content ?? '';
      const nodes = (JSON.parse(/<untrusted-canvas-objects>\n(.+)\n<\/untrusted-canvas-objects>/u.exec(directory)![1]!) as { nodes: Array<{ id: string; title: string }> }).nodes;
      expect(nodes).toHaveLength(1);
      expect(nodes[0]!.title).toBe('资料｜角色卡');
      expect(request.messages.some(message => message.role === 'system' && message.content.includes('当前应用已经提供真实画布操作通道'))).toBe(true);
      const content = JSON.stringify(calls === 1 ? { version: 1, actions: [], answer: '我没有画布写入能力，请自行粘贴。' } :
        { version: 1, actions: [{ type: 'update-node', id: nodes[0]!.id, text: '姓名：沈无咎\n任务：了结祖父最后一笔未还的愿。' }] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    const book = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '角色卡写入验收' }),
      JSON.stringify({ type: 'node', id: 'role', category: '资料', name: '角色卡', text: '姓名：\n任务：' }),
      JSON.stringify({ type: 'node', id: 'other', category: '地点', name: '地图', text: '不改动地图正文' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '角色卡写入.e8', mimeType: 'text/plain', buffer: Buffer.from(book) });
    await expect(library).toHaveCount(0);
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    for (const prompt of ['在角色卡里设计人物', '@画布操作 在角色卡节点里，设计人物']) {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.locator('.ai-composer textarea').press('Enter');
      const control = page.getByRole('region', { name: '画布控制', exact: true });
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('资料｜角色卡');
      await control.getByRole('button', { name: '应用整份计划' }).click();
      await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('已应用');
      await control.getByRole('button', { name: '关闭画布控制' }).click();
    }
    await ai.locator('.ai-composer textarea').fill('在角色节点里，设计任务');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const candidates = control.getByRole('region', { name: '选择「角色节点」', exact: true });
    await expect(candidates.getByRole('button')).toHaveCount(1);
    expect(calls).toBe(2);
    await candidates.getByRole('button').click();
    await expect(control.getByRole('button', { name: '应用整份计划' })).toBeVisible();
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('region', { name: '画布操作计划' }).first()).toContainText('已应用');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    expect(calls).toBe(3);
    await ai.getByRole('button', { name: '关闭AI 助手', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：资料｜角色卡$/u })).toContainText('沈无咎');
    await expect(page.getByRole('article', { name: /文本节点：地点｜地图$/u })).toContainText('不改动地图正文');
  });

  test('creating a character card uses the canvas offline and respects review mode', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const card = page.getByRole('article', { name: /文本节点：角色卡$/u });
    const send = async (prompt: string) => {
      const composer = ai.locator('.ai-composer textarea');
      await composer.fill(prompt);
      await composer.press('Enter');
    };
    await send('创建一张角色卡');
    await expect(ai.getByRole('status')).toContainText('已直接完成 1 项操作');
    await expect(card).toContainText('姓名：');
    await expect(card).toContainText('人物关系：');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(card).toBeVisible();

    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('画布控制');
    await palette.getByRole('option', { name: /^画布控制/u }).click();
    await control.getByRole('combobox', { name: '画布生成方式' }).selectOption('review');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('帮我建一张人物卡，叫「沈砚」');
    await expect(ai.getByRole('status')).toContainText('应用整份计划');
    const named = page.getByRole('article', { name: /文本节点：沈砚$/u });
    await expect(named).toHaveCount(0);
    await expect(control).toContainText('新建文字节点 · 沈砚');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('button', { name: '应用整份计划' })).toHaveCount(0);
    await expect(control).toContainText('已应用');
  });

  test('real-time operation log distinguishes model wait, pending review, application and undo', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (route.request().postData()?.includes('private-model-failure-724')) {
        return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ error: { message: 'private-provider-error-724' } }) });
      }
      await held;
      const content = JSON.stringify({ texts: ['private-node-body-724'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const log = page.getByRole('region', { name: '实时操作日志', exact: true });
    const row = (label: string) => log.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) });
    try {
      await ai.locator('.ai-composer textarea').fill('新建一个叫日志测试节点的节点，并写一段关于 private-prompt-724 的正文');
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
      await ai.getByRole('button', { name: '打开实时操作日志', exact: true }).click();
      await expect(row('模型响应')).toContainText('等待模型响应');
      await expect(row('AI 生成')).toContainText('单次时限');
    } finally { release(); }
    const card = page.getByRole('article', { name: /文本节点：日志测试节点$/u });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(row('模型响应')).toContainText('响应延迟');
    await expect(row('AI 画布计划')).toContainText('待确认');
    await row('AI 画布计划').getByRole('button', { name: '查看同轮' }).click();
    await expect(row('准备 AI 上下文')).toBeVisible();
    await expect(row('模型响应')).toBeVisible();
    await log.getByRole('button', { name: '清除同轮筛选' }).click();
    await expect(card).toHaveCount(0);
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(row('AI 画布计划')).toContainText('已应用');
    await expect(row('提交 AI 画布修改')).toContainText('已应用');
    await expect(log).not.toContainText(/private-(?:node-body|prompt)-724/u);
    await expect(card).toBeVisible();
    await page.getByRole('button', { name: /^撤销/u }).click();
    await expect(row('撤销画布修改')).toContainText('已应用');
    await expect(card).toHaveCount(0);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await log.getByRole('combobox', { name: '筛选操作日志' }).selectOption('issues');
    await expect(row('AI 画布计划')).toHaveCount(0);
    await ai.locator('.ai-composer textarea').fill('新建一个测试节点，并写一段关于 private-model-failure-724 的正文');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(row('模型响应')).toContainText('失败');
    await expect(log).not.toContainText('private-provider-error-724');
  });

  test('natural character creation keeps the local title and requests only background prose', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const request = route.request().postDataJSON() as { tools?: unknown; messages: Array<{ content: string }> };
      expectBoundContentTools(request.tools);
      expect(JSON.stringify(request.messages)).toContain('不要调用画布工具或输出操作计划');
      const content = JSON.stringify({ texts: ['夜班测绘员。'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('创建一张角色卡，并为她写一段背景故事');
    await ai.locator('.ai-composer textarea').press('Enter');
    const card = page.getByRole('article', { name: /文本节点：角色卡$/u });
    await expect(card).toContainText('夜班测绘员。');
    expect(calls).toBe(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(card).toHaveCount(0);
  });

  test('mixed text and canvas operations show one preview and undo together', async ({ page }) => {
    await seedCanvas(page, url, [{ title: '混合甲' }, { title: '混合乙', body: '已有介绍。' }, { title: '混合丙' }]);
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      calls++;
      const request = route.request().postDataJSON() as { tools?: unknown; messages: Array<{ content: string }> };
      expectBoundContentTools(request.tools);
      expect(JSON.stringify(request.messages)).not.toMatch(/删除|混合丙|甲的新标题|已有介绍/u);
      const content = JSON.stringify({ texts: ['夜间巡查员。'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct', false);
    const assistant = page.getByRole('region', { name: 'AI 助手', exact: true });
    await assistant.locator('.ai-composer textarea').fill('把混合甲的标题改成「甲的新标题」，在混合乙里写一段介绍，把混合甲连到混合乙，最后删除混合丙');
    await assistant.locator('.ai-composer textarea').press('Enter');
    const canvas = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(canvas.getByText('4 项操作', { exact: true })).toBeVisible({ timeout: 12_000 });
    const a = page.getByRole('article', { name: '文本节点：甲的新标题', exact: true });
    const b = page.getByRole('article', { name: '文本节点：混合乙', exact: true });
    const c = page.getByRole('article', { name: '文本节点：混合丙', exact: true });
    await expect(c).toHaveCount(1);
    await canvas.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(a).toBeVisible();
    await expect(b).toContainText('夜间巡查员。');
    await expect(c).toHaveCount(0);
    expect(calls).toBe(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(c).toHaveCount(1);
    await expect(a).toHaveCount(0);
    await expect(b).not.toContainText('夜间巡查员。');
  });

  test('formal natural memory is reviewed and recorded offline', async ({ page }) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('记住主角年龄：29');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    const review = ai.getByRole('dialog', { name: '需要确认的上下文检查' });
    await expect(review).toContainText('@确认 主角年龄：29');
    await review.getByRole('button', { name: '确认并继续' }).click();
    await expect(ai).toContainText('已确认并记入当前对话。');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    await ai.locator('.ai-composer textarea').fill('我跟你的第一次对话是什么');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('记住主角年龄：29');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    for (const directive of ['@修改 主角年龄：29 -> 28', '@分支 梦境｜主角年龄：19', '@废弃 主角年龄：28']) {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(directive); await ai.locator('.ai-composer textarea').press('Enter');
      await review.getByRole('button', { name: '确认并继续' }).click();
      await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('已确认并记入当前对话。');
      await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    }
  });

  test('natural corrections reach later memory answers as complete versioned original evidence', async ({ page }) => {
    const sent: Array<{ messages: Array<{ content: string }> }> = [];
    await page.route('https://canvas-control.test/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      sent.push(route.request().postDataJSON());
      const wire = sent.at(-1)!.messages.map(message => message.content).join('\n');
      const recalling = wire.includes('主角的年纪是多少');
      if (recalling) {
        expect(wire).toContain('@确认 主角年龄：29');
        expect(wire).toContain('年龄修改为28');
        expect(wire).toContain('当前值：28');
      }
      const content = recalling ? '主角当前是28岁；原先29岁已被用户更正。[来源 1]' : '主角年龄已更新为28。';
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 10 } })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (text: string) => {
      await expect(ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true })).toBeVisible();
      await ai.locator('.ai-composer textarea').fill(text); await ai.locator('.ai-composer textarea').press('Enter');
    };
    await send('记住主角年龄：29');
    await ai.getByRole('dialog', { name: '需要确认的上下文检查' }).getByRole('button', { name: '确认并继续' }).click();
    await expect(ai).toContainText('已确认并记入当前对话。');
    await send('年龄修改为28');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('更新为28');
    await send('主角的年纪是多少');
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('主角当前是28岁');
    await ai.locator('.ai-chat-bubble.assistant').last().getByText('本轮原文回查', { exact: true }).click();
    await expect(ai.locator('.ai-chat-bubble.assistant').last()).toContainText('匹配范围内的记录已回读');
    expect(sent).toHaveLength(2);
  });

  test('named comparison sends both sources and saves the result only after confirmation', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls += 1;
      const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      if (calls === 1) {
        const wire = request.messages.map(message => message.content).join('\n');
        expect(wire).toContain('出生于渡口。');
        expect(wire).toContain('出生于港城。');
      }
      const content = '两稿的出生地不同。';
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await seedCanvas(page, url, [{ title: '初稿', body: '出生于渡口。' }, { title: '终稿', body: '出生于港城。' }]);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    await send('对比初稿和终稿，并把冲突整理成名为「人物冲突」的新节点');
    const card = page.getByRole('article', { name: '文本节点：人物冲突' });
    const review = ai.getByRole('dialog', { name: '新建结果节点确认' });
    await expect(review).toContainText('两稿的出生地不同。');
    await expect(card).toHaveCount(0);
    await review.getByRole('button', { name: '创建节点' }).click();
    await expect(card).toContainText('两稿的出生地不同。');
    expect(calls).toBe(1);
  });

  test('retrieval settings are governed, show honest versions and retain mode without a model connection', async ({ page }, info) => {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await openModelSettings(page);
    await page.getByRole('navigation', { name: '设置分类' }).getByRole('button', { name: '检索', exact: true }).click();
    const settings = page.getByRole('region', { name: '检索设置', exact: true });
    const mode = settings.getByRole('combobox', { name: '检索方式', exact: true });
    await expect(mode).toHaveValue('local');
    await mode.selectOption('keyword');
    await expect(settings).toContainText('本轮自动检索跳过语义模型');
    await settings.getByText('关键词索引版本与更新', { exact: true }).click();
    await settings.getByText('本地模型版本、优点与代价', { exact: true }).click();
    await expect(settings).toContainText('Xenova/bge-small-zh-v1.5');
    const model = settings.getByRole('combobox', { name: '本地语义模型' });
    await expect(model).toHaveValue('small');
    await expect(model.locator('option')).toHaveCount(4);
    await model.selectOption('base');
    await expect(settings).toContainText('Xenova/bge-base-zh-v1.5');
    await model.selectOption('large');
    await expect(settings).toContainText('Xenova/bge-large-zh-v1.5');
    await model.selectOption('small-en');
    await expect(settings).toContainText('Xenova/bge-small-en-v1.5');
    await model.selectOption('base');
    await model.selectOption('small');
    await expect(settings).toContainText('前五均命中 12/12');
    await settings.screenshot({ path: info.outputPath('retrieval-settings.png') });
    await settings.getByRole('button', { name: '关闭检索设置' }).click();
    await openModelSettings(page);
    await page.getByRole('navigation', { name: '设置分类' }).getByRole('button', { name: '检索', exact: true }).click();
    await expect(mode).toHaveValue('keyword');
    await mode.selectOption('cloud-fallback');
    await expect(settings).toContainText('云端连接仍需独立授权');
  });
  test('keyword canvas filters resolve and move the same local result set with zero model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', route => { calls++; return route.abort(); });
    await seedCanvas(page, url, [{ title: '渡口账本', body: '旧案记录。' }, { title: '无关测试', body: '晴天。' }]);
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await ai.locator('.ai-composer textarea').fill('把跟旧案有关、但还没归类的线索整理出来');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(control.getByRole('button', { name: '渡口账本', exact: true })).toBeVisible();
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ai.locator('.ai-composer textarea').fill('把它们移到右边');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(control).toContainText('修改文字对象 · 渡口账本');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    expect(calls).toBe(0);
  });

  test('a described paragraph is rewritten in place and a short follow-up uses the applied text', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls += 1;
      const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      if (calls >= 1) {
        const wire = request.messages.map(message => message.content).join('\n');
        expect(wire).toContain(calls === 1 ? '左腕有一道旧伤，阴天时会痛。' : '旧伤遇潮便痛。');
        expect(wire).not.toContain('远处绝不应发送');
        if (calls === 2) expect(wire).toContain('不要修改人物年龄');
      }
      const content = calls === 1 ? '旧伤遇潮便痛。' : '旧伤畏潮。';
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await seedCanvas(page, url, [{ title: '旧伤验收', body: '前文保留。\n\n左腕有一道旧伤，阴天时会痛。\n\n后文保留。' + '隔'.repeat(400) + '远处绝不应发送' }]);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    await send('把旧伤验收里写旧伤的那段缩短一点，保留我的口吻，不要修改人物年龄。');
    await expect(ai.getByRole('button', { name: '接受提案', exact: true })).toBeVisible();
    await send('替换进去');
    const card = page.getByRole('article', { name: /文本节点：旧伤验收$/u });
    await expect(card).toContainText('旧伤遇潮便痛。');
    await send('再短一点，保留我的口吻。');
    await ai.getByRole('button', { name: '接受提案', exact: true }).click();
    await expect(card).toContainText('旧伤畏潮。');
    await expect(card).toContainText('前文保留。');
    await expect(card).toContainText('后文保留。');
    expect(calls).toBe(2);
  });
  test('natural group follow-up, bulk presentation and background use local reviewed changes', async ({ page }) => {
    const body = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '分组与背景验收' }),
      ...['林渊', '旧枪', '记者'].map((name, index) => JSON.stringify({ type: 'node', id: `n${index}`, category: `分类${index}`, name, text: `保留原文${index}` })), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '分组与背景.e8', mimeType: 'text/plain', buffer: Buffer.from(body) });
    await expect(library).toHaveCount(0);
    for (const name of ['林渊', '旧枪', '记者']) {
      await expect(page.locator('.text-node-card header strong').filter({ hasText: name })).toHaveCount(1);
    }
    const titles = await page.locator('.text-node-card header strong').allTextContents();
    const first = titles.find(title => title.includes('林渊'))!, second = titles.find(title => title.includes('旧枪'))!, third = titles.find(title => title.includes('记者'))!;
    expect([first, second, third].every(Boolean)).toBe(true);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    const apply = async () => {
      await control.getByRole('button', { name: '应用整份计划' }).click();
      await expect(control.getByRole('button', { name: '应用整份计划' })).toHaveCount(0);
      await control.getByRole('button', { name: '关闭画布控制' }).click();
    };
    for (const category of ['分类0', '分类1', '分类2']) {
      await send(`解组${category}`);
      await expect(control).toContainText('1 项待应用');
      await apply();
    }
    await send('麻烦把林渊和旧枪组成一个群组，名为第一章线索');
    await expect(control).toContainText('新建群组 · 第一章线索');
    await apply();
    await send(`把${third}也加进去`);
    await expect(control).toContainText('修改群组 · 第一章线索');
    await apply();
    await send('把第一章线索里的节点切成文本框，标题改深蓝');
    await expect(control).toContainText('3 项待应用');
    await apply();
    await expect(page.getByRole('article', { name: /文本框：分类\d｜(?:林渊|旧枪|记者)$/u })).toHaveCount(3);
    await send('把背景色改成暖灰');
    await expect(control.getByLabel('画布背景预览')).toContainText('#b8afa4');
    await control.getByRole('button', { name: '应用背景', exact: true }).click();
    await expect(control.getByLabel('画布背景预览')).toHaveCount(0);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(7).fill('本轮 Token：输入 0 · 输出 0'));
  });
  test('flexible arrangement uses a local default gap without sending a title directory', async ({ page }) => {
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      requests += 1;
      const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const directory = body.messages.find(message => message.content.startsWith('<untrusted-canvas-objects>'))?.content ?? '';
      const nodes = (JSON.parse(/<untrusted-canvas-objects>\n(.+)\n<\/untrusted-canvas-objects>/u.exec(directory)![1]!) as { nodes: Array<{ id: string; title: string }> }).nodes;
      expect(nodes.map(node => node.title).sort()).toEqual(['人物｜林渊', '物件｜旧枪']);
      expect(JSON.stringify(body.messages)).not.toContain('不发送的地图正文');
      const content = JSON.stringify({ version: 1, actions: nodes.map((node, index) => ({ type: 'update-node', id: node.id, x: 400 + index * 440, y: 300 })) });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    const book = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '弹性画布模型' }),
      JSON.stringify({ type: 'node', id: 'hero', category: '人物', name: '林渊', text: '人物正文' }),
      JSON.stringify({ type: 'node', id: 'weapon', category: '物件', name: '旧枪', text: '物件正文' }),
      JSON.stringify({ type: 'node', id: 'map', category: '地点', name: '地图', text: '不发送的地图正文' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '弹性画布模型.e8', mimeType: 'text/plain', buffer: Buffer.from(book) });
    await expect(library).toHaveCount(0);
    await configure(page, url, 'openai', undefined, 'review', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('把林渊和旧枪摆整齐些，两张卡片之间留白');
    await ai.locator('.ai-composer textarea').press('Enter');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control).toContainText('2 项操作');
    await expect(control).toContainText('等待确认');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control).toContainText('已应用');
    expect(requests).toBe(0);
  });

  test('natural canvas follow-ups use a newly created node and clarify partial titles offline', async ({ page }) => {
    const body = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '连续画布操作' }),
      JSON.stringify({ type: 'node', id: 'map', category: '地点', name: '北城地图', text: '' }),
      JSON.stringify({ type: 'node', id: 'south', category: '地点', name: '南城地图', text: '' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '连续画布操作.e8', mimeType: 'text/plain', buffer: Buffer.from(body) });
    await expect(library).toHaveCount(0);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const status = ai.getByRole('status');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string) => {
      const composer = ai.locator('.ai-composer textarea');
      await composer.fill(prompt);
      await composer.press('Enter');
    };
    await send('建个文本框，就叫线索');
    await expect(status).toContainText('已直接完成 1 项');
    await expect(page.getByText('线索', { exact: true }).first()).toBeVisible();
    await send('给线索用虚线连线');
    await expect(status).toContainText('要把「线索」连到哪个节点');
    await send('再连到地图');
    const choices = control.getByRole('region', { name: '选择「地图」' });
    await expect(choices.getByRole('button')).toHaveCount(2);
    await expect(page.locator('.connection-path:not(.draft)')).toHaveCount(0);
    await choices.getByRole('button', { name: /北城地图/u }).click();
    await expect(control).toContainText('连接 · 线索 → 地点｜北城地图');
    await expect(control).toContainText('已应用');
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('把刚才创建的线索刷成墨绿');
    await expect(status).toContainText('应用整份计划');
    await expect(control).toContainText('#235347');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('button', { name: '应用整份计划' })).toHaveCount(0);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(4).fill('本轮 Token：输入 0 · 输出 0'));
  });

  test('natural named connection and follow-ups reuse the preview and work offline without a model', async ({ page }) => {
    const body = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '自然语言操作验收' }),
      JSON.stringify({ type: 'node', id: 'hero', category: '主角', name: '林渊', text: '年龄：29。' }),
      JSON.stringify({ type: 'node', id: 'weapon', category: '武器', name: '旧枪', text: '' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '自然语言操作.e8', mimeType: 'text/plain', buffer: Buffer.from(body) });
    await expect(library).toHaveCount(0);
    for (const name of ['林渊', '旧枪']) {
      await expect(page.locator('.text-node-card header strong').filter({ hasText: name })).toHaveCount(1);
    }
    const nodeTitles = await page.locator('.text-node-card header strong').allTextContents();
    const hero = nodeTitles.find(title => title.includes('林渊'))!;
    const weapon = nodeTitles.find(title => title.includes('旧枪'))!;
    expect(hero).toBeTruthy(); expect(weapon).toBeTruthy();
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const reviews = control.getByRole('region', { name: '画布操作计划', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    await page.context().setOffline(true);
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('画布控制');
    await palette.getByRole('option', { name: /^画布控制/u }).click();
    await control.getByRole('combobox', { name: '画布生成方式' }).selectOption('review');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('帮我找到林渊');
    await expect(ai).toContainText(`找到「${hero}」，已在画布定位。`);
    await send('帮我把旧枪连到林渊');
    await expect(reviews).toHaveCount(1);
    await expect(reviews.first()).toContainText(`连接 · ${weapon} → ${hero}`);
    await expect(reviews.first()).toContainText('线型 · 实线');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('用虚线');
    await expect(reviews).toHaveCount(1);
    await expect(reviews.first()).toContainText(`连接 · ${weapon} → ${hero}`);
    await expect(reviews.first()).toContainText('线型 · 虚线');
    await expect(page.locator('.connection-path:not(.draft)')).toHaveCount(0);
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await send('改回实线');
    await expect(reviews.first()).toContainText(`修改连线 · ${weapon} → ${hero}`);
    await expect(reviews.first()).toContainText('线型 · 实线');
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);
    await expect(page.locator('.connection-path:not(.draft)')).toHaveCount(1);
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText(Array(4).fill('本轮 Token：输入 0 · 输出 0'));
  });
  test('natural connecting draws offline from named endpoints and from selection, and undoes in one step', async ({ page }) => {
    const body = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '自然连线验收' }),
      JSON.stringify({ type: 'node', id: 'hero', category: '人物', name: '主角', text: '' }),
      JSON.stringify({ type: 'node', id: 'weapon', category: '物件', name: '武器', text: '' }),
      JSON.stringify({ type: 'node', id: 'map', category: '物件', name: '地图', text: '' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '自然连线.e8', mimeType: 'text/plain', buffer: Buffer.from(body) });
    await expect(library).toHaveCount(0);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await page.context().setOffline(true);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const status = ai.getByRole('status');
    const lines = page.locator('.connection-path:not(.draft)');
    const send = async (prompt: string) => {
      const composer = ai.locator('.ai-composer textarea');
      await composer.fill(prompt);
      await composer.press('Enter');
    };
    await send('把主角和武器连起来');
    await expect(status).toContainText('已连线 · 人物｜主角 → 物件｜武器（实线）');
    await expect(lines).toHaveCount(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(lines).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(lines).toHaveCount(1);
    await send('把武器和主角连起来');
    await expect(status).toContainText('人物｜主角 → 物件｜武器」已有实线');
    await expect(lines).toHaveCount(1);
    await send('连接不存在的节点和主角');
    await expect(status).toContainText('没有找到名为「不存在的节点」');
    await expect(lines).toHaveCount(1);
    await send('选中主角和地图');
    await expect(page.locator('.text-node-card.selected')).toHaveCount(2);
    await send('用虚线连线');
    await expect(status).toContainText('已连线 · 人物｜主角 → 物件｜地图（虚线）');
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await expect(lines).toHaveCount(2);
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
  });

  test('offline duplicate-name choices resume the requested direction and keep the chosen endpoint', async ({ page }) => {
    const body = [JSON.stringify({ type: 'manifest', kind: 'echo-8-ai-book', formatVersion: 1, title: '同名点选验收' }),
      JSON.stringify({ type: 'node', id: 'hero', category: '主角', name: '林渊', section: '人物', text: '现行版本。' }),
      JSON.stringify({ type: 'node', id: 'old-hero', category: '主角', name: '林渊 2', section: '废稿', text: '旧版。' }),
      JSON.stringify({ type: 'node', id: 'weapon', category: '武器', name: '旧枪', text: '' }), JSON.stringify({ type: 'end' })].join('\n');
    await page.goto(url);
    const library = page.getByRole('region', { name: 'Echo-8 书库' });
    await library.locator('input[type=file]').setInputFiles({ name: '同名点选.e8', mimeType: 'text/plain', buffer: Buffer.from(body) });
    await expect(library).toHaveCount(0);
    await waitForCanvasCommands(page);
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    await page.context().setOffline(true);
    await send('把武器｜旧枪和主角｜林渊用虚线连起来');
    const choices = control.getByRole('region', { name: '选择「主角｜林渊」' });
    await expect(choices.getByRole('button')).toHaveCount(2);
    await expect(page.locator('.connection-path:not(.draft)')).toHaveCount(0);
    await choices.getByRole('button', { name: /废稿/u }).click();
    await expect(choices).toHaveCount(0);
    const reviews = control.getByRole('region', { name: '画布操作计划', exact: true });
    await expect(reviews).toHaveCount(1);
    await expect(reviews).toContainText('已应用');
    await expect(reviews).toContainText(/连接 · 武器｜旧枪 → 主角｜林渊 2/u);
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText('本轮 Token：输入 0 · 输出 0');
  });
  test('a named canvas query finds the protagonist and a short follow-up changes the real weapon line without model calls', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls += 1;
      const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      const content = calls === 1 ? { version: 1, actions: [
        { type: 'create-node', ref: 'hero', title: '测试主角', text: '仅作原文的角色设定。' },
        { type: 'create-node', ref: 'weapon', title: '测试武器' },
        { type: 'create-connection', ref: 'insert', from: 'hero', to: 'weapon', line: 'solid' },
      ] } : { version: 1, actions: [], answer: '找到了测试主角。' };
      if (calls === 2) {
        const directory = request.messages.find(message => message.content.startsWith('<untrusted-canvas-objects>'))?.content ?? '';
        expect(directory).toContain('测试主角');
        expect(directory).not.toContain('仅作原文的角色设定');
      }
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(content) }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (prompt: string) => {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    };
    await send('@画布操作 创建一张「测试主角」，一张「测试武器」，「测试主角」连接到「测试武器」');
    await expect(ai.getByRole('status')).toContainText('已直接完成 3 项');
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await page.getByRole('article', { name: /文本节点：测试武器$/u }).click({ position: { x: 20, y: 70 } });
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await send('@画布操作 查找测试主角');
    await expect(ai.getByRole('log')).toContainText('找到「测试主角」');
    await send('@画布操作 插入是用虚线');
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control).toContainText('线型 · 虚线');
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    expect(calls).toBe(0);
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(0);
  });
  test('designing a protagonist fills the selected blank node directly and undo restores the blank node', async ({ page }) => {
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls += 1;
      const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
      expect(JSON.stringify(request.messages)).toContain('不要调用画布工具或输出操作计划');
      const content = { text: '林渊在夜里修表，害怕钟声。' };
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(content) }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    for (const prompt of ['@画布操作 新建一个叫待设计主角的节点', '@画布操作 设计主角']) {
      await ai.locator('.ai-composer textarea').fill(prompt);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
      await expect(ai.getByRole('status')).toContainText('已直接完成 1 项');
    }
    const node = page.getByRole('article', { name: /文本节点：待设计主角$/u });
    await expect(node).toContainText('林渊在夜里修表，害怕钟声。');
    await expect(page.getByRole('region', { name: '画布控制', exact: true })).toHaveCount(0);
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(node).toBeVisible();
    await expect(node).not.toContainText('林渊在夜里修表');
    expect(calls).toBe(1);
  });
  test('paragraph rewrite sends a bound range and applies only the replacement with one undo', async ({ page }) => {
    test.setTimeout(60_000);
    let calls = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      calls += 1;
      if (calls === 1) {
        const request = route.request().postDataJSON() as { messages: Array<{ content: string }> };
        const target = request.messages.find(message => message.content.startsWith('本轮正文目标'))?.content;
        expect(target).toContain('"start":8'); expect(target).toContain('"end":14');
        expect(request.messages.some(message => message.content.includes('第二段原文。'))).toBe(true);
      }
      const content = '第二段的新表达。';
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\ndata: [DONE]\n\n` });
    });
    await seedCanvas(page, url, [{ title: '段落目标', body: '第一段保留。\n\n第二段原文。\n\n第三段保留。' }]);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('@改写 @[段落目标] 修改第2段，保留其他段落。');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(ai.getByRole('combobox', { name: 'AI 提案写入方式' })).toHaveValue('replace', { timeout: 25_000 });
    await expect(ai.getByRole('combobox', { name: 'AI 提案写入方式' })).toContainText('替换已定位范围');
    await ai.getByRole('button', { name: '接受提案', exact: true }).click();
    const node = page.getByRole('article', { name: /文本节点：段落目标$/u });
    await expect(node).toContainText('第一段保留。'); await expect(node).toContainText('第二段的新表达。'); await expect(node).toContainText('第三段保留。');
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(node).toContainText('第二段原文。'); await expect(node).not.toContainText('第二段的新表达。');
    expect(calls).toBe(1);
  });
  test('native role follow-ups retain constraints and task totals separate new tasks from retries', async ({ page }) => {
    const requests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: requests.length === 1 ? '已保留人物限制。' : '他害怕钟声，不能复活。' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, prompt_cache_hit_tokens: 50, prompt_cache_miss_tokens: 50 } })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    const send = async (text: string, replies: number) => {
      await ai.locator('.ai-composer textarea').fill(text);
      await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
      await expect(ai.getByLabel('本轮 Token 用量')).toHaveCount(replies);
    };
    await send('主角林渊害怕钟声。禁止赋予复活能力。', 1);
    await send('他害怕什么？保留刚才的限制。', 2);
    expect(requests).toHaveLength(2);
    expect(requests[1]!.messages.some(message => message.role === 'assistant' && message.content === '已保留人物限制。')).toBe(true);
    expect(requests[1]!.messages.filter(message => message.content.includes('主角林渊害怕钟声。禁止赋予复活能力。'))).toHaveLength(1);
    const task = ai.getByLabel('任务累计 Token 用量', { exact: true });
    await task.locator(':scope > summary').click();
    await expect(task).toContainText('平台返回：输入 200 · 输出 40');
    await expect(task).toContainText('缓存命中 100');
    await ai.screenshot({ path: test.info().outputPath('task-usage-expanded.png') });
    await task.getByRole('button', { name: '新任务', exact: true }).click();
    await send('你好', 3);
    await expect(task).toContainText('平台返回：输入 100 · 输出 20');
    await task.getByRole('combobox', { name: '查看任务用量' }).selectOption({ label: '任务 1' });
    await expect(task).toContainText('平台返回：输入 200 · 输出 40');
  });
  test('explicit selected-node recolor makes no model call, remains reviewed and undoes normally', async ({ page }) => {
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests += 1;
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify({ version: 1, actions: [{ type: 'create-node', ref: 'hero', title: '本地改色目标', text: '原文必须保留。', color: '#a83d44' }] }) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\ndata: [DONE]\n\n` });
    });
    await seedCanvas(page, url, [{ title: '本地改色目标', body: '原文必须保留。', color: '#a83d44' }]);
    await configure(page, url, 'openai', undefined, 'direct', false);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('选中本地改色目标');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(ai.getByRole('status')).toContainText('已选中 1 个节点');
    await ai.locator('.ai-composer textarea').fill('@画布操作 把选中节点设为 #336699');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByText('1 项操作', { exact: true }).first()).toBeVisible();
    expect(requests).toBe(0);
    await expect(ai.getByLabel('本轮 Token 用量').last()).toHaveText('本轮 Token：输入 0 · 输出 0');
    await control.getByRole('button', { name: '应用整份计划', exact: true }).click();
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    const card = page.getByRole('article', { name: /文本节点：本地改色目标$/u });
    await expect(card.locator('header')).toHaveCSS('background-color', 'rgb(51, 102, 153)');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(card.locator('header')).toHaveCSS('background-color', 'rgb(32, 33, 36)');
    await expect(card).toContainText('原文必须保留。');
  });
  test('new objects generate directly by default and one undo reverses the whole generated batch', async ({ page }) => {
    await page.route('https://canvas-control.test/**', route => route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      : route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(plan) }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` }));
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill(LOCAL_MIXED_GRAPH);
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(ai.getByRole('status')).toContainText('已直接完成 6 项');
    await expect(page.getByRole('region', { name: '画布控制', exact: true })).toHaveCount(0);
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    const hero = page.getByRole('article', { name: /文本节点：主角｜林渊$/u });
    await expect(hero).toBeVisible();
    await expect(page.locator('.group-frame')).toHaveCount(1);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(hero).toHaveCount(0); await expect(page.locator('.group-frame')).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click(); await expect(hero).toBeVisible();
  });
  test('a 17-operation review scrolls inside a short viewport with apply always visible', async ({ page }, info) => {
    await page.route('https://canvas-control.test/**', route => route.abort());
    await configure(page, url);
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('创建17张长计划节点');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByText('17 项操作', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 900, height: 540 });
    const content = control.getByRole('region', { name: '画布控制内容', exact: true });
    await expect.poll(() => content.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    const apply = control.getByRole('button', { name: '应用整份计划', exact: true });
    const box = (await apply.boundingBox())!;
    expect(box.y).toBeGreaterThan(0); expect(box.y + box.height).toBeLessThanOrEqual(540);
    await content.hover(); await page.mouse.wheel(0, 900);
    await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await expect(apply).toBeVisible();
    await control.screenshot({ path: info.outputPath('long-review-fixed-actions.png') });
    await apply.click(); await expect(control.getByText('已应用', { exact: true })).toBeVisible();
  });
  test('Gemini 404 keeps the selected model and a deliberate model change makes retry use the new endpoint', async ({ page }) => {
    let requests = 0;
    await page.route('https://generativelanguage.googleapis.com/**', route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests += 1;
      if (route.request().url().includes('/gemini-2.5-flash:')) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: { error: { message: 'Model unavailable', status: 'NOT_FOUND' } } });
      expect(route.request().url()).toContain('/gemini-3.5-flash-lite:streamGenerateContent');
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '修钟学徒的介绍。' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, toolUsePromptTokenCount: 5, candidatesTokenCount: 40, thoughtsTokenCount: 10 } })}\n\n` });
    });
    await configure(page, url, 'gemini', 'gemini-2.5-flash');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('介绍一位修钟学徒。');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    await expect(ai).toContainText('HTTP 404');
    await expect(ai).toContainText('账号当前可用的模型');
    expect(requests).toBe(1);
    await openModelSettings(page);
    const provider = page.getByRole('region', { name: 'AI 模型连接与密钥', exact: true });
    await expect(provider.getByLabel('模型', { exact: true })).toHaveValue('gemini-2.5-flash');
    await provider.getByLabel('模型', { exact: true }).fill('gemini-3.5-flash-lite');
    await provider.getByRole('button', { name: '保存连接', exact: true }).click();
    await expect(provider.getByText('当前连接已就绪', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '关闭 AI 模型连接', exact: true }).click();
  await goToAssistantChat(page, ai);
    await ai.getByRole('button', { name: '重试上一次发送', exact: true }).click();
    await expect(ai.getByRole('log')).toContainText('修钟学徒的介绍。');
    expect(requests).toBe(2);
    const task = ai.getByLabel('任务累计 Token 用量', { exact: true });
    await task.locator(':scope > summary').click();
    await expect(task).toContainText('平台返回：输入 105 · 输出 50');
    await expect(task).toContainText('用量未知：输入 1 次 · 输出 1 次');
    await expect(task).toContainText('修正、续写及重试 1 次');
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText('本轮 Token：输入 105 · 输出 50');
  });
  test('a prose response containing canvas actions is rejected without a paid plan repair', async ({ page }) => {
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      requests++;
      const content = JSON.stringify({ texts: ['不应写入'], actions: [{ type: 'delete', ids: ['other'] }] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const before = await page.locator('.text-node-card').count();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('创建一张人物卡，并写一段小传');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('没有返回符合本轮写入范围的正文');
    await expect(page.locator('.text-node-card')).toHaveCount(before);
    expect(requests).toBe(1);
  });

  for (const failure of ['format', 'scope'] as const) test(`AI prose ${failure} failure releases its task and allows an explicit retry`, async ({ page }) => {
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      requests++;
      const content = JSON.stringify(requests === 1 ? (failure === 'format' ? { text: '错误字段' } : { texts: ['正文'], id: 'other' }) : { texts: ['重试后的正文'] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url, 'openai', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill('创建一张人物卡，并写一段小传');
    await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('没有返回符合本轮写入范围的正文');
    await ai.getByRole('button', { name: '重试上一次发送', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：人物卡$/u })).toContainText('重试后的正文');
    expect(requests).toBe(2);
  });
  test('AI node editing binds the selected object and refuses a review after the user edits it', async ({ page }) => {
    test.setTimeout(60_000);
    let requests = 0;
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requests++;
      const request = route.request().postDataJSON() as { tools?: unknown; messages: Array<{ content: string }> };
      expectBoundContentTools(request.tools);
      expect(request.messages.some(message => message.content.includes('AI 助手测试指南'))).toBe(true);
      const text = JSON.stringify({ text: 'AI 的旧计划正文' });
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
    });
    await seedCanvas(page, url, [{ title: 'AI 助手测试指南', body: '选中对象的原始测试正文', width: 420 }]);
    await configure(page, url, 'openai', undefined, 'review', false);
    const source = page.getByRole('article', { name: /文本节点：AI 助手测试指南$/u });
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await source.click({ position: { x: 20, y: 70 } });
    await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
    await ai.locator('.ai-composer textarea').fill('@画布操作 把选中节点的正文替换为简短说明。');
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control.getByText('1 项操作', { exact: true })).toBeVisible();
    expect(requests).toBe(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await source.focus(); await source.press('Enter');
    const editor = page.locator('.editor-writing-area').first();
    await editor.focus(); await editor.press('Control+End'); await page.keyboard.insertText('用户保留的最新编辑🧭');
    await page.getByRole('button', { name: '关闭编辑器', exact: true }).click();
    await openControl(page);
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByRole('alert')).toContainText('已经变化');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await source.focus(); await source.press('Enter');
    await expect(page.locator('.editor-writing-area').first()).toContainText('用户保留的最新编辑🧭');
    await expect(page.locator('.editor-writing-area').first()).not.toContainText('AI 的旧计划正文');
  });
  test('AI canvas control reviews a mixed plan, applies once, undoes, saves and reopens', async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
    let requestText = '';
    await page.route('https://canvas-control.test/**', async route => {
      if (await fulfillSemanticDecomposition(route)) return;
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      requestText = route.request().postData() ?? '';
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' },
        body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(plan) }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1234, completion_tokens: 56 } })}\n\ndata: [DONE]\n\n` });
    });
    await configure(page, url);
    const before = await page.locator('.text-node-card').count();
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.locator('.ai-composer textarea').fill(LOCAL_MIXED_GRAPH);
    await ai.getByRole('button', { name:/^(?:发送给模型|执行本地指令)$/u, exact: true }).click();
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await expect(control).toBeVisible();
    await expect(control.getByText('6 项操作', { exact: true })).toBeVisible();
    await expect(page.locator('.text-node-card')).toHaveCount(before);
    await expect(ai).not.toContainText('"create-node"');
    await expect(ai).toContainText('已生成 6 项画布操作计划');
    await expect(ai.getByLabel('本轮 Token 用量')).toHaveText('本轮 Token：输入 0 · 输出 0');
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ai.screenshot({ path: info.outputPath('token-footer.png') });
    expect(requestText).toBe('');
    await openControl(page);
    await control.screenshot({ path: info.outputPath('control-review.png') });
    await control.getByRole('button', { name: '应用整份计划' }).click();
    await expect(control.getByText('已应用', { exact: true })).toBeVisible();
    await expect(page.locator('.group-frame')).toHaveCount(1);
    await expect(page.locator('.connection-path.title-connection')).toHaveCount(1);
    await expect(page.locator('.connection-path:not(.title-connection):not(.draft)')).toHaveCount(1);
    await control.getByRole('button', { name: '关闭画布控制' }).click();
    await ai.getByRole('button', { name: '关闭AI 助手' }).click();
    await expect(page.getByRole('article', { name: /文本节点：主角｜林渊$/u }).locator('header')).toHaveCSS('background-color', 'rgb(168, 61, 68)');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：主角｜林渊$/u })).toHaveCount(0);
    await expect(page.locator('.group-frame')).toHaveCount(0);
    await page.getByRole('button', { name: '重做', exact: true }).click();
    await expect(page.getByRole('article', { name: /文本节点：主角｜林渊$/u })).toBeVisible();
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('另存本地副本');
    const downloadPromise = page.waitForEvent('download');
    await palette.getByRole('option', { name: /^另存本地副本/u }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.e8$/u);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const buffer = Buffer.concat(chunks);
    const project = await parseProject(new Blob([buffer]));
    expect(Object.keys(project.document.namespaces.groups)).toHaveLength(1);
    expect(Object.keys(project.document.namespaces.connections)).toHaveLength(2);
    const responseDetails = Object.values(project.document.namespaces.aiResponseDetails) as Array<{ usage?: { inputTokens: number; outputTokens: number } }>;
    expect(responseDetails.some(detail => detail.usage?.inputTokens === 0 && detail.usage.outputTokens === 0)).toBe(true);
    expect(JSON.stringify(project.document)).not.toContain('<untrusted-canvas-objects>');
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({ name: '画布控制结果.e8', mimeType: 'application/octet-stream', buffer });
    await expect(page.getByRole('article', { name: /文本节点：主角｜林渊$/u })).toBeVisible();
    await expect(page.locator('.group-frame')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

async function openControl(page: Page): Promise<void> {
  await page.getByRole('button', { name: '命令面板', exact: true }).click();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await palette.getByRole('textbox', { name: '搜索命令' }).fill('画布控制');
  await palette.getByRole('option', { name: /^画布控制/u }).click();
}

async function seedCanvas(page: Page, url: string, nodes: Array<{ title: string; body?: string; color?: string; width?: number }>, clean = false, connect = false): Promise<void> {
  const kernel = new ApplicationKernel([createTextNodePlugin(), ...(clean ? [createSelectionPlugin()] : []), ...(connect ? [createConnectionsPlugin()] : [])]);
  await kernel.start();
  if (clean) {
    const initial = await kernel.capabilities.request<Array<{id: string}>>('content.summaries@1');
    await kernel.router.dispatch('selection.set', { ids: initial.map(node => node.id) }, 'core.test');
    await kernel.router.dispatch('selection.delete', undefined, 'core.test');
  }
  const created: string[] = [];
  for (const [index, node] of nodes.entries()) created.push((await kernel.router.dispatch<{ id: string }>('node.create', { ...node, x: index * 440, y: 240 }, 'core.test')).id);
  if (connect) await kernel.router.dispatch('connection.create', { from: { nodeId: created[0], side: 'right' }, to: { nodeId: created[1], side: 'left' } }, 'core.test');
  const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  const book = await serializeProject(source);
  if (connect) await kernel.plugins.stop('connections');
  if (clean) await kernel.plugins.stop('selection');
  await kernel.plugins.stop('text-node');
  await page.goto(url);
  await page.getByRole('region', { name: 'Echo-8 书库' }).locator('input[type=file]').setInputFiles({
    name: '本地测试.e8', mimeType: 'application/octet-stream', buffer: Buffer.from(await book.arrayBuffer()),
  });
  await expect(page.getByRole('region', { name: 'Echo-8 书库' })).toHaveCount(0);
}

async function configure(page: Page, url: string, preset: 'openai' | 'gemini' | 'deepseek' = 'openai', model?: string, execution: 'direct' | 'review' = 'review', openCanvas = true): Promise<void> {
  if (openCanvas) {
    await page.goto(url);
    await page.getByRole('region', { name: 'Echo-8 书库' }).press('Escape');
  }
  await page.getByRole('button', { name: /^打开 AI 助手/u }).click();
  const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
  await openModelSettings(page);
  const provider = page.getByRole('region', { name: 'AI 模型连接与密钥', exact: true });
  await provider.getByRole('combobox', { name: '选择平台', exact: true }).selectOption(preset);
  if (model) await provider.getByLabel('模型', { exact: true }).fill(model);
  await provider.getByLabel('API KEY', { exact: true }).fill('test-key-not-real');
  await provider.getByText('自定义地址（可选）', { exact: true }).click();
  await provider.getByLabel('完整接口地址', { exact: true }).fill(preset === 'gemini' ? 'https://generativelanguage.googleapis.com' : preset === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://canvas-control.test/v1/chat/completions');
  await provider.getByRole('button', { name: '保存连接', exact: true }).click();
  await expect(provider.getByText('当前连接已就绪', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '关闭 AI 模型连接', exact: true }).click();
    await goToAssistantChat(page, ai);
  if (execution === 'review') {
    await page.getByRole('button', { name: '命令面板', exact: true }).click();
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('画布控制');
    await palette.getByRole('option', { name: /^画布控制/u }).click();
    const control = page.getByRole('region', { name: '画布控制', exact: true });
    await control.getByRole('combobox', { name: '画布生成方式', exact: true }).selectOption('review');
    await control.getByRole('button', { name: '关闭画布控制', exact: true }).click();
  }
}

import { expect, test, type Locator } from "@playwright/test";
import {readFile} from 'node:fs/promises';
import {readZip} from '../../src/services/zip-archive.ts';
import {skillExportArtifact} from '../../src/plugins/ai-assistant/skill-file-import.ts';
import {createStandardSkillBundle,updateSkillBody} from '../../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { openModelSettings } from './model-settings.ts';
import {unifiedSettingsScenario} from './unified-settings-scenario.ts';
import { assistantCardTitleScenario } from './assistant-card-title-scenario.ts';
import { automationSwitchScenario } from './automation-switch-scenario.ts';

export async function controlStyle(locator: Locator) {
  return locator.evaluate(element => {
    const style = getComputedStyle(element);
    return { fontFamily: style.fontFamily, fontSize: style.fontSize, lineHeight: style.lineHeight,
      radius: style.borderRadius, height: element.getBoundingClientRect().height };
  });
}

export function agentOptionsScenario(url:string){
unifiedSettingsScenario(url);
assistantCardTitleScenario(url);
automationSwitchScenario(url);
test('existing skill files remain visible in the standard directory without individual tool checkboxes',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
  await expect(settings.getByRole('switch',{name:'自动操作与交接'})).not.toBeChecked();
  await expect(settings.getByLabel('搜索角色与技能')).toBeVisible();await expect(settings.getByText('查找角色与技能',{exact:true})).toHaveCount(0);
  await expect(settings.getByLabel('任务处理强度')).toBeVisible();
  await expect(settings.locator('summary').filter({hasText:'画布连接'})).toHaveText('画布连接 · 上游 0 · 资料 0 · 成果 0 · 下游 0');
  for(const name of ['协作经理','大纲']){
    await settings.getByRole('button',{name:'修改 '+name,exact:true}).click();const editor=page.getByRole('dialog',{name:'编辑技能',exact:true});
    for(const section of ['SKILL.md','references/workflow.md','references/output.md','references/examples.md','references/gotchas.md'])await expect(editor.getByRole('button',{name:section,exact:true})).toBeVisible();
    for(const directory of ['references/','scripts/','assets/'])await expect(editor.getByRole('navigation',{name:'技能文件目录'}).getByText(directory,{exact:true})).toBeVisible();
    await expect(editor.getByRole('checkbox')).toHaveCount(0);await editor.getByRole('button',{name:'references/workflow.md',exact:true}).click();await expect(editor.getByRole('textbox',{name:'文件内容',exact:true})).not.toBeEmpty();
    await editor.getByRole('button',{name:'返回助手设置',exact:true}).click();
    await expect(settings.getByText('技能草稿已保留',{exact:true})).toHaveCount(0);await expect(settings.locator('details').filter({hasText:'技能兼容检查'})).toHaveCount(0);
  }
  await settings.screenshot({path:info.outputPath('v2-unified-skills.png')});
  await settings.getByRole('button',{name:'执行过程',exact:true}).click();await expect(settings.locator('.ai-context-inspector')).toBeHidden();
  await expect(settings.getByText('实际发送内容',{exact:true})).toHaveCount(0);await expect(settings.getByText('成果修订目录',{exact:true})).toHaveCount(0);await expect(settings.getByText('流程模板',{exact:true})).toHaveCount(0);
  await settings.screenshot({path:info.outputPath('settings-before-first-run.png')});
});
test('skill selection preserves memory-owned titles and the settings icon reflects general, selected and open states',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
  const panel=page.getByRole('region',{name:'AI 助手',exact:true}),button=panel.getByRole('button',{name:'助手设置',exact:true}),title=panel.locator('.floating-panel-title small'),original=await title.innerText();
  await expect(button.locator('[data-icon=book-open]')).toHaveCount(1);await expect(panel.getByRole('button',{name:'加入协作画布',exact:true}).locator('[data-icon=panel-plus]')).toHaveCount(1);
  await expect(button).toHaveAttribute('aria-pressed','false');const idle=await button.evaluate(element=>getComputedStyle(element).color),ink=await panel.evaluate(element=>getComputedStyle(element).color);expect(idle).not.toBe(ink);
  await button.click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await expect(button).toHaveAttribute('aria-expanded','true');await expect(button).toHaveCSS('color',ink);expect(await button.evaluate(element=>getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await expect(settings.getByLabel('助手名称',{exact:true})).toHaveCount(0);await settings.locator('summary').filter({hasText:'画布连接'}).click();await expect(settings.getByRole('region',{name:'已连接的输入输出',exact:true})).toContainText('尚未连接输入');
  await settings.getByRole('checkbox',{name:'协作经理',exact:true}).check();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await expect(title).toHaveText(original);await expect(button).toHaveAttribute('aria-pressed','true');await expect(button).toHaveCSS('color',ink);expect(await button.evaluate(element=>getComputedStyle(element).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await button.click();await settings.getByRole('checkbox',{name:'协作经理',exact:true}).uncheck();await settings.getByRole('checkbox',{name:'正文',exact:true}).check();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await expect(title).toHaveText(original);
  await button.click();await settings.getByRole('checkbox',{name:'正文',exact:true}).uncheck();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await expect(title).toHaveText(original);await expect(button).toHaveAttribute('aria-pressed','false');await expect(button).toHaveAttribute('aria-expanded','false');await expect(button).toHaveCSS('color',idle);await expect(button).toHaveAttribute('aria-description','通用助手');await expect(panel.getByText('协作进度',{exact:true})).toHaveCount(0);
  await panel.screenshot({path:info.outputPath('general-assistant-skill-icon.png')});
});
test('bundle editing preserves drafts and imported originals and fits light, narrow and dark views',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();const panel=page.getByRole('region',{name:'AI 助手',exact:true});const base=await controlStyle(panel.locator('.ai-model-selector select'));
  await panel.getByRole('button',{name:'助手设置',exact:true}).click();const options=page.getByRole('dialog',{name:'助手设置',exact:true});const select=options.getByLabel('任务处理强度');const style=await controlStyle(select);expect(style.fontFamily).toBe(base.fontFamily);expect(style.radius).toBe(base.radius);expect(style.height).toBe(34);await select.selectOption('deep');
  await options.getByLabel('技能文件上传').setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from('---\nname: ui-skill\ndescription: 核对布局与原文。\nmodel: foreign-model\n---\n先查证，再执行。')});await expect(options.getByRole('button',{name:'修改 ui-skill',exact:true})).toBeVisible();await expect(select).toHaveValue('deep');
  await options.getByRole('button',{name:'修改 ui-skill',exact:true}).click();const editor=page.getByRole('dialog',{name:'编辑技能',exact:true});await expect(editor.getByRole('textbox',{name:'技能规则',exact:true})).toHaveValue(/^先查证，再执行。\n?$/u);
  const rules=editor.getByRole('textbox',{name:'技能规则',exact:true});await rules.fill('草稿 RULE-UI-684：动作必须落地。');await editor.getByRole('button',{name:'返回助手设置',exact:true}).click();await options.getByRole('button',{name:'修改 ui-skill',exact:true}).click();await expect(rules).toHaveValue('草稿 RULE-UI-684：动作必须落地。');await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();
  await options.screenshot({path:info.outputPath('v2-settings-light.png')});await page.setViewportSize({width:390,height:640});await expect.poll(()=>options.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);await expect(options.getByRole('button',{name:'保存助手设置'})).toBeInViewport();await options.screenshot({path:info.outputPath('v2-settings-narrow.png')});
  await options.getByRole('button',{name:'修改 ui-skill',exact:true}).click();await expect.poll(()=>editor.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);await expect(editor.getByRole('button',{name:'保存技能规则'})).toBeInViewport();await editor.screenshot({path:info.outputPath('v2-editor-narrow.png')});await editor.getByRole('button',{name:'返回助手设置',exact:true}).click();await options.getByRole('switch',{name:'自动操作与交接'}).click();await options.getByRole('button',{name:'保存助手设置',exact:true}).click();
  await page.setViewportSize({width:1280,height:900});await page.getByRole('button',{name:'命令面板',exact:true}).click();const palette=page.getByRole('dialog',{name:'命令面板'});await palette.getByRole('textbox',{name:'搜索命令'}).fill('打开全局颜色设置');await palette.getByRole('option',{name:/^打开全局颜色设置/u}).click();await page.getByRole('button',{name:/^B 暗调/u}).click();await page.getByRole('button',{name:'关闭全局颜色设置',exact:true}).click();await panel.getByRole('button',{name:'助手设置',exact:true}).click();await expect(select).toHaveCSS('color','rgb(255, 255, 255)');await options.screenshot({path:info.outputPath('v2-settings-dark.png')});
});

test('a user creates and edits natural-language roles, then its custom automation tools create and run a real canvas workflow',async({page},info)=>{
  test.setTimeout(60000);
  let managerCalls=0,workerCalls=0;
  await page.route('https://role-authoring.test/**',async route=>{
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
    const request=route.request().postDataJSON(),headers={'access-control-allow-origin':'*'};
    if(request.messages.some((message:{content:string|null})=>message.content?.startsWith('输入文字及可选记忆参考（数据）：'))){workerCalls++;return route.fulfill({headers,json:{choices:[{message:{role:'assistant',content:'ROLE-RESULT-842：自定义角色分发的任务已经生成普通文字成果。'},finish_reason:'stop'}],usage:{prompt_tokens:40,completion_tokens:20}}});}
    managerCalls++;
    expect(request.tools.some((tool:{function:{name:string}})=>tool.function.name==='plan_collaboration')).toBe(true);
    expect(request.messages.some((message:{content:string|null})=>message.content?.startsWith('用户明确选用的技能 collaboration-manager'))).toBe(false);
    let name:string,args:unknown;
    if(managerCalls===1){name='read_collaboration';args={};}
    else if(managerCalls===2){name='create_collaboration_inputs';args={nodes:[{title:'自定义角色任务',body:'按用户要求整理资料，保留已确定事实。'}]};}
    else if(managerCalls===3){
      const inputs=JSON.parse(request.messages.findLast((message:{role:string;content:string})=>message.role==='tool'&&message.content.includes('"sources"')).content).result.sources;
      const snapshot=JSON.parse(request.messages.find((message:{role:string;content:string})=>message.role==='tool'&&message.content.includes('"graph"')).content).result;
      name='plan_collaboration';args={version:1,expectedRevision:snapshot.graph.revision,concurrency:2,tasks:[{ref:'worker',name:'资料整理助手',instruction:'整理输入资料，生成完整成果。',upstreamRefs:[],inputNodeIds:inputs.map((source:{id:string})=>source.id),memorySourceIds:[],outputTitles:['自定义整理成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}]};
    }else if(managerCalls===4){name='control_collaboration';args={action:'start'};}
    else return route.fulfill({status:500,body:'Unexpected extra manager request'});
    return route.fulfill({headers,json:{choices:[{message:{role:'assistant',content:'',tool_calls:[{id:'role-call-'+managerCalls,type:'function',function:{name,arguments:JSON.stringify(args)}}]},finish_reason:'tool_calls'}],usage:{prompt_tokens:40,completion_tokens:20}}});
  });
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
  const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();
  const options=page.getByRole('dialog',{name:'助手设置',exact:true});await options.getByRole('button',{name:'新建角色或技能',exact:true}).click();const creator=page.getByRole('dialog',{name:'编辑技能',exact:true});
  await creator.getByRole('textbox',{name:'技能名称',exact:true}).fill('小说监制');
  await creator.getByRole('textbox',{name:'职责与用途',exact:true}).fill('把我的要求安排成协作任务，整理资料后生成文字成果。');
  expect(await creator.getByRole('textbox',{name:'技能规则',exact:true}).inputValue()).not.toMatch(/sequence|upstreamRefs|create_collaboration_inputs/u);
  await creator.getByRole('button',{name:'保存技能规则',exact:true}).click();await expect(options.getByRole('checkbox',{name:'小说监制',exact:true})).toBeChecked();await expect(options.getByRole('checkbox',{name:'协作经理',exact:true})).not.toBeChecked();
  await options.getByRole('button',{name:'小说监制',exact:true}).dblclick();let editor=page.getByRole('dialog',{name:'编辑技能',exact:true});
  const method=await editor.getByRole('textbox',{name:'技能规则',exact:true}).inputValue();await editor.getByRole('textbox',{name:'技能规则',exact:true}).fill(method+'\nROLE-WORK-842：保留原文人物名称。');
  await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();await options.getByRole('button',{name:'小说监制',exact:true}).dblclick();editor=page.getByRole('dialog',{name:'编辑技能',exact:true});await expect(editor.getByRole('textbox',{name:'技能规则',exact:true})).toContainText('ROLE-WORK-842');
  await page.setViewportSize({width:390,height:640});await expect.poll(()=>editor.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);await expect(editor.getByRole('button',{name:'保存技能规则',exact:true})).toBeInViewport();await editor.screenshot({path:info.outputPath('natural-role-narrow.png')});await page.setViewportSize({width:1280,height:900});
  await expect(editor.getByRole('button',{name:'复制为新角色',exact:true})).toHaveCount(0);await editor.getByRole('button',{name:'返回助手设置',exact:true}).click();await options.getByRole('button',{name:'新建角色或技能',exact:true}).click();
  await creator.getByRole('textbox',{name:'技能名称',exact:true}).fill('资料核对');await creator.getByRole('textbox',{name:'职责与用途',exact:true}).fill('读取资料并核对事实');await creator.getByRole('textbox',{name:'技能规则',exact:true}).fill('读取已连接的资料，核对人物和物品是否一致。');
  await creator.getByRole('button',{name:'保存技能规则',exact:true}).click();await expect(options.getByRole('checkbox',{name:'资料核对',exact:true})).toBeChecked();
  await options.getByRole('button',{name:'保存助手设置',exact:true}).click();
  await panel.getByRole('button',{name:'助手设置',exact:true}).click();await options.getByRole('switch',{name:'自动操作与交接'}).click();await options.getByRole('button',{name:'关闭助手设置',exact:true}).click();
  await openModelSettings(page);const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://role-authoring.test/v1/chat/completions');await provider.getByRole('button',{name:'保存连接',exact:true}).click();await expect(provider.getByText('当前连接已就绪',{exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();
  await panel.locator('.ai-composer textarea').fill('把我的要求创建为输入，建立一个资料整理助手并执行，生成文字成果。');await panel.locator('.ai-composer textarea').press('Enter');
  await expect(panel.locator('.ai-chat-bubble.assistant').last()).toContainText('已提交后台协作执行');await expect(page.getByTestId('ai-collaboration-card').getByRole('status')).toContainText('已完成');expect(managerCalls).toBe(4);expect(workerCalls).toBe(1);
  await expect(page.getByRole('article',{name:'文本节点：自定义整理成果',exact:true})).toContainText('ROLE-RESULT-842');
  await panel.getByRole('button',{name:'助手设置',exact:true}).click();await options.getByRole('button',{name:'资料核对',exact:true}).dblclick();editor=page.getByRole('dialog',{name:'编辑技能',exact:true});await expect(editor.getByRole('checkbox')).toHaveCount(0);
});


test('standard file editing retains imported resources, source edits, drafts and byte-exact export without creation controls',async({page},info)=>{
  test.setTimeout(60000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const bundle=createStandardSkillBundle('file-tree-demo','文件树示例','保留现有规则和资料');
  bundle.markdown=updateSkillBody(bundle.markdown,'# Rules\nTREE_RULE_541\nRead [guide](references/guide.md).');
  bundle.files=[{path:'references/guide.md',text:'REF_TREE_541'},{path:'scripts/check.js',text:'globalThis.__skillScriptExecuted = true;'},{path:'assets/icon.bin',text:'AAEC/w==',encoding:'base64'},{path:'assets/remove.txt',text:'temporary'}];
  const artifact=skillExportArtifact([{filename:'file-tree-demo',...bundle}]);
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
  const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();
  const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
  await settings.getByLabel('技能文件上传').setInputFiles({name:artifact.filename,mimeType:'application/zip',buffer:Buffer.from(await artifact.blob.arrayBuffer())});
  await settings.getByRole('button',{name:'修改 文件树示例',exact:true}).click();
  const editor=page.getByRole('dialog',{name:'编辑技能',exact:true}),tree=editor.getByRole('navigation',{name:'技能文件目录'}),rules=editor.getByLabel('技能规则',{exact:true});
  await expect(editor.getByRole('button',{name:'新建文件',exact:true})).toHaveCount(0);await expect(editor.getByRole('button',{name:'上传文件',exact:true})).toHaveCount(0);
  await expect(editor.getByLabel('上传目录',{exact:true})).toHaveCount(0);await expect(editor.getByLabel('技能附件上传')).toHaveCount(0);
  for(const directory of ['references/','scripts/','assets/'])await expect(tree.getByText(directory,{exact:true})).toBeVisible();
  await tree.getByRole('button',{name:'references/guide.md',exact:true}).click();await editor.getByLabel('文件内容',{exact:true}).fill('REF_TREE_541_EDITED');
  await editor.getByText('文件操作',{exact:true}).click();await editor.getByLabel('包内文件路径').fill('references/renamed.md');
  await editor.getByRole('button',{name:'重命名文件',exact:true}).click();await expect(tree.getByRole('button',{name:'references/renamed.md',exact:true})).toBeVisible();
  await tree.getByRole('button',{name:'SKILL.md',exact:true}).click();await expect(rules).toContainText('(references/renamed.md)');
  await editor.getByRole('button',{name:'源文件',exact:true}).click();const source=editor.getByLabel('SKILL.md 源文件');
  await source.fill((await source.inputValue()).replace('description:','vendor-extra: {retained: true}\ndescription:'));
  await editor.getByRole('button',{name:'表单编辑',exact:true}).click();await expect(rules).toContainText('TREE_RULE_541');
  await tree.getByRole('button',{name:'scripts/check.js',exact:true}).click();await expect(editor).toContainText('外部 JS、Python 和 Shell 脚本不会执行');
  expect(await page.evaluate(()=>(globalThis as typeof globalThis & {__skillScriptExecuted?:boolean}).__skillScriptExecuted)).toBeUndefined();
  await tree.getByRole('button',{name:'assets/icon.bin',exact:true}).click();await expect(editor).toContainText('二进制附件已保留');
  await tree.getByRole('button',{name:'assets/remove.txt',exact:true}).click();await editor.getByText('文件操作',{exact:true}).click();
  await editor.getByRole('button',{name:'删除文件',exact:true}).click();await expect(tree.getByRole('button',{name:'assets/remove.txt',exact:true})).toHaveCount(0);
  await editor.getByRole('button',{name:'返回助手设置',exact:true}).click();await settings.getByRole('button',{name:'修改 文件树示例',exact:true}).click();
  await expect(rules).toContainText('TREE_RULE_541');await tree.getByRole('button',{name:'references/renamed.md',exact:true}).click();
  await expect(editor.getByLabel('文件内容',{exact:true})).toHaveValue('REF_TREE_541_EDITED');
  await editor.screenshot({path:info.outputPath('skill-file-tree-desktop.png')});
  await page.setViewportSize({width:390,height:640});await expect.poll(()=>editor.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);
  expect((await tree.boundingBox())!.height).toBeGreaterThanOrEqual(160);await expect(editor.getByRole('button',{name:'保存技能规则',exact:true})).toBeInViewport();
  await editor.screenshot({path:info.outputPath('skill-file-tree-narrow.png')});await page.setViewportSize({width:1280,height:900});
  await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();await settings.getByRole('checkbox',{name:'文件树示例',exact:true}).check();
  const downloading=page.waitForEvent('download');await settings.getByRole('button',{name:'导出所选技能',exact:true}).click();const download=await downloading;
  const archive=await readZip(new Blob([new Uint8Array(await readFile((await download.path())!))]));
  expect(archive.map(entry=>entry.path).sort()).toEqual(['file-tree-demo/SKILL.md','file-tree-demo/assets/icon.bin','file-tree-demo/references/renamed.md','file-tree-demo/scripts/check.js'].sort());
  expect([...archive.find(entry=>entry.path.endsWith('/icon.bin'))!.data]).toEqual([0,1,2,255]);
  expect(new TextDecoder().decode(archive.find(entry=>entry.path.endsWith('/renamed.md'))!.data)).toBe('REF_TREE_541_EDITED');
  const markdown=new TextDecoder().decode(archive.find(entry=>entry.path.endsWith('/SKILL.md'))!.data);expect(markdown).toContain('vendor-extra:');expect(markdown).toContain('(references/renamed.md)');
  await settings.getByRole('button',{name:'关闭助手设置',exact:true}).click();await page.reload();await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
  await page.getByRole('button',{name:/^打开 AI 助手/u}).click();await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'助手设置',exact:true}).click();
  await settings.getByRole('button',{name:'修改 文件树示例',exact:true}).click();await expect(rules).toContainText('TREE_RULE_541');
  await expect(tree.getByRole('button',{name:'scripts/check.js',exact:true})).toBeVisible();expect(errors).toEqual([]);
});

test('the unified template keeps empty folders and saves a single entry without file creation or upload controls',async({page},info)=>{
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).press('Escape');await page.getByRole('button',{name:/^打开 AI 助手/u}).click();
  await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'助手设置',exact:true}).click();
  const settings=page.getByRole('dialog',{name:'助手设置',exact:true});await settings.getByRole('button',{name:'新建角色或技能',exact:true}).click();
  const editor=page.getByRole('dialog',{name:'编辑技能',exact:true}),tree=editor.getByRole('navigation',{name:'技能文件目录'});
  const expectTemplate=async()=>{await expect(tree.getByRole('button',{name:'SKILL.md',exact:true})).toBeVisible();for(const directory of ['references/','scripts/','assets/'])await expect(tree.getByText(directory,{exact:true})).toBeVisible();};
  await expectTemplate();await expect(tree.getByText('暂无文件',{exact:true})).toHaveCount(3);
  await expect(editor.getByRole('button',{name:'新建文件',exact:true})).toHaveCount(0);await expect(editor.getByRole('button',{name:'上传文件',exact:true})).toHaveCount(0);
  await expect(editor.getByLabel('上传目录',{exact:true})).toHaveCount(0);await expect(editor.getByLabel('技能附件上传')).toHaveCount(0);
  await editor.getByLabel('技能标识（name）').fill('fixed-template-demo');await editor.getByLabel('技能名称',{exact:true}).fill('统一模板测试');
  for(const directory of ['references/','scripts/','assets/']){const summary=tree.locator('summary[aria-label="'+directory+'"]');await summary.click();await expect(summary.locator('..')).not.toHaveAttribute('open','');await summary.press('Enter');await expect(summary.locator('..')).toHaveAttribute('open','');}
  await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();const downloading=page.waitForEvent('download');
  await settings.getByRole('button',{name:'导出所选技能',exact:true}).click();expect((await downloading).suggestedFilename()).toBe('SKILL.md');
  await settings.getByRole('button',{name:'修改 统一模板测试',exact:true}).click();await expectTemplate();await expect(tree.getByText('暂无文件',{exact:true})).toHaveCount(3);
  await editor.screenshot({path:info.outputPath('unified-empty-template.png')});
});

}

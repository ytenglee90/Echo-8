import {expect,test,type Page} from '@playwright/test';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {createSkillBundle} from '../../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {parseStandardSkill,serializeStandardSkill} from '../../src/plugins/ai-assistant/skill-package-format.ts';
import {serializeProject} from '../../src/plugins/import-export/codec.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';
import type {CollaborationGraph} from '../../src/protocols/ai-collaboration.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';
import {openModelSettings} from './model-settings.ts';
import {skillExportArtifact} from '../../src/plugins/ai-assistant/skill-file-import.ts';

async function fixture(kind:'structured'|'legacy'|'lease'|'text'|'multi'|'recovery'){
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()]);
  await kernel.start();
  try{
    const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
    await dispatch('ai.agent.toolsAccess.ensureScope@1');
    let selected=kind==='text'||kind==='recovery'?'builtin/natural-expression':'builtin/task-execution',skillArchive:Buffer|undefined;
    const sourceId=kind==='text'?(await dispatch<{id:string}>('node.create',{title:'待修订当前稿',body:'林砚关上窗，把灯放在桌角。',x:-300,y:100})).id:kind==='recovery'?(await dispatch<{id:string}>('node.create',{title:'原始状态',body:JSON.stringify({version:1,schemaId:'story-state-v1',revision:0,records:[]}),x:-300,y:100})).id:undefined;
    if(kind==='structured'){
      const bundle=createSkillBundle('news-facts','新闻事实提取','按资料提取可核实的事实。','NEWS_FACTS_627：提取事实，不添加资料外的信息。');
      const parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:'新闻事实提取',metadata:{...parsed.metadata,'echo8-output-contract':'references/result.json'}});
      bundle.files.push({path:'references/result.json',text:JSON.stringify({version:1,kind:'json',schema:{type:'object',required:['headline'],additionalProperties:false,properties:{headline:{type:'string',minLength:1}}}})});
      selected=(await dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle})).id;
      skillArchive=Buffer.from(await skillExportArtifact([{filename:'news-facts',...bundle}]).blob.arrayBuffer());
    }
    const graph=await dispatch<CollaborationGraph>('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks:[{ref:'extract',name:'事实提取',instruction:'按所选技能提取新闻事实。',upstreamRefs:[],inputNodeIds:sourceId?[sourceId]:[],memorySourceIds:[],outputTitles:kind==='multi'?['事实成果','核对成果']:['事实成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[selected]}},...kind==='structured'?[{ref:'script',name:'脚本整理',instruction:'把上游已确定事实整理成简短脚本。',upstreamRefs:['extract'],inputNodeIds:[],memorySourceIds:[],outputTitles:['脚本成果'],autoPublish:true,agentOptions:{version:1,mode:'auto' as const,skillIds:['builtin/task-execution']}}]:[]]});
    const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
    if(kind==='legacy'){
      source.plugins=source.plugins.map(p=>p.id==='ai-assistant'?{...p,dataVersion:19}:p);
      (source.document.namespaces.aiCollaboration!.graph as CollaborationGraph).cards[0]!.qualityGate={version:1,criteria:'LEGACY_RULE_627：逐项引用原文证据。',maxRepairs:2};
    }
    return {book:Buffer.from(await(await serializeProject(source)).arrayBuffer()),skillArchive,sourceId,cardId:graph.cards[0]!.id};
  }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
}
async function open(page:Page,url:string,book:Buffer){
  await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'通用助手引擎.e8',mimeType:'application/octet-stream',buffer:book});await waitForCanvasCommands(page);
}
async function configure(page:Page,contextWindow?:number){
  await page.getByTestId('ai-collaboration-card').first().locator('.ai-collaboration-card-name').dblclick();await openModelSettings(page);
  const provider=page.getByRole('region',{name:'AI 模型连接与密钥',exact:true});
  await provider.getByRole('combobox',{name:'选择平台',exact:true}).selectOption('openai');await provider.getByLabel('API KEY',{exact:true}).fill('test-key-not-real');
  await provider.getByText('自定义地址（可选）',{exact:true}).click();await provider.getByLabel('完整接口地址',{exact:true}).fill('https://assistant-engine.test/v1/chat/completions');if(contextWindow){await provider.locator('summary').filter({hasText:'高级选项'}).click();await provider.getByLabel('模型上下文上限（token）',{exact:true}).fill(String(contextWindow));}await provider.getByRole('button',{name:'保存连接',exact:true}).click();
  await page.getByRole('button',{name:'关闭 AI 模型连接',exact:true}).click();await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'关闭AI 助手',exact:true}).click();
}
export function assistantEngineScenarios(url:string){
  test('a skill structural contract blocks invalid news facts and an explicit retry releases the script card',async({page})=>{
    const {book,skillArchive}=await fixture('structured');let calls=0;const requests:string[]=[];
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      requests.push(JSON.stringify(route.request().postDataJSON()));calls++;
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:calls<=2?'{}':calls===3?JSON.stringify({headline:'FACT_RESULT_627'}):'脚本 FACT_RESULT_627'},finish_reason:'stop'}],usage:{prompt_tokens:40,completion_tokens:20}}});
    });
    await open(page,url,book);const producer=page.getByRole('region',{name:'助手卡：事实提取',exact:true}),consumer=page.getByRole('region',{name:'助手卡：脚本整理',exact:true});await producer.locator('.ai-collaboration-card-name').dblclick();
    const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
    await settings.getByLabel('技能文件上传').setInputFiles({name:'news-facts.zip',mimeType:'application/zip',buffer:skillArchive!});await settings.getByRole('checkbox',{name:'新闻事实提取',exact:true}).check();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();await panel.getByRole('button',{name:'关闭AI 助手',exact:true}).click();
    await configure(page);
    await producer.getByRole('button',{name:'运行事实提取流程',exact:true}).click();await expect(producer.getByRole('status')).toContainText('失败');
    expect(calls).toBe(2);await expect(consumer.getByRole('status')).not.toContainText('已完成');await expect(page.getByRole('article',{name:'文本节点：事实成果',exact:true})).toHaveCount(0);
    await producer.getByRole('button',{name:'重试事实提取',exact:true}).click();await expect(producer.getByRole('status')).toContainText('待交接');expect(calls).toBe(3);await producer.getByRole('button',{name:'发布事实提取成果',exact:true}).click();await expect(consumer.getByRole('status')).toContainText('已完成');expect(calls).toBe(4);
    expect(requests[0]).toContain('NEWS_FACTS_627');expect(requests[3]).toContain('FACT_RESULT_627');expect(requests[3]).not.toContain('NEWS_FACTS_627');
    await expect(page.getByRole('article',{name:'文本节点：脚本成果',exact:true})).toContainText('FACT_RESULT_627');
  });
  test('an imported old check becomes an editable ordinary skill without retaining a hidden checker',async({page})=>{
    const {book}=await fixture('legacy');await open(page,url,book);await page.getByTestId('ai-collaboration-card').locator('.ai-collaboration-card-name').dblclick();
    const panel=page.getByRole('region',{name:'AI 助手',exact:true});await panel.getByRole('button',{name:'助手设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'助手设置',exact:true});
    await expect(settings).toContainText('旧交接检查已归档');await expect(settings.getByRole('checkbox',{name:/交接检查/u})).toHaveCount(0);
    await settings.getByText('更多设置',{exact:true}).click();await settings.getByRole('button',{name:'转换旧检查为技能草稿',exact:true}).click();const editor=page.getByRole('dialog',{name:'编辑技能',exact:true});
    await editor.getByRole('button',{name:'references/workflow.md',exact:true}).click();await expect(editor.getByRole('textbox',{name:'文件内容',exact:true})).toContainText('LEGACY_RULE_627');
    await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();await expect(settings.getByRole('checkbox',{name:'事实提取检查',exact:true})).toBeChecked();await settings.getByRole('button',{name:'保存助手设置',exact:true}).click();
    await panel.getByRole('button',{name:'助手设置',exact:true}).click();await expect(settings.getByText('旧交接检查已归档',{exact:false})).toHaveCount(0);await expect(settings.getByRole('button',{name:'修改 事实提取检查',exact:true})).toBeVisible();
  });
  test('two windows cannot execute the same book until its current execution owner finishes',async({page,context})=>{
    const {book}=await fixture('lease');let calls=0,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
    await context.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      if(++calls===1)await gate;
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'独占执行成果'},finish_reason:'stop'}],usage:{prompt_tokens:40,completion_tokens:20}}});
    });
    try{
      await open(page,url,book);await configure(page);await page.getByRole('button',{name:'运行事实提取流程',exact:true}).click();await expect.poll(()=>calls).toBe(1);
      const other=await context.newPage();await open(other,url,book);await configure(other);await other.getByRole('button',{name:'运行事实提取流程',exact:true}).click();await expect(other.locator('.ai-collaboration-notice').filter({hasText:'另一窗口正在执行此书籍'})).toBeVisible();expect(calls).toBe(1);
      release();await expect(page.getByTestId('ai-collaboration-card').getByRole('status')).toContainText('已完成');await other.getByRole('button',{name:'运行事实提取流程',exact:true}).click();await expect(other.getByTestId('ai-collaboration-card').getByRole('status')).toContainText('已完成');expect(calls).toBe(2);
    }finally{release();}
  });
}
export {fixture as assistantEngineFixture,open as openEngineBook,configure as configureEngineModel};

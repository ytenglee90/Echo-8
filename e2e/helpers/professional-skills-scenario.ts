import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../../src/plugins/import-export/codec.ts';
import {readZip} from '../../src/services/zip-archive.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';
import {waitForCanvasCommands} from './canvas-ready.ts';
import {PROFESSIONAL_SKILLS} from '../../src/plugins/ai-assistant/skill-library/index.ts';

async function book(){
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();
  try{
    await kernel.router.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'writer',name:'专业创作助手',instruction:'仅准备工作，不运行。',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['当前成果'],autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:['builtin/fiction-longform','builtin/narrative-specialist']}}]},'core.test');
    return Buffer.from(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  }finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
}
async function settings(page:Page){
  await page.getByRole('region',{name:'助手卡：专业创作助手',exact:true}).locator('.ai-collaboration-card-name').dblclick();
  await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'助手设置',exact:true}).click();
  return page.getByRole('dialog',{name:'助手设置',exact:true});
}
export function professionalSkillsScenario(url:string){
  test('professional roles search, preserve hidden selections, edit and export complete bundles and restore personal rules after reload',async({page},info)=>{
    test.setTimeout(60000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const bytes=await book();
    const open=async()=>{await page.goto(url);await page.getByRole('region',{name:'Echo-8 书库'}).locator('input[type=file]').setInputFiles({name:'专业技能.e8',mimeType:'application/octet-stream',buffer:bytes});await waitForCanvasCommands(page);};
    await open();let dialog=await settings(page);const lines=await page.locator('.connection-hit-area').count();
    await expect(dialog.getByLabel('角色与技能列表').getByRole('checkbox')).toHaveCount(32);await expect(dialog).toContainText('已选 2/3');
    const search=dialog.getByLabel('搜索角色与技能');await search.fill('builtin/character-specialist');
    await expect(dialog.getByLabel('角色与技能列表').getByRole('checkbox')).toHaveCount(1);await dialog.getByRole('checkbox',{name:'人物设计师',exact:true}).check();
    await search.fill('no-such-role-784');await expect(dialog.getByLabel('角色与技能列表').getByRole('checkbox')).toHaveCount(0);await expect(dialog).toContainText('已选 3/3');await expect(dialog).toContainText('已选项保持不变');
    await search.fill('');await expect(dialog.getByRole('checkbox',{name:'长篇创作',exact:true})).toBeChecked();await expect(dialog.getByRole('checkbox',{name:'叙事写手',exact:true})).toBeChecked();
    await expect(dialog.getByRole('checkbox',{name:'多视角审稿',exact:true})).toBeDisabled();
    await dialog.getByRole('button',{name:'保存助手设置',exact:true}).click();
    await page.getByRole('region',{name:'AI 助手',exact:true}).getByRole('button',{name:'助手设置',exact:true}).click();
    dialog=page.getByRole('dialog',{name:'助手设置',exact:true});await expect(dialog.getByRole('checkbox',{name:'人物设计师',exact:true})).toBeChecked();
    await dialog.getByRole('button',{name:'修改 人物设计师',exact:true}).click();const editor=page.getByRole('dialog',{name:'编辑技能',exact:true});
    await editor.getByRole('button',{name:'references/workflow.md',exact:true}).click();const workflow=editor.getByLabel('文件内容',{exact:true});
    await workflow.fill((await workflow.inputValue())+'\nPERSONAL_CHARACTER_784：保留作者指定的声音。');await editor.getByRole('button',{name:'保存技能规则',exact:true}).click();
    await expect(dialog).toBeVisible();await dialog.getByLabel('搜索角色与技能').fill('builtin/character-specialist');
    await dialog.getByRole('checkbox',{name:'人物设计师',exact:true}).uncheck();await dialog.getByLabel('搜索角色与技能').fill('');
    await dialog.getByRole('checkbox',{name:'长篇创作',exact:true}).uncheck();await dialog.getByRole('checkbox',{name:'叙事写手',exact:true}).uncheck();await dialog.getByRole('checkbox',{name:'人物设计师',exact:true}).check();
    await dialog.getByLabel('搜索角色与技能').fill('no-such-role-784');const downloading=page.waitForEvent('download');await dialog.getByRole('button',{name:'导出所选技能',exact:true}).click();
    const download=await downloading,archive=await readZip(new Blob([new Uint8Array(await readFile((await download.path())!))]));
    expect(archive.some(f=>f.path.endsWith('/references/context.json'))).toBe(true);expect(archive.some(f=>f.path.endsWith('/references/format.json'))).toBe(true);
    expect(new TextDecoder().decode(archive.find(f=>f.path.endsWith('/references/workflow.md'))!.data)).toContain('PERSONAL_CHARACTER_784');
    expect(archive).toHaveLength(PROFESSIONAL_SKILLS.find(s=>s.id==='builtin/character-specialist')!.files.length+1);
    expect(archive.some(f=>f.path.endsWith('/scripts/propose-state.json'))).toBe(true);
    expect(archive.some(f=>f.path.endsWith('/references/specialist-handbook.md'))).toBe(true);
    expect(await page.locator('.connection-hit-area').count()).toBe(lines);
    await dialog.getByRole('button',{name:'关闭助手设置',exact:true}).click();
    await open();dialog=await settings(page);await dialog.getByLabel('搜索角色与技能').fill('builtin/character-specialist');
    await dialog.getByRole('button',{name:'修改 人物设计师',exact:true}).click();await editor.getByRole('button',{name:'references/workflow.md',exact:true}).click();await expect(editor.getByLabel('文件内容',{exact:true})).toContainText('PERSONAL_CHARACTER_784');
    await editor.screenshot({path:info.outputPath('professional-role-editor.png')});expect(errors).toEqual([]);
  });
}

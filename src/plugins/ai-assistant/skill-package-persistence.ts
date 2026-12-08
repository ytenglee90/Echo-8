import { createId, isRecord, type PatchOperation, type PluginContext } from '../../core/contracts.ts';
import {
  AI_SKILL_PACKAGE_NAMESPACE,
  BUILTIN_SKILL_IDS,
  parseAISkillPackage,
  type InstalledAISkill,
} from './skill-packages.ts';
import { parseStandardSkill, serializeStandardSkill, validateSkillFiles } from './skill-package-format.ts';
import type { PersonalTextAssetRecord } from '../../protocols/personal-assets.ts';
import { isRoleDefinition, isSkillAutomation, roleInstructions } from './role-definitions.ts';
import {skillBundleFromRecord} from './skill-bundle-layout.ts';

const KEY='installed-skill-packages@1';
const MAX_TEXT=8*1024*1024;

/** Revalidate personal bytes using the same import parsers; never execute package files. */
export function parsePersonalSkillPackages(text:string):Record<string,unknown> {
  if(text.length>MAX_TEXT)throw new Error('本机技能资料超过 8 MiB 上限');
  const value:unknown=JSON.parse(text);
  if(!isRecord(value)||![1,2,3,4,5,6,7,8,9].includes(value.version as number)||!isRecord(value.records)||Object.keys(value.records).length>2048)throw new Error('本机技能格式未知或超过上限，原记录已保留');
  const records:Record<string,unknown>=Object.create(null);let active=0;
  for(const [id,item] of Object.entries(value.records)){
    const builtin=BUILTIN_SKILL_IDS.includes(id);
    if(!isRecord(item)||!Number.isSafeInteger(item.revision)||Number(item.revision)<1)throw new Error('本机技能身份或修订无效');
    if(isRecord(item.metadata)&&item.metadata['echo8-layout']==='2'&&value.version!==9)throw new Error('标准技能布局需要个人技能载荷版本 9，原记录已保留');
    if((item.automation!==undefined||item.role!==undefined)&&(![3,4,5,6,7,8,9].includes(value.version as number)||item.automation!==undefined&&!isSkillAutomation(item.automation)||item.role!==undefined&&!isRoleDefinition(item.role)))throw new Error('角色配置或能力版本未知，原记录已保留');
    if((item.frontmatter!==undefined||item.hidden!==undefined)&&![4,5,6,7,8,9].includes(value.version as number))throw new Error('技能扩展版本未知，原记录已保留');
    if(![4,5,6,7,8,9].includes(value.version as number)&&(isRecord(item.automation)&&item.automation.version===2||Array.isArray(item.files)&&item.files.some(file=>isRecord(file)&&file.encoding!==undefined)))throw new Error('技能扩展版本未知，原记录已保留');
    if(isRecord(item.automation)&&item.automation.version===3&&![5,6,7,8,9].includes(value.version as number))throw new Error('角色能力版本未知，原记录已保留');
    if(item.hidden!==undefined&&typeof item.hidden!=='boolean')throw new Error('技能隐藏记录无效，原记录已保留');
    if(item.role!==undefined&&roleInstructions(item.role as import('../../protocols/ai-skills.ts').AIRoleDefinition)!==item.instructions)throw new Error('角色字段与完整规则不一致，原记录已保留');
    const extensions={...item.automation!==undefined?{automation:structuredClone(item.automation)}:{},...item.role!==undefined?{role:structuredClone(item.role)}:{}};
    if(builtin){if(value.version===1||!isRecord(item.builtinOverride)||item.builtinOverride.version!==1||item.builtinOverride.baseRevision!==1)throw new Error('内置技能规则版本未知，原记录已保留');}
    else if(!/^[a-z0-9][a-z0-9-]{0,79}$/u.test(id)||item.builtinOverride!==undefined)throw new Error('本机技能身份或修订无效');
    if(item.removed===true){records[id]={removed:true,revision:item.revision,...builtin?{builtinOverride:{version:1,baseRevision:1},...item.hidden===true?{hidden:true}:{}}:{}};continue;}
    if(item.version!==1||item.provider!=='ai-assistant'||item.id!==id||typeof item.instructions!=='string'||typeof item.description!=='string'||
      (item.packageVersion!==undefined&&typeof item.packageVersion!=='string'))throw new Error('本机技能内容无效');
    if(builtin){
      if(typeof item.name!=='string'||!item.name.trim()||item.name.length>80||!item.description.trim()||item.description.length>1024||!item.instructions.trim()||item.instructions.length>12000||++active>48)throw new Error('内置技能规则内容或数量超过上限');
      records[id]={...item,version:1,id,provider:'ai-assistant',name:item.name,description:item.description,instructions:item.instructions,revision:item.revision,installed:true,builtinOverride:{version:1,baseRevision:1},...item.files!==undefined?{files:validateSkillFiles(item.files as import('../../protocols/ai-skills.ts').AISkillFile[])}:{},...extensions};continue;
    }
    if(isRecord(item.metadata)&&item.metadata['echo8-layout']!=='1'&&typeof item.metadata.legacyPromptId==='string'&&typeof item.metadata.legacyPromptRevision==='string'){
      if(typeof item.name!=='string'||!item.name.trim()||item.name.length>80||!item.instructions.trim()||item.instructions.length>24000||item.description.length>(value.version===1?600:1024)||++active>48)throw new Error('迁移技能内容或数量超过上限');
      records[id]={version:1,id,provider:'ai-assistant',name:item.name,description:item.description,revision:item.revision,installed:true,instructions:item.instructions,
        metadata:{legacyPromptId:item.metadata.legacyPromptId,legacyPromptRevision:item.metadata.legacyPromptRevision},...extensions};continue;
    }
    const markdown='---\nname: '+JSON.stringify(id)+'\ndescription: '+JSON.stringify(item.description)+'\n'+
      (item.packageVersion?'version: '+JSON.stringify(item.packageVersion)+'\n':'')+
      (item.format===2?['metadata','license','compatibility','declaredTools'].filter(key=>item[key]!==undefined).map(key=>(key==='declaredTools'?'allowed-tools':key)+': '+JSON.stringify(item[key])+'\n').join(''):'')+
      '---\n'+item.instructions;
    if(item.format!==undefined&&item.format!==2)throw new Error('本机技能包格式未知，原记录已保留');
    const parsed=item.format===2?parseStandardSkill(item.frontmatter!==undefined?serializeStandardSkill({id,name:String(item.name??id),description:item.description,instructions:item.instructions,frontmatter:item.frontmatter as Record<string,unknown>,metadata:item.metadata as Record<string,string>|undefined,license:item.license as string|undefined,compatibility:item.compatibility as string|undefined,declaredTools:item.declaredTools as string|undefined,packageVersion:item.packageVersion as string|undefined}):markdown):parseAISkillPackage(markdown);
    const files=item.format===2?validateSkillFiles(Array.isArray(item.files)?item.files:[]):undefined;
    records[id]={...parsed,version:1,id,name:typeof item.name==='string'&&item.name.trim()&&item.name.length<=80?item.name:id,provider:'ai-assistant',installed:true,revision:item.revision,
      ...(item.format===2?{format:2,files}:{}),...extensions};
    if(++active>48)throw new Error('本机技能超过 48 项上限');
  }
  for(const [id,item] of Object.entries(records)){
    if(!isRecord(item)||item.removed===true)continue;
    const bundle=skillBundleFromRecord(item as unknown as InstalledAISkill),parsed=parseStandardSkill(bundle.markdown);
    records[id]={...item,format:2,instructions:parsed.instructions,files:bundle.files,metadata:parsed.metadata,frontmatter:parsed.frontmatter};
    delete (records[id] as Record<string,unknown>).role;
  }
  return records;
}

/** Personal assets survive fresh-session portable launches; books still carry no skill package bodies. */
export async function registerSkillPackagePersistence(context:PluginContext):Promise<void>{
  let writable=true;
  const staged=new Map<string,{revision:number;records:Record<string,unknown>}>();
  context.commands.register({type:'ai.skills.persistPersonal@1',handle:async()=>{
    if(!writable)return {result:{saved:false}};
    const text=JSON.stringify({version:9,records:parsePersonalSkillPackages(JSON.stringify({version:9,records:context.store.readNamespace(AI_SKILL_PACKAGE_NAMESPACE)}))});
    parsePersonalSkillPackages(text);
    await context.commands.invoke('system.personalAssets.set',{key:KEY,asset:{schemaVersion:1,text,updatedAt:Date.now()}});
    return {result:{saved:true}};
  }});
  context.commands.register({type:'ai.skills.restorePersonal@1',validate:(value):value is {id:string}=>isRecord(value)&&Object.keys(value).every(key=>key==='id')&&typeof value.id==='string'&&value.id.length<=200,
    handle:input=>{
      const prepared=staged.get(input.id);staged.delete(input.id);if(!prepared)throw new Error('本机技能恢复准备已失效');
      if(context.store.revision(AI_SKILL_PACKAGE_NAMESPACE)!==prepared.revision)throw new Error('技能已更新，旧恢复结果不覆盖当前资料');
      const current=context.store.readNamespace(AI_SKILL_PACKAGE_NAMESPACE);const patches:PatchOperation[]=[];
      for(const key of Object.keys(current))if(!Object.hasOwn(prepared.records,key))patches.push({op:'delete',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key});
      for(const [key,value] of Object.entries(prepared.records))patches.push({op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key,value});
      return {result:{restored:true},transaction:{label:'恢复本机已安装技能',history:false,patches}};
    }});
  const revision=context.store.revision(AI_SKILL_PACKAGE_NAMESPACE);
  try{
    const asset=await context.queries.ask<PersonalTextAssetRecord|undefined>('system.personalAssets.get',{key:KEY});
    if(asset){
      const id=createId('skill-restore');staged.set(id,{revision,records:parsePersonalSkillPackages(asset.text)});
      context.commands.defer('ai.skills.restorePersonal@1',{id});
    }else if(Object.keys(context.store.readNamespace(AI_SKILL_PACKAGE_NAMESPACE)).length){
      context.commands.defer('ai.skills.persistPersonal@1');
    }
  }catch(error){writable=false;context.diagnostics.warn('本机技能恢复未完成，现有数据已保留',error);}
  context.events.subscribe('ai.skills.changed@1',()=>{
    void context.commands.dispatch('ai.skills.persistPersonal@1').catch(error=>context.diagnostics.warn('保存本机技能失败',error));
  });
}

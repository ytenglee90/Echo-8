import { createId,isRecord,type PatchOperation,type PluginContext } from '../../core/contracts.ts';
import { isRoleDefinition,isSkillAutomation,roleInstructions } from './role-definitions.ts';
import { skillBundleFromRecord } from './skill-bundle-layout.ts';
import { parseStandardSkill,serializeStandardSkill,validateSkillFiles } from './skill-package-format.ts';
import { AI_SKILL_PACKAGE_NAMESPACE,BUILTIN_SKILL_IDS,type InstalledAISkill } from './skill-packages.ts';

const KEY='installed-skill-packages@1';
const MAX_TEXT=8*1024*1024;

/** Revalidate personal bytes using the same import parsers; never execute package files. */
export function parsePersonalSkillPackages(text:string):Record<string,unknown> {
  if(text.length>MAX_TEXT)throw new Error('本机技能资料超过 8 MiB 上限');
  const value:unknown=JSON.parse(text);
  if(!isRecord(value)||value.version!==9||Object.keys(value).some(key=>!['version','records'].includes(key))||!isRecord(value.records)||Object.keys(value.records).length>2048)throw new Error('本机技能格式版本未知或超过上限，原记录已保留');
  const records:Record<string,unknown>=Object.create(null);let active=0;
  for(const[id,item]of Object.entries(value.records)){
    const builtin=BUILTIN_SKILL_IDS.includes(id);
    if(!isRecord(item)||!Number.isSafeInteger(item.revision)||Number(item.revision)<1)throw new Error('本机技能身份或修订无效');
    if(item.automation!==undefined&&!isSkillAutomation(item.automation)||item.role!==undefined&&!isRoleDefinition(item.role))throw new Error('角色配置或能力版本未知，原记录已保留');
    if(item.hidden!==undefined&&typeof item.hidden!=='boolean')throw new Error('技能隐藏记录无效，原记录已保留');
    if(item.role!==undefined&&roleInstructions(item.role as import('../../protocols/ai-skills.ts').AIRoleDefinition)!==item.instructions)throw new Error('角色字段与完整规则不一致，原记录已保留');
    if(builtin){if(!isRecord(item.builtinOverride)||item.builtinOverride.version!==1||item.builtinOverride.baseRevision!==1)throw new Error('内置技能规则版本未知，原记录已保留');}
    else if(!/^[a-z0-9][a-z0-9-]{0,79}$/u.test(id)||item.builtinOverride!==undefined)throw new Error('本机技能身份或修订无效');
    if(item.removed===true){records[id]={removed:true,revision:item.revision,...builtin?{builtinOverride:{version:1,baseRevision:1},...item.hidden===true?{hidden:true}:{}}:{}};continue;}
    if(item.version!==1||item.format!==2||item.provider!=='ai-assistant'||item.id!==id||typeof item.instructions!=='string'||typeof item.description!=='string'||typeof item.name!=='string'||!item.name.trim()||item.name.length>80)throw new Error('本机技能内容不是当前标准格式');
    if(isRecord(item.metadata)&&('legacyPromptId'in item.metadata||'legacyPromptRevision'in item.metadata))throw new Error('退役角色记录不属于当前标准格式');
    const markdown=serializeStandardSkill({id,name:item.name,description:item.description,instructions:item.instructions,frontmatter:item.frontmatter as Record<string,unknown>|undefined,metadata:item.metadata as Record<string,string>|undefined,license:item.license as string|undefined,compatibility:item.compatibility as string|undefined,declaredTools:item.declaredTools as string|undefined,packageVersion:item.packageVersion as string|undefined});
    const parsed=parseStandardSkill(markdown);const files=validateSkillFiles(Array.isArray(item.files)?item.files:[]);
    records[id]={...parsed,version:1,id,name:item.name,provider:'ai-assistant',installed:true,revision:item.revision,format:2,files,...builtin?{builtinOverride:{version:1,baseRevision:1}}:{},...item.automation!==undefined?{automation:structuredClone(item.automation)}:{}};
    if(++active>48)throw new Error('本机技能超过 48 项上限');
  }
  for(const[id,item]of Object.entries(records)){
    if(!isRecord(item)||item.removed===true)continue;
    const bundle=skillBundleFromRecord(item as unknown as InstalledAISkill),parsed=parseStandardSkill(bundle.markdown);
    records[id]={...item,instructions:parsed.instructions,files:bundle.files,metadata:parsed.metadata,frontmatter:parsed.frontmatter};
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
    const asset=await context.queries.ask('system.personalAssets.get',{key:KEY});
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

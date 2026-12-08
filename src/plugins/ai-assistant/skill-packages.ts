import { BUILTIN_SKILLS, BUILTIN_SKILL_IDS,builtinSkillRevision } from './builtin-skills.ts';
import { createId, isRecord, type CommandOutcome, type PluginContext } from '../../core/contracts.ts';
import type { AISkillDescriptor, AISkillImport, AISkillImportV2, AISkillImportV3, AISkillRemove, AISkillFile, AISkillUpdate, AISkillCreateV2, AISkillCreateV3, AISkillUpdateV2, AIRoleDefinition, AISkillSaveBundle } from '../../protocols/ai-skills.ts';
import { isRoleDefinition, isSkillAutomation, roleInstructions } from './role-definitions.ts';
import type { PatchOperation } from '../../protocols/state.ts';
import { parseStandardSkill, validateSkillFiles } from './skill-package-format.ts';
import {skillBundleFromRecord,validateSkillLayout,ensureSkillLayout} from './skill-bundle-layout.ts';
import {adaptImportedSkill} from './skill-import-adapter.ts';

export { BUILTIN_SKILL_IDS } from './builtin-skills.ts';

export const AI_SKILL_PACKAGE_NAMESPACE = 'aiSkillPackages';
export interface InstalledAISkill extends AISkillDescriptor {
  instructions: string; format?: 2; files?: AISkillFile[]; metadata?: Record<string,string>;
  license?: string; compatibility?: string; declaredTools?: string;
  builtinOverride?: { version: 1; baseRevision: number };
  role?: AIRoleDefinition;
  frontmatter?:Record<string,unknown>;
}
declare module '../../protocols/commands.ts' { interface ApplicationCommandMap { 'ai.skills.create@1': CommandContract<{name:string;instructions:string},AISkillDescriptor> } }

/** A bounded SKILL.md subset: metadata and instructions only, no scripts, URLs or resource execution. */
export function parseAISkillPackage(markdown: string): Omit<InstalledAISkill,'revision'> {
  if(markdown.length>16_000)throw new Error('技能文件最多 16000 字符');
  const match=/^---\n([\s\S]*?)\n---\n([\s\S]+)$/u.exec(markdown.replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n'));
  if(!match)throw new Error('请导入含 name、description 和 version 的 SKILL.md 文件');
  const metadata: Record<string,string>={};
  for(const row of match[1]!.split('\n')){
    if(!row.trim())continue;
    const item=/^(name|description|version):\s*(.+)\s*$/u.exec(row);
    if(!item || Object.hasOwn(metadata,item[1]!))throw new Error('技能元数据仅支持唯一的 name、description、version 单行字段');
    const raw=item[2]!.trim();metadata[item[1]!]=raw.replace(/^(["'])([\s\S]*)\1$/u,'$2');
  }
  const id=metadata.name ?? '';const description=metadata.description ?? '';const version=metadata.version ?? '';
  if(!/^[a-z][a-z0-9-]{0,79}$/u.test(id) || BUILTIN_SKILL_IDS.includes(id))throw new Error('技能名称须为小写英文、数字和短横线，且不能覆盖内置技能');
  if(!description.trim() || description.length>600 || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/u.test(version))throw new Error('请填写技能说明和 major.minor.patch 格式的版本号');
  const instructions=match[2]!.trim();if(!instructions || instructions.length>12_000)throw new Error('技能说明正文须在 1 到 12000 字符内');
  return {version:1,id,provider:'ai-assistant',name:id,description,packageVersion:version,instructions};
}
export function installedAISkills(context: PluginContext): InstalledAISkill[] {
  return Object.values(context.store.readNamespace<InstalledAISkill>(AI_SKILL_PACKAGE_NAMESPACE)).filter(value=>isRecord(value) &&
    value.version===1 && value.provider==='ai-assistant' && typeof value.id==='string' && typeof value.instructions==='string' &&
    Number.isSafeInteger(value.revision) && Number(value.revision)>0).slice(0,48);
}
export function registerAISkillPackages(context: PluginContext, removeReferences?: (id:string)=>PatchOperation[]): void {
  const draftKey=(v:unknown):v is Record<string,unknown>&{key:string}=>isRecord(v)&&typeof v.key==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/u.test(v.key);
  const validDraft=(v:unknown):v is import('../../protocols/ai-skills.ts').AISkillDraft=>{
    if(!isRecord(v)||typeof v.markdown!=='string'||v.markdown.length>32000||!Array.isArray(v.files)||v.files.length>28||v.id!==undefined&&(typeof v.id!=='string'||v.id.length>100)||v.expectedRevision!==undefined&&(!Number.isSafeInteger(v.expectedRevision)||Number(v.expectedRevision)<1))return false;
    try{validateSkillFiles(v.files);return true;}catch{return false;}
  };
  context.queries.register({type:'ai.skills.draft@1',validate:draftKey,handle:async input=>{
    const asset=await context.queries.ask<import('../../protocols/personal-assets.ts').PersonalTextAssetRecord|undefined>('system.personalAssets.get',{key:'skill-draft@1/'+input.key});if(!asset)return undefined;
    if(asset.schemaVersion!==1||asset.text.length>1100000)throw new Error('未知技能草稿格式，原稿已保留');
    const value:unknown=JSON.parse(asset.text);if(!isRecord(value)||value.version!==1||value.draft!==undefined&&!validDraft(value.draft))throw new Error('未知技能草稿格式，原稿已保留');return value.draft as import('../../protocols/ai-skills.ts').AISkillDraft|undefined;
  }});
  context.commands.register({type:'ai.skills.draft.save@1',validate:(v):v is {key:string;draft:import('../../protocols/ai-skills.ts').AISkillDraft|null}=>draftKey(v)&&(v.draft===null||validDraft(v.draft)),handle:async input=>{
    const text=JSON.stringify({version:1,...input.draft?{draft:input.draft}:{}});if(text.length>1100000)throw new Error('技能草稿超过大小限制');
    await context.commands.invoke('system.personalAssets.set',{key:'skill-draft@1/'+input.key,asset:{schemaVersion:1,text,updatedAt:Date.now()}});return {};
  }});
  context.commands.register({type:'ai.skills.saveBundle@1',validate:(v):v is AISkillSaveBundle=>isRecord(v)&&v.version===1&&typeof v.markdown==='string'&&v.markdown.length<=16000&&Array.isArray(v.files)&&v.files.length<=24&&(v.id===undefined||typeof v.id==='string'&&v.id.length<=100)&&(v.expectedRevision===undefined||Number.isSafeInteger(v.expectedRevision)&&Number(v.expectedRevision)>0)&&Object.keys(v).every(key=>['version','id','expectedRevision','markdown','files'].includes(key)),handle:input=>{
    input={...input,...ensureSkillLayout(input,undefined,true)};validateSkillLayout(input);const parsed=parseStandardSkill(input.markdown),id=input.id??parsed.id;
    const previous=installedAISkills(context).find(skill=>skill.id===id),builtin=BUILTIN_SKILLS.find(skill=>skill.id===id);
    if(previous||builtin){if(input.expectedRevision!==(previous?.revision??builtinSkillRevision(builtin)))throw new Error('技能修订已变化，请重新打开后保存');}
    else if(input.expectedRevision!==undefined)throw new Error('待保存的技能已不存在');
    const expectedId=id.replace(/^builtin\//u,'').replace(/[^a-z0-9-]/gu,'-').replace(/-+/gu,'-').replace(/^-|-$/gu,'').slice(0,64);
    if(parsed.id!==expectedId)throw new Error('保存不能更换技能的稳定英文标识');
    if(!previous&&installedAISkills(context).length>=48)throw new Error('技能库已满');
    const name=parsed.metadata?.['display-name']??parsed.id;if(!name.trim()||name.length>80)throw new Error('技能显示名称须为 1 到 80 字符');
    const record:InstalledAISkill={...previous,version:1,id,provider:'ai-assistant',name,description:parsed.description,revision:Math.max(previous?.revision??(builtin?builtinSkillRevision(builtin):0),context.store.readValue<{revision:number}>(AI_SKILL_PACKAGE_NAMESPACE,id)?.revision??0)+1,installed:true,format:2,instructions:parsed.instructions,files:validateSkillFiles(input.files),metadata:parsed.metadata,frontmatter:parsed.frontmatter,license:parsed.license,compatibility:parsed.compatibility,declaredTools:parsed.declaredTools,packageVersion:parsed.packageVersion,...builtin?{builtinOverride:{version:1,baseRevision:1}}:{}};
    delete record.role;
    const descriptor:AISkillDescriptor={version:1,id,provider:record.provider,name,description:record.description,revision:record.revision,installed:true,packageVersion:record.packageVersion};
    return {result:descriptor,transaction:{label:'保存完整技能文件包',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,value:record}],events:[{type:'ai.skills.changed@1',payload:{id}}]}};
  }});
  context.commands.register({type:'ai.skills.create@3',validate:(v):v is AISkillCreateV3=>isRecord(v)&&v.version===3&&typeof v.name==='string'&&!!v.name.trim()&&v.name.length<=80&&typeof v.description==='string'&&!!v.description.trim()&&v.description.length<=1024&&typeof v.instructions==='string'&&!!v.instructions.trim()&&v.instructions.length<=12000&&isSkillAutomation(v.automation),handle:input=>{
    if(installedAISkills(context).length>=48)throw new Error('技能库已满');
    const source=input.copyFrom&&installedAISkills(context).find(skill=>skill.id===input.copyFrom?.id),builtin=input.copyFrom&&BUILTIN_SKILLS.find(skill=>skill.id===input.copyFrom?.id);if(input.copyFrom&&(!source&&!builtin||(source?.revision??builtinSkillRevision(builtin))!==input.copyFrom.expectedRevision))throw new Error('待复制的技能已变化，请重新打开');
    const id=createId('role').replace(/[^a-z0-9-]/gu,'-').slice(0,64),descriptor:AISkillDescriptor={version:1,id,provider:'ai-assistant',name:input.name.trim(),description:input.description.trim(),revision:1,installed:true,automation:input.automation};
    return {result:descriptor,transaction:{label:'新建角色与技能',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,value:{...descriptor,format:2,instructions:input.instructions.trim(),files:source?skillBundleFromRecord(source).files:[],...source?{frontmatter:source.frontmatter,metadata:source.metadata,license:source.license,compatibility:source.compatibility,declaredTools:source.declaredTools}:{}}}],events:[{type:'ai.skills.changed@1',payload:{id}}]}};
  }});
  const identity=(v:unknown):v is AISkillRemove=>isRecord(v)&&v.version===1&&typeof v.id==='string'&&Number.isSafeInteger(v.expectedRevision)&&Number(v.expectedRevision)>0;
  const find=(input:AISkillRemove)=>{const installed=installedAISkills(context).find(skill=>skill.id===input.id),builtin=BUILTIN_SKILLS.find(skill=>skill.id===input.id);const item=installed??builtin;if(!item||(installed?.revision??builtinSkillRevision(builtin))!==input.expectedRevision||context.store.readValue<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,input.id)?.hidden)throw new Error('技能已变化，请刷新列表');return {...item,revision:installed?.revision??builtinSkillRevision(builtin)};};
  context.commands.register({type:'ai.skills.export@1',validate:identity,handle:input=>{const skill=find(input),bundle=skillBundleFromRecord(skill);return {result:{filename:parseStandardSkill(bundle.markdown).id,...bundle}};}});
  context.commands.register({type:'ai.skills.remove@2',validate:identity,handle:input=>{const skill=find(input),builtin=BUILTIN_SKILL_IDS.includes(input.id);return {transaction:{label:'删除角色与技能',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:input.id,value:{revision:skill.revision+1,removed:true,...builtin?{hidden:true,builtinOverride:{version:1,baseRevision:1}}:{}}},...removeReferences?.(input.id)??[]],events:[{type:'ai.skills.changed@1',payload:{id:input.id}}]}};}});
  context.commands.register({type:'ai.skills.restoreDefaults@1',handle:()=>({transaction:{label:'恢复内置角色与技能',history:false,patches:BUILTIN_SKILL_IDS.filter(id=>context.store.readValue<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,id)?.hidden).map(id=>({op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,value:{revision:(context.store.readValue<{revision:number}>(AI_SKILL_PACKAGE_NAMESPACE,id)?.revision??0)+1,removed:true,builtinOverride:{version:1,baseRevision:1}}})),events:[{type:'ai.skills.changed@1',payload:{}}]}})});
  context.commands.register({type:'ai.skills.create@2',validate:(value):value is AISkillCreateV2=>isRecord(value)&&value.version===2&&typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=80&&isRoleDefinition(value.role)&&isSkillAutomation(value.automation)&&Object.keys(value).every(key=>['version','name','role','automation'].includes(key)),handle:input=>{
    if(installedAISkills(context).length>=48)throw new Error('技能库已满，请移除不需要的技能');
    const id=createId('role').replace(/[^a-z0-9-]/gu,'-').slice(0,64),instructions=roleInstructions(input.role);
    if(instructions.length>12000)throw new Error('角色规则超过 12000 字符');
    const descriptor:AISkillDescriptor={version:1,id,provider:'ai-assistant',name:input.name.trim(),description:input.role.purpose.trim().slice(0,1024),revision:1,installed:true,automation:input.automation};
    return {result:descriptor,transaction:{label:'新建自定义角色',history:false,patches:[{op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,value:{...descriptor,format:2,instructions,role:input.role,files:[]}}],events:[{type:'ai.skills.changed@1',payload:{id}}]}};
  }});
  context.commands.register({type:'ai.skills.update@2',validate:(value):value is AISkillUpdateV2=>isRecord(value)&&value.version===2&&typeof value.id==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/u.test(value.id)&&Number.isSafeInteger(value.expectedRevision)&&Number(value.expectedRevision)>0&&typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=80&&typeof value.description==='string'&&!!value.description.trim()&&value.description.length<=1024&&typeof value.instructions==='string'&&!!value.instructions.trim()&&value.instructions.length<=24000&&(value.role===undefined||isRoleDefinition(value.role))&&isSkillAutomation(value.automation)&&Object.keys(value).every(key=>['version','id','expectedRevision','name','description','instructions','role','automation'].includes(key)),handle:input=>{
    const installed=installedAISkills(context).find(skill=>skill.id===input.id),builtin=BUILTIN_SKILLS.find(skill=>skill.id===input.id);
    if(!installed&&!builtin)throw new Error('角色不存在或不属于当前技能库');
    if((installed?.revision??builtinSkillRevision(builtin))!==input.expectedRevision)throw new Error('技能版本已变化，请重新打开后再保存');
    if(!installed&&installedAISkills(context).length>=48)throw new Error('技能库已满');
    const instructions=input.role?roleInstructions(input.role):input.instructions.trim();
    if(instructions.length>(installed?.metadata?.legacyPromptId?24000:12000))throw new Error('角色规则超过长度上限');
    const previous=context.store.readValue<{revision?:number}>(AI_SKILL_PACKAGE_NAMESPACE,input.id);
    const record:InstalledAISkill={...(installed??{}),version:1,id:input.id,provider:'ai-assistant',name:input.name.trim(),description:input.description.trim(),instructions,revision:Math.max(installed?.revision??builtinSkillRevision(builtin),previous?.revision??0)+1,installed:true,automation:structuredClone(input.automation),...builtin?{builtinOverride:{version:1,baseRevision:1}}:installed?.metadata?.legacyPromptId?{}:{format:2,files:installed?.files??[]}};
    if(input.role)record.role=structuredClone(input.role);else delete record.role;
    const descriptor:AISkillDescriptor={version:1,id:record.id,provider:record.provider,name:record.name,description:record.description,revision:record.revision,installed:true,packageVersion:record.packageVersion,automation:record.automation};
    return {result:descriptor,transaction:{label:'保存角色规则与能力',history:false,patches:[{op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:input.id,value:record}],events:[{type:'ai.skills.changed@1',payload:{id:input.id}}]}};
  }});
  context.commands.register({type:'ai.skills.update@1',validate:(value):value is AISkillUpdate=>isRecord(value)&&value.version===1&&typeof value.id==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/u.test(value.id)&&Number.isSafeInteger(value.expectedRevision)&&Number(value.expectedRevision)>0&&typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=80&&typeof value.description==='string'&&!!value.description.trim()&&value.description.length<=1024&&typeof value.instructions==='string'&&!!value.instructions.trim()&&value.instructions.length<=24000&&Object.keys(value).every(key=>['version','id','expectedRevision','name','description','instructions'].includes(key)),handle:input=>{
    const installed=installedAISkills(context).find(skill=>skill.id===input.id),builtin=BUILTIN_SKILLS.find(skill=>skill.id===input.id);
    if(!installed&&!builtin)throw new Error('技能不存在或不能由当前技能库修改');
    if((installed?.revision??builtinSkillRevision(builtin))!==input.expectedRevision)throw new Error('技能版本已变化，请重新打开后再保存');
    if(!installed&&installedAISkills(context).length>=48)throw new Error('技能库已满，请移除不需要的技能');
    if(input.instructions.length>12000&&!installed?.metadata?.legacyPromptId)throw new Error('技能规则最多 12000 字符');
    const previous=context.store.readValue<{revision?:number}>(AI_SKILL_PACKAGE_NAMESPACE,input.id);
    const record:InstalledAISkill={...(installed??{}),version:1,id:input.id,provider:'ai-assistant',name:input.name.trim(),description:input.description.trim(),instructions:input.instructions.trim(),revision:Math.max(installed?.revision??builtinSkillRevision(builtin),previous?.revision??0)+1,installed:true,...builtin?{builtinOverride:{version:1,baseRevision:1}}:installed?.metadata?.legacyPromptId?{}:{format:2,files:installed?.files??[]}};
    delete record.role;
    const descriptor:AISkillDescriptor={version:1,id:record.id,provider:record.provider,name:record.name,description:record.description,revision:record.revision,installed:true,packageVersion:record.packageVersion};
    return {result:descriptor,transaction:{label:'保存技能规则',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:input.id,value:record}],events:[{type:'ai.skills.changed@1',payload:{id:input.id}}]}};
  }});
  context.commands.register({type:'ai.skills.create@1',validate:(v):v is {name:string;instructions:string}=>isRecord(v)&&typeof v.name==='string'&&v.name.trim().length>0&&v.name.length<=80&&typeof v.instructions==='string'&&v.instructions.trim().length>0&&v.instructions.length<=12000,
    handle:input=>{if(installedAISkills(context).length>=48)throw new Error('技能库已满，请移除不需要的技能');
      const id=createId('role').replace(/[^a-z0-9-]/gu,'-').slice(0,64),descriptor:AISkillDescriptor={version:1,id,provider:'ai-assistant',name:input.name.trim(),description:'自定义角色工作方式',revision:1,installed:true};
      return {result:descriptor,transaction:{label:'新建角色技能',history:false,patches:[{op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,
        value:{...descriptor,format:2,instructions:input.instructions.trim(),files:[]}}],events:[{type:'ai.skills.changed@1',payload:{id}}]}};
    }});
  const installPackage=(input:AISkillImportV2|AISkillImportV3):CommandOutcome<AISkillDescriptor>=>{
      if(input.version===3)input={...input,...adaptImportedSkill(input)};
      if(input.version===3)validateSkillLayout(input);
      const parsed = parseStandardSkill(input.markdown);
      if (BUILTIN_SKILL_IDS.includes(parsed.id)) throw new Error('不能覆盖内置技能');
      const files = validateSkillFiles(input.files);
      const current = installedAISkills(context); const previous = current.find(skill => skill.id === parsed.id);
      if (previous ? previous.revision !== input.expectedRevision : input.expectedRevision !== undefined) throw new Error('技能修订已变化，请刷新后重新导入');
      if (!previous && current.length >= 48) throw new Error('最多安装 48 个技能');
      const old = context.store.readValue<{revision?:number}>(AI_SKILL_PACKAGE_NAMESPACE, parsed.id);
      const { instructions, metadata, license, compatibility, declaredTools, frontmatter, ...identity } = parsed;
      const descriptor: AISkillDescriptor = { version: 1, ...identity, name: parsed.id, provider: 'ai-assistant', installed: true, revision: (old?.revision ?? 0) + 1 };
      return { result: descriptor, transaction: { label: '安装或更新技能资料包', history: false, patches: [{ op: 'set' as const, domain: 'workspace' as const,
        namespace: AI_SKILL_PACKAGE_NAMESPACE, key: parsed.id, value: { ...descriptor, format: 2, instructions, files, metadata, license, compatibility, declaredTools, frontmatter } }],
        events: [{ type: 'ai.skills.changed@1', payload: { id: parsed.id } }] } };
  };
  const isImport=(value:unknown,version:2|3):value is AISkillImportV2|AISkillImportV3=>isRecord(value)&&value.version===version&&typeof value.markdown==='string'&&value.markdown.length<=(version===3?64000:16000)&&Array.isArray(value.files)&&value.files.length<=24&&value.files.every(file=>isRecord(file)&&typeof file.path==='string'&&typeof file.text==='string'&&(file.encoding===undefined||version===3&&file.encoding==='base64')&&Object.keys(file).every(key=>(version===3?['path','text','encoding']:['path','text']).includes(key)))&&(value.expectedRevision===undefined||Number.isSafeInteger(value.expectedRevision)&&Number(value.expectedRevision)>0)&&Object.keys(value).every(key=>['version','markdown','files','expectedRevision'].includes(key));
  context.commands.register({type:'ai.skills.import@2',validate:(value):value is AISkillImportV2=>isImport(value,2),handle:installPackage});
  context.commands.register({type:'ai.skills.import@3',validate:(value):value is AISkillImportV3=>isImport(value,3),handle:installPackage});
  context.commands.register({type:'ai.skills.import@1',validate:(value):value is AISkillImport=>isRecord(value) && value.version===1 &&
    typeof value.markdown==='string' && value.markdown.length<=16_000 && (value.expectedRevision===undefined || Number.isSafeInteger(value.expectedRevision) && Number(value.expectedRevision)>0) &&
    Object.keys(value).every(key=>['version','markdown','expectedRevision'].includes(key)),handle:input=>{
      const parsed=parseAISkillPackage(input.markdown);const current=installedAISkills(context);const previous=current.find(skill=>skill.id===parsed.id);
      if(previous && previous.revision!==input.expectedRevision)throw new Error('已安装同名技能，请核对当前版本后再更新');
      if(previous?.format===2)throw new Error('此技能包含标准格式或附属资料，请使用新版目录导入更新');
      if(!previous && input.expectedRevision!==undefined)throw new Error('待更新的技能已移除，请重新导入');
      if(!previous && current.length>=48)throw new Error('最多安装 48 个技能，请先移除不用的技能');
      if(previous){const old=previous.packageVersion!.split('.').map(Number);const next=parsed.packageVersion!.split('.').map(Number);const differing=next.findIndex((part,i)=>part!==old[i]);
        if(differing<0 || next[differing]!<old[differing]!)throw new Error('更新版本必须高于已安装版本');}
      const oldRecord=context.store.readValue<{revision?:number}>(AI_SKILL_PACKAGE_NAMESPACE,parsed.id);
      const {instructions,...descriptor}={...parsed,revision:(oldRecord?.revision ?? 0)+1};
      return {result:descriptor,transaction:{label:'安装或更新 AI 技能',history:false,patches:[{op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:parsed.id,value:{...descriptor,instructions}}],events:[{type:'ai.skills.changed@1',payload:{id:parsed.id}}]}};
    }});
  context.commands.register({type:'ai.skills.remove@1',validate:(value):value is AISkillRemove=>isRecord(value) && value.version===1 && typeof value.id==='string' &&
    Number.isSafeInteger(value.expectedRevision) && Object.keys(value).every(key=>['version','id','expectedRevision'].includes(key)),handle:input=>{
      const skill=installedAISkills(context).find(skill=>skill.id===input.id);if(!skill || skill.revision!==input.expectedRevision)throw new Error('技能版本已变化，请刷新后重试');
      const builtin=BUILTIN_SKILL_IDS.includes(input.id);
      return {transaction:{label:builtin?'恢复内置技能规则':'移除 AI 技能',history:false,patches:[{op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:input.id,value:{revision:skill.revision+1,removed:true,...builtin?{builtinOverride:{version:1,baseRevision:1}}:{}}},...builtin?[]:removeReferences?.(input.id) ?? []],events:[{type:'ai.skills.changed@1',payload:{id:input.id}}]}};
    }});
}

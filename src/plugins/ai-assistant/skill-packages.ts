import { createId,isRecord,type CommandOutcome,type PluginContext } from '../../core/contracts.ts';
import type { AIRoleDefinition,AISkillCreateV2,AISkillUpdateV2,AISkillCreateV3,AISkillDescriptor,AISkillFile,AISkillImportV3,AISkillRemove,AISkillSaveBundle, } from '../../protocols/ai-skills.ts';
import type { PatchOperation } from '../../protocols/state.ts';
import { BUILTIN_SKILLS,BUILTIN_SKILL_IDS,builtinSkillRevision } from './builtin-skills.ts';
import { isRoleDefinition,isSkillAutomation,roleInstructions } from './role-definitions.ts';
import { ensureSkillLayout,skillBundleFromRecord,validateSkillLayout } from './skill-bundle-layout.ts';
import { adaptImportedSkill } from './skill-import-adapter.ts';
import { parseStandardSkill,validateSkillFiles } from './skill-package-format.ts';

export { BUILTIN_SKILL_IDS } from './builtin-skills.ts';

export const AI_SKILL_PACKAGE_NAMESPACE = 'aiSkillPackages';
export interface InstalledAISkill extends AISkillDescriptor {
  instructions: string; format: 2; files?: AISkillFile[]; metadata?: Record<string,string>;
  license?: string; compatibility?: string; declaredTools?: string;
  builtinOverride?: { version: 1; baseRevision: number };
  role?: AIRoleDefinition;
  frontmatter?:Record<string,unknown>;
}
export function installedAISkills(context: PluginContext): InstalledAISkill[] {
  return Object.values(context.store.readNamespace<InstalledAISkill>(AI_SKILL_PACKAGE_NAMESPACE)).filter(value=>isRecord(value) &&
    value.version===1 && value.format===2 && value.provider==='ai-assistant' && typeof value.id==='string' && typeof value.instructions==='string' &&
    Number.isSafeInteger(value.revision) && Number(value.revision)>0).slice(0,48);
}

export function registerAISkillPackages(context: PluginContext, removeReferences?: (id:string)=>PatchOperation[]): void {
  const draftKey=(v:unknown):v is Record<string,unknown>&{key:string}=>isRecord(v)&&typeof v.key==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/u.test(v.key);
  const validDraft=(v:unknown):v is import('../../protocols/ai-skills.ts').AISkillDraft=>{
    if(!isRecord(v)||typeof v.markdown!=='string'||v.markdown.length>32000||!Array.isArray(v.files)||v.files.length>28||v.id!==undefined&&(typeof v.id!=='string'||v.id.length>100)||v.expectedRevision!==undefined&&(!Number.isSafeInteger(v.expectedRevision)||Number(v.expectedRevision)<1))return false;
    try{validateSkillFiles(v.files);return true;}catch{return false;}
  };
  context.queries.register({type:'ai.skills.draft@1',validate:draftKey,handle:async input=>{
    const asset=await context.queries.ask('system.personalAssets.get',{key:'skill-draft@1/'+input.key});if(!asset)return undefined;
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
    if(instructions.length>12000)throw new Error('角色规则超过长度上限');
    const previous=context.store.readValue<{revision?:number}>(AI_SKILL_PACKAGE_NAMESPACE,input.id);
    const record:InstalledAISkill={...(installed??{}),version:1,id:input.id,provider:'ai-assistant',name:input.name.trim(),description:input.description.trim(),instructions,revision:Math.max(installed?.revision??builtinSkillRevision(builtin),previous?.revision??0)+1,installed:true,automation:structuredClone(input.automation),format:2,files:installed?.files??[],...builtin?{builtinOverride:{version:1,baseRevision:1}}:{}};
    if(input.role)record.role=structuredClone(input.role);else delete record.role;
    const descriptor:AISkillDescriptor={version:1,id:record.id,provider:record.provider,name:record.name,description:record.description,revision:record.revision,installed:true,packageVersion:record.packageVersion,automation:record.automation};
    return {result:descriptor,transaction:{label:'保存角色规则与能力',history:false,patches:[{op:'set' as const,domain:'workspace' as const,namespace:AI_SKILL_PACKAGE_NAMESPACE,key:input.id,value:record}],events:[{type:'ai.skills.changed@1',payload:{id:input.id}}]}};
  }});
  const installPackage=(input:AISkillImportV3):CommandOutcome<AISkillDescriptor>=>{
      input={...input,...adaptImportedSkill(input)};
      validateSkillLayout(input);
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
  const isImport=(value:unknown):value is AISkillImportV3=>isRecord(value)&&value.version===3&&typeof value.markdown==='string'&&value.markdown.length<=64000&&Array.isArray(value.files)&&value.files.length<=24&&value.files.every(file=>isRecord(file)&&typeof file.path==='string'&&typeof file.text==='string'&&(file.encoding===undefined||file.encoding==='base64')&&Object.keys(file).every(key=>['path','text','encoding'].includes(key)))&&(value.expectedRevision===undefined||Number.isSafeInteger(value.expectedRevision)&&Number(value.expectedRevision)>0)&&Object.keys(value).every(key=>['version','markdown','files','expectedRevision'].includes(key));
  context.commands.register({type:'ai.skills.import@3',validate:(value):value is AISkillImportV3=>isImport(value),handle:installPackage});


}

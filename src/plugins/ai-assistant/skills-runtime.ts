import {
  LEGACY_AI_AUTOMATION_CAPABILITIES,
  isAISkillCompatibility,
  type AISkillAutomation,
  type AISkillCatalogContribution,
  type AISkillCatalogContributionV2,
  MAX_AI_SKILL_CATALOG,
  type AISkillDescriptor,
  type AISkillReadContribution,
  type AISkillReadRequest,
  type AISkillResourceReadRequest,
  type AISkillResourceReadContribution,
} from '../../protocols/ai-skills.ts';
import { BUILTIN_SKILLS,builtinSkillRevision } from "./builtin-skills.ts";
import { isRecord, type PluginContext } from '../../core/contracts.ts';
import {
  AI_SKILL_PACKAGE_NAMESPACE,
  installedAISkills,
  registerAISkillPackages,
  type InstalledAISkill,
} from './skill-packages.ts';
import type { PatchOperation } from '../../protocols/state.ts';
import { skillResourcePath, parseStandardSkill } from './skill-package-format.ts';
import { isRoleDefinition, isSkillAutomation } from './role-definitions.ts';
import { roleCapabilities } from './role-access.ts';
import {skillBundleFromRecord,requiredSkillResources} from './skill-bundle-layout.ts';
import {inspectSkillCompatibility} from './skill-import-adapter.ts';

const OWNER = 'ai-assistant';
function installedDescriptor(skill: InstalledAISkill): AISkillDescriptor {
  const builtin=BUILTIN_SKILLS.find(item=>item.id===skill.id);
  return {version:1,id:skill.id,provider:skill.provider,revision:skill.revision,name:skill.name,description:skill.description,packageVersion:skill.packageVersion,installed:true,automation:skill.automation??(builtin&&'automation'in builtin?builtin.automation:undefined)};
}

export function registerAISkills(context: PluginContext, removeReferences?: (id:string)=>PatchOperation[]): void {
  registerAISkillPackages(context,removeReferences);
  const descriptor = (skill: typeof BUILTIN_SKILLS[number]): AISkillDescriptor => ({ version: 1, provider: OWNER, revision: builtinSkillRevision(skill),
    id: skill.id, name: skill.name, description: skill.description,...'packageVersion'in skill?{packageVersion:skill.packageVersion}:{},...'automation'in skill?{automation:skill.automation}:{} });
  const collect=(input:unknown,version:number):AISkillAutomation=>{if(!isRecord(input)||input.version!==version||Object.keys(input).some(key=>!['version','skillIds'].includes(key))||!Array.isArray(input.skillIds)||input.skillIds.length>3||input.skillIds.some(id=>typeof id!=='string'||id.length>100))throw new Error('角色能力请求无效');const capabilities=roleCapabilities(context,{skillIds:input.skillIds as string[]});return {version:capabilities.some(capability=>!LEGACY_AI_AUTOMATION_CAPABILITIES.includes(capability as typeof LEGACY_AI_AUTOMATION_CAPABILITIES[number]))?3:capabilities.some(capability=>!['read','inputs','plan','run'].includes(capability))?2:1,capabilities};};
  context.capabilities.provide<{version:2;skillIds:string[]},AISkillAutomation>({key:'ai.skills.automation@2',invoke:input=>{return collect(input,2);}});
  context.capabilities.provide<{version:1;skillIds:string[]},{version:1|2;capabilities:import('../../protocols/ai-skills.ts').AIAutomationCapability[]}>({key:'ai.skills.automation@1',invoke:input=>{const profile=collect(input,1);return {version:profile.version===3?2:profile.version,capabilities:profile.capabilities.filter(capability=>LEGACY_AI_AUTOMATION_CAPABILITIES.includes(capability as typeof LEGACY_AI_AUTOMATION_CAPABILITIES[number]))};}});
  const catalog=()=>{const installed=installedAISkills(context);return [...BUILTIN_SKILLS.filter(skill=>!context.store.readValue?.<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,skill.id)?.hidden).map(skill=>{const override=installed.find(item=>item.id===skill.id&&item.builtinOverride?.version===1);return override?installedDescriptor(override):descriptor(skill);}),...installed.filter(skill=>!BUILTIN_SKILLS.some(builtin=>builtin.id===skill.id)).map(installedDescriptor)];};
  context.capabilities.provide<undefined,AISkillCatalogContribution>({key:'ai.skills.catalog@1',invoke:()=>({version:1,provider:OWNER,skills:catalog().slice(0,64)})});
  context.capabilities.provide<undefined,AISkillCatalogContributionV2>({key:'ai.skills.catalog@2',invoke:()=>({version:2,provider:OWNER,skills:catalog()})});
  context.capabilities.provide<AISkillReadRequest, AISkillReadContribution>({ key: 'ai.skills.read@1', invoke: input => {
    if (!isRecord(input) || input.version !== 1 || typeof input.id !== 'string' || !Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 1 || Object.keys(input).some(key => !['version', 'id', 'expectedRevision'].includes(key))) {
      throw new Error('技能读取参数或修订无效');
    }
    const installed=installedAISkills(context).find(skill=>skill.id===input.id);
    if(installed){if(installed.revision!==input.expectedRevision)throw new Error('技能修订已变化，请重新准备任务');
      const bundle=skillBundleFromRecord(installed),parsed=parseStandardSkill(bundle.markdown);
      return {version:1,handled:true,skill:installedDescriptor(installed),instructions:parsed.instructions,metadata:parsed.metadata,compatibilityReport:inspectSkillCompatibility(bundle),resources:bundle.files.map(file=>({path:file.path,length:file.text.length,...file.encoding?{encoding:file.encoding}:{}}))};}
    const skill = context.store.readValue?.<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,input.id)?.hidden?undefined:BUILTIN_SKILLS.find(skill => skill.id === input.id);
    if (skill && input.expectedRevision !== builtinSkillRevision(skill)) throw new Error('技能修订已变化，请重新准备任务');
    return skill ? { version: 1, handled: true, skill: descriptor(skill), instructions: skill.instructions,metadata:skill.metadata?{...skill.metadata}:undefined,resources:skill.files.map(file=>({path:file.path,length:file.text.length})) } : { version: 1, handled: false };
  } });
  context.capabilities.provide<AISkillResourceReadRequest,AISkillResourceReadContribution>({ key: 'ai.skills.resourceRead@1', invoke: (input, signal) => {
    signal?.throwIfAborted();
    if (!isRecord(input) || input.version !== 1 || typeof input.id !== 'string' || typeof input.path !== 'string' ||
      !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1 ||
      Object.keys(input).some(key=>!['version','id','expectedRevision','path','start','length'].includes(key)) ||
      (input.start!==undefined && (!Number.isSafeInteger(input.start)||input.start<0)) ||
      (input.length!==undefined && (!Number.isSafeInteger(input.length)||input.length<1||input.length>8192))) throw new Error('技能资料读取参数无效');
    const path=skillResourcePath(input.path); const skill=installedAISkills(context).find(skill=>skill.id===input.id)??(context.store.readValue?.<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,input.id)?.hidden?undefined:BUILTIN_SKILLS.find(skill=>skill.id===input.id));
    if(!skill)return {version:1,handled:false};
    const revision='revision'in skill?skill.revision:1;
    if(revision!==input.expectedRevision)throw new Error('技能资料修订已变化，请重新准备任务');
    const file=skillBundleFromRecord(skill).files.find(file=>file.path===path);if(!file)throw new Error('此资料未随技能导入，不能读取目录外文件');
    if(file.encoding==='base64')throw new Error('此文件为二进制附件，已保留供导出，不能作为文本读取或执行');
    const start=input.start??0;return {version:1,handled:true,provider:OWNER,id:skill.id,revision,path,start,totalCharacters:file.text.length,text:file.text.slice(start,start+(input.length??4096))};
  } });
}

export function isAISkillDescriptor(value: unknown): value is AISkillDescriptor {
  return isRecord(value) && value.version === 1 && typeof value.id === 'string' && /^[a-zA-Z0-9._/-]{1,100}$/u.test(value.id) &&
    typeof value.provider === 'string' && /^[a-zA-Z0-9._-]{1,100}$/u.test(value.provider) && Number.isSafeInteger(value.revision) && Number(value.revision) > 0 &&
    typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 80 &&
    typeof value.description === 'string' && value.description.length > 0 && value.description.length <= 1024;
}

export async function readAISkillCatalog(context: { capabilities: Pick<PluginContext['capabilities'], 'requestAll'> }, signal?: AbortSignal): Promise<AISkillDescriptor[]> {
  const [modern,legacy]=await Promise.all([
    context.capabilities.requestAll<AISkillCatalogContributionV2>('ai.skills.catalog@2',undefined,signal),
    context.capabilities.requestAll<AISkillCatalogContribution>('ai.skills.catalog@1',undefined,signal),
  ]);
  signal?.throwIfAborted();
  const upgrades=modern.filter(item=>item?.version===2&&typeof item.provider==='string'&&Array.isArray(item.skills));
  const contributions=[...upgrades,...legacy.filter(item=>item?.version===1&&typeof item.provider==='string'&&Array.isArray(item.skills)&&!upgrades.some(next=>next.provider===item.provider))];
  if(contributions.some(item=>item.skills.length>(item.version===2?MAX_AI_SKILL_CATALOG:64)))throw new Error('技能目录超过协议限额，未截断或隐藏技能');
  const skills = contributions.flatMap(item => item.skills.filter(skill => isAISkillDescriptor(skill) && skill.provider === item.provider))
    .sort((a, b) => a.id.localeCompare(b.id) || a.provider.localeCompare(b.provider));
  // Ambiguous identities are unavailable; installing order must never select a different workflow.
  const unambiguous=skills.filter(skill=>skills.filter(item=>item.id===skill.id).length===1);
  if(unambiguous.length>MAX_AI_SKILL_CATALOG)throw new Error('技能目录合计超过限额，请停用部分来源后重试');
  return unambiguous;
}

export async function readAISkill(context: PluginContext, skill: AISkillDescriptor, signal: AbortSignal): Promise<string> {
  return (await readAISkillDetails(context, skill, signal)).instructions!;
}
export interface ResolvedAISkillDetails extends AISkillReadContribution {ruleParts:Array<{path:string;text:string}>}
export async function readAISkillDetails(context: PluginContext, skill: AISkillDescriptor, signal: AbortSignal): Promise<ResolvedAISkillDetails> {
  const reads = await context.capabilities.requestAll<AISkillReadContribution>('ai.skills.read@1', {
    version: 1, id: skill.id, expectedRevision: skill.revision,
  } satisfies AISkillReadRequest, signal);
  signal.throwIfAborted();
  const details=validateAISkillDetails(reads,skill);
  if(details.compatibilityReport?.status==='missing')throw new Error(`技能 ${skill.id} 尚需适配：${[...details.compatibilityReport.missingResources,...details.compatibilityReport.unsupportedCapabilities].join('、')}`);
  let instructions=details.instructions!;const ruleParts=[{path:'SKILL.md',text:instructions}];
  for(const path of requiredSkillResources(details.metadata)){
    const resource=details.resources?.find(file=>file.path===path&&!file.encoding);if(!resource)throw new Error('必读技能文件缺失：'+path);
    const pieces:string[]=[];
    for(let start=0;start<resource.length;start+=8192){
      const results=await context.capabilities.requestAll<AISkillResourceReadContribution>('ai.skills.resourceRead@1',{version:1,id:skill.id,expectedRevision:skill.revision,path,start,length:Math.min(8192,resource.length-start)},signal);
      signal.throwIfAborted();const matches=results.filter(value=>value.handled&&value.provider===skill.provider&&value.id===skill.id&&value.revision===skill.revision&&value.path===path&&value.start===start&&value.totalCharacters===resource.length&&typeof value.text==='string');
      if(matches.length!==1||matches[0]!.text!.length!==Math.min(8192,resource.length-start))throw new Error('必读技能资料已变化或不完整：'+path);
      pieces.push(matches[0]!.text!);
    }
    const text=pieces.join('');ruleParts.push({path,text});instructions+='\n\n--- '+path+' ---\n'+text;
  }
  return {...details,instructions,ruleParts};
}

/** Used by both generation and the user-opened skill inspector. */
export function validateAISkillDetails(reads:AISkillReadContribution[],skill:AISkillDescriptor):AISkillReadContribution {
  const matches = reads.filter(item => item?.version === 1 && item.handled && isAISkillDescriptor(item.skill) &&
    item.skill.id === skill.id && item.skill.provider === skill.provider && item.skill.revision === skill.revision);
  if (matches.length !== 1 || typeof matches[0]!.instructions !== 'string' || !matches[0]!.instructions.trim() || matches[0]!.instructions.length > 24_000) {
    throw new Error('技能不可用、修订已变化或内容超过预算，请重新准备任务');
  }
  const resources=matches[0]!.resources;
  if(matches[0]!.compatibilityReport!==undefined&&!isAISkillCompatibility(matches[0]!.compatibilityReport))throw new Error('未知或无效的技能兼容报告，原数据已保留');
  if(matches[0]!.role!==undefined&&!isRoleDefinition(matches[0]!.role))throw new Error('角色配置版本或内容无效');
  if(matches[0]!.skill?.automation!==undefined&&!isSkillAutomation(matches[0]!.skill!.automation))throw new Error('角色能力版本或内容无效');
  if(resources!==undefined&&(!Array.isArray(resources)||resources.length>24||resources.some(file=>!isRecord(file)||typeof file.path!=='string'||
    !Number.isSafeInteger(file.length)||file.length<0||file.length>64_000)))throw new Error('技能资料目录无效或超过预算');
  for(const resource of resources??[])skillResourcePath(resource.path);
  return matches[0]!;
}

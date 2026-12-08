import type {PluginContext} from '../../../core/contracts.ts';
import type {CollaborationCard} from '../../../protocols/ai-collaboration.ts';
import type {AISkillDescriptor,AISkillResourceReadContribution} from '../../../protocols/ai-skills.ts';
import {isSkillOutputContract,type SkillOutputContract} from '../../../protocols/skill-output-contract.ts';
import {assertSkillContractsCompatible} from '../../../protocols/skill-contract-intersection.ts';
import {isAssistantContextPolicy,type AssistantContextPolicy,type AssistantSourceCategory} from '../../../protocols/assistant-context.ts';
import {readAISkillCatalog,readAISkillDetails,type ResolvedAISkillDetails} from '../skills-runtime.ts';
import {skillResourcePath} from '../skill-package-format.ts';
import {isSkillAcceptanceContract} from '../../../protocols/skill-acceptance.ts';
import type {SelectedAcceptance} from './acceptance.ts';

export interface AssistantRules {catalog:AISkillDescriptor[];details:Map<string,ResolvedAISkillDetails>;contracts:SkillOutputContract[];policy:AssistantContextPolicy;acceptance:SelectedAcceptance[]}
export async function readSkillJSONAsset(context:PluginContext,skill:AISkillDescriptor,details:ResolvedAISkillDetails,path:string,signal:AbortSignal):Promise<unknown>{
  path=skillResourcePath(path);const resource=details.resources?.find(r=>r.path===path&&!r.encoding);
  if(!resource||resource.length>16000)throw new Error(`技能 ${skill.id} 的契约文件缺失或超过16000字符：${path}`);
  const loaded=details.ruleParts.find(part=>part.path===path);if(loaded)return JSON.parse(loaded.text);
  const pieces:string[]=[];
  for(let start=0;start<resource.length;start+=8192){
    const length=Math.min(8192,resource.length-start),reads=await context.capabilities.requestAll<AISkillResourceReadContribution>('ai.skills.resourceRead@1',{version:1,id:skill.id,expectedRevision:skill.revision,path,start,length},signal);
    signal.throwIfAborted();const matches=reads.filter(r=>r.handled&&r.provider===skill.provider&&r.id===skill.id&&r.revision===skill.revision&&r.path===path&&r.start===start&&r.totalCharacters===resource.length&&r.text?.length===length);
    if(matches.length!==1)throw new Error('技能契约已变化或读取不完整：'+path);pieces.push(matches[0]!.text!);
  }
  return JSON.parse(pieces.join(''));
}
export function mergeContextPolicies(values:Array<{id:string;policy:AssistantContextPolicy}>):AssistantContextPolicy{
  const merged:AssistantContextPolicy={version:1,sources:{}};
  for(const entry of values){
    if(!isAssistantContextPolicy(entry.policy))throw new Error(`技能 ${entry.id} 的上下文契约不受支持`);
    for(const category of ['flow','reference','memory'] as AssistantSourceCategory[]){
      const rule=entry.policy.sources?.[category];if(!rule)continue;const old=merged.sources![category];
      if(!old)merged.sources![category]={...rule};else{
        const coverage=old.coverage==='full'||rule.coverage==='full'?'full':'excerpt';
        merged.sources![category]={coverage,minSources:Math.max(old.minSources??0,rule.minSources??0),weight:Math.max(old.weight??1,rule.weight??1),...coverage==='excerpt'?{maxCharacters:Math.min(old.maxCharacters??48000,rule.maxCharacters??48000)}:{}};
      }
    }
    if(entry.policy.output){const old=merged.output;merged.output={minimumTokens:Math.max(old?.minimumTokens??512,entry.policy.output.minimumTokens??512),...old?.preferredTokens!==undefined||entry.policy.output.preferredTokens!==undefined?{preferredTokens:Math.max(old?.preferredTokens??0,entry.policy.output.preferredTokens??0)}:{}};}
  }
  if(merged.output?.preferredTokens!==undefined&&merged.output.preferredTokens<merged.output.minimumTokens!)merged.output.preferredTokens=merged.output.minimumTokens;
  return merged;
}
export async function readAssistantRules(context:PluginContext,card:CollaborationCard,signal:AbortSignal,cache?:{catalog:AISkillDescriptor[];details:Map<string,ResolvedAISkillDetails>}):Promise<AssistantRules>{
  if(!card.agentOptions.skillIds.length)throw new Error('助手卡执行前必须选择技能');
  const available=cache?.catalog??await readAISkillCatalog(context,signal),details=new Map<string,ResolvedAISkillDetails>(),catalog:AISkillDescriptor[]=[],contracts:SkillOutputContract[]=[],contractEntries:Array<{id:string;contract:SkillOutputContract}>=[],policies:Array<{id:string;policy:AssistantContextPolicy}>=[];
  const acceptance:SelectedAcceptance[]=[];
  for(const id of card.agentOptions.skillIds){
    const skill=available.find(s=>s.id===id);if(!skill)throw new Error(`所选技能 ${id} 已不可用，请重新选择`);
    const detail=cache?.details.get(id)??await readAISkillDetails(context,skill,signal);cache?.details.set(id,detail);details.set(id,detail);catalog.push(skill);
    const output=detail.metadata?.['echo8-output-contract'];if(output){const value=await readSkillJSONAsset(context,skill,detail,output,signal);if(!isSkillOutputContract(value))throw new Error('技能成果结构契约版本或定义不受支持；数组最多2000项');contracts.push(value);contractEntries.push({id,contract:value});if(value.version>=2&&value.acceptance)acceptance.push({skillId:id,contract:value.acceptance});}
    const path=detail.metadata?.['echo8-context-contract'];if(path){const value=await readSkillJSONAsset(context,skill,detail,path,signal);if(!isAssistantContextPolicy(value))throw new Error(`技能 ${id} 的上下文契约版本或定义不受支持`);policies.push({id,policy:value});}
    const acceptancePath=detail.metadata?.['echo8-acceptance-contract'];if(acceptancePath){if(acceptance.some(c=>c.skillId===id))throw new Error('技能重复声明资料与验收契约');const value=await readSkillJSONAsset(context,skill,detail,acceptancePath,signal);if(!isSkillAcceptanceContract(value))throw new Error(`技能 ${id} 的资料与验收契约版本或定义不受支持，原文件已保留`);acceptance.push({skillId:id,contract:value});}
  }
  assertSkillContractsCompatible(contractEntries);
  if(acceptance.reduce((n,c)=>n+c.contract.checks.length,0)>32)throw new Error('所选技能合计最多32项证据验收要求，请拆分助手卡');
  return {catalog,details,contracts,policy:mergeContextPolicies(policies),acceptance};
}

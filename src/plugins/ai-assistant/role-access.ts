import type { PluginContext } from '../../core/contracts.ts';
import type { AIAgentOptions } from '../../protocols/ai-agent.ts';
import type { AIAutomationCapability } from '../../protocols/ai-skills.ts';
import { AI_SKILL_PACKAGE_NAMESPACE,installedAISkills } from './skill-packages.ts';
import { BUILTIN_SKILLS } from './builtin-skills.ts';
import { isSkillAutomation } from './role-definitions.ts';
import {hasAutomationCapability,isCanvasAutomation,AUTOMATION_CHOICES} from './automation-capabilities.ts';
import {readToolsAccess} from './tools-access.ts';

/** Only locally owned, explicitly configured metadata grants tools; imported prose never does. */
export function roleCapabilities(context:PluginContext,options?:Pick<AIAgentOptions,'skillIds'>,sessionId?:string):AIAutomationCapability[] {
  if(sessionId)return readToolsAccess(context,sessionId).enabled?AUTOMATION_CHOICES.map(choice=>choice.id):[];
  const installed=context.store?installedAISkills(context):[];
  const capabilities=new Set<AIAutomationCapability>();
  for(const id of options?.skillIds??[]){
    if(context.store?.readValue<{hidden?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,id)?.hidden)continue;
    const local=installed.find(skill=>skill.id===id),builtin=BUILTIN_SKILLS.find(skill=>skill.id===id);
    const automation=local?.automation??(builtin&&'automation'in builtin?builtin.automation:undefined);
    if(isSkillAutomation(automation))for(const capability of automation.capabilities)capabilities.add(capability);
  }
  if([...capabilities].some(capability=>['inputs','plan','run'].includes(capability)||capability.startsWith('run-')))capabilities.add('read');
  if(['text-edit','connections','groups','appearance','delete'].some(capability=>capabilities.has(capability as AIAutomationCapability)))capabilities.add('canvas-read');
  if([...capabilities].some(capability=>isCanvasAutomation(capability)&&!['canvas-read','text-edit','connections','groups','appearance','delete'].includes(capability)))capabilities.add('canvas-query');
  return [...capabilities];
}
export async function admittedRoleCapabilities(context:PluginContext,options:AIAgentOptions|undefined,signal:AbortSignal,sessionId?:string):Promise<AIAutomationCapability[]> {
  if(sessionId){signal.throwIfAborted();const access=await context.queries.ask<import('../../protocols/ai-agent.ts').AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId});signal.throwIfAborted();return access.enabled?AUTOMATION_CHOICES.map(choice=>choice.id):[];}
  if(!options?.skillIds.length)return [];
  const result=await context.capabilities.request<import('../../protocols/ai-skills.ts').AISkillAutomation>('ai.skills.automation@2',{version:2,skillIds:options.skillIds},signal);
  if(!isSkillAutomation(result))throw new Error('角色能力配置不可用');
  return result.capabilities;
}
export const automationToolCapability:Readonly<Record<string,AIAutomationCapability>>={
  read_collaboration:'read',read_collaboration_trace:'read',read_collaboration_content:'read',create_collaboration_inputs:'inputs',plan_collaboration:'plan',update_collaboration_task:'plan',control_collaboration:'run',
};
export function allowsAutomationTool(capabilities:AIAutomationCapability[],name:string,action?:string):boolean{
  if(name!=='control_collaboration')return capabilities.includes(automationToolCapability[name]!);
  const mapping:Record<string,AIAutomationCapability>={start:'run-start',pause:'run-pause',resume:'run-pause',retry:'run-retry',publish:'run-publish',cancel:'run-cancel'};
  return action?!!mapping[action]&&hasAutomationCapability(capabilities,mapping[action]!):Object.values(mapping).some(capability=>hasAutomationCapability(capabilities,capability));
}

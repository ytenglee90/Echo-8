import type { PluginContext, PatchOperation } from '../../core/contracts.ts';
import type { AIPromptTemplateCatalog, AISessionRecord } from '../../protocols/ai.ts';
import { AI_UI_NAMESPACE, type AssistantSessionSettings } from './assistant-workspace.ts';
import { AI_SKILL_PACKAGE_NAMESPACE, type InstalledAISkill } from './skill-packages.ts';
import { AI_SESSION_NAMESPACE } from './transcript-storage.ts';
import type { AIAssistantInstanceState } from './types.ts';

declare module '../../protocols/commands.ts' { interface ApplicationCommandMap { 'ai.skills.mergePrompts@1': CommandContract } }
export function promptSkillId(id:string) { let hash=2166136261;for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);return 'prompt-'+(hash>>>0).toString(16); }
/** Old template records remain readable for older builds; current users see one skills library. */
export function registerPromptSkillMigration(context:PluginContext,read:()=>AIPromptTemplateCatalog){
  context.commands.register({type:'ai.skills.mergePrompts@1',handle:()=>{
    const catalog=read(), patches:PatchOperation[]=[];
    if(!catalog.templates.length)return {};
    const ids=new Map(catalog.templates.filter(t=>!context.store.readValue<{removed?:boolean}>(AI_SKILL_PACKAGE_NAMESPACE,promptSkillId(t.id))?.removed).map(t=>[t.id,promptSkillId(t.id)]));
    for(const t of catalog.templates){const id=ids.get(t.id);if(!id)continue;const old=context.store.readValue<InstalledAISkill>(AI_SKILL_PACKAGE_NAMESPACE,id);
      if(old&&old.metadata?.legacyPromptId!==t.id)throw new Error('旧角色与现有技能身份冲突，原数据已保留');
      if(old?.metadata?.legacyPromptRevision===String(t.updatedAt))continue;
      const record:InstalledAISkill={version:1,id,provider:'ai-assistant',name:t.name,description:'自定义角色工作方式',revision:(old?.revision??0)+1,installed:true,
        instructions:[t.systemInstruction,t.userInstruction].filter(Boolean).join('\n\n'),metadata:{legacyPromptId:t.id,legacyPromptRevision:String(t.updatedAt)}};
      patches.push({op:'set',domain:'workspace',namespace:AI_SKILL_PACKAGE_NAMESPACE,key:id,value:record});
    }
    const settings={...context.store.readValue<Record<string,AssistantSessionSettings>>(AI_UI_NAMESPACE,'sessionSettings')??{}};
    const assistants=context.store.readValue<AIAssistantInstanceState[]>(AI_UI_NAMESPACE,'assistants')??[];
    const sessions=context.store.readNamespace<Record<string,AISessionRecord>>(AI_SESSION_NAMESPACE);
    const adapt=<T extends AssistantSessionSettings>(value:T):T=>{
      const prompt=value.promptTemplateId??catalog.activeTemplateId,id=prompt&&ids.get(prompt);if(!id)return value;
      const options=value.agentOptions??{version:1 as const,mode:'auto' as const,skillIds:[]};
      if(options.skillIds.length>=3&&!options.skillIds.includes(id))return {...value,promptTemplateId:prompt};
      return {...value,promptTemplateId:undefined,agentOptions:{...options,skillIds:[...new Set([...options.skillIds,id])]}};
    };
    for(const id of Object.keys(sessions))settings[id]=adapt(settings[id]??{});
    const next=assistants.map(adapt);
    for(const [key,value] of [['sessionSettings',settings],['assistants',next]] as const)if(JSON.stringify(context.store.readValue(AI_UI_NAMESPACE,key))!==JSON.stringify(value))patches.push({op:'set',domain:'workspace',namespace:AI_UI_NAMESPACE,key,value});
    if(catalog.activeTemplateId)patches.push({op:'delete',domain:'workspace',namespace:AI_UI_NAMESPACE,key:'activePromptTemplateId'});
    return patches.length?{transaction:{label:'将角色模板合并到技能库',history:false,patches,events:[{type:'ai.skills.changed@1',payload:{}}]}}:{};
  }});
  context.events.subscribe('ai.prompt.configuration.changed',()=>context.commands.defer('ai.skills.mergePrompts@1'));
  context.commands.defer('ai.skills.mergePrompts@1');
}

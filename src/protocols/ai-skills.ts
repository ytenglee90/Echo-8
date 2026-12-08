export const LEGACY_AI_AUTOMATION_CAPABILITIES = ['read','inputs','plan','run','canvas-read','text-edit','connections','groups','appearance','delete'] as const;
export const AI_AUTOMATION_CAPABILITIES = [...LEGACY_AI_AUTOMATION_CAPABILITIES,"run-start","run-pause","run-retry","run-publish","run-cancel","canvas-query","text-read","node-create","textbox-create","node-rename","text-write","text-append","text-replace","node-presentation","connection-create","connection-edit","group-create","group-edit","node-move","node-resize","node-color","connection-color","group-color","canvas-background","theme","node-delete","connection-delete","group-remove","canvas-view","history-undo","history-redo"] as const;
export type AIAutomationCapability = typeof AI_AUTOMATION_CAPABILITIES[number];
export interface AISkillAutomation { version: 1|2|3; capabilities: AIAutomationCapability[] }
export interface AIRoleDefinition { version: 1; purpose: string; method: string; inputs: string; outputs: string }
export interface AISkillDescriptor {
  version: 1;
  id: string;
  provider: string;
  revision: number;
  name: string;
  description: string;
  packageVersion?: string;
  installed?: boolean;
  automation?: AISkillAutomation;
}
export interface AISkillImport { version: 1; markdown: string; expectedRevision?: number }
export interface AISkillFile { path: string; text: string; encoding?:'base64' }
export interface AISkillImportV2 { version: 2; markdown: string; files: AISkillFile[]; expectedRevision?: number }
export interface AISkillImportV3 { version:3;markdown:string;files:AISkillFile[];expectedRevision?:number }
export interface AISkillResourceDescriptor { path: string; length: number; encoding?:'base64' }
export interface AISkillResourceReadRequest { version: 1; id: string; expectedRevision: number; path: string; start?: number; length?: number }
export interface AISkillResourceReadContribution {
  version: 1; handled: boolean; provider?: string; id?: string; revision?: number; path?: string; start?: number; totalCharacters?: number; text?: string;
}
export interface AISkillRemove { version: 1; id: string; expectedRevision: number }
export interface AISkillUpdate { version: 1; id: string; expectedRevision: number; name: string; description: string; instructions: string }
export interface AISkillCreateV2 { version: 2; name: string; role: AIRoleDefinition; automation: AISkillAutomation }
export interface AISkillCreateV3 {version:3;name:string;description:string;instructions:string;automation:AISkillAutomation;copyFrom?:{id:string;expectedRevision:number}}
export interface AISkillExport {filename:string;markdown:string;files:AISkillFile[]}
export interface AISkillSaveBundle { version: 1; id?: string; expectedRevision?: number; markdown: string; files: AISkillFile[] }
export interface AISkillDraft {id?:string;expectedRevision?:number;markdown:string;files:AISkillFile[]}
export interface AISkillUpdateV2 { version: 2; id: string; expectedRevision: number; name: string; description: string; instructions: string; role?: AIRoleDefinition; automation: AISkillAutomation }
declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.skills.saveBundle@1': CommandContract<AISkillSaveBundle, AISkillDescriptor>;
    'ai.skills.draft.save@1': CommandContract<{key:string;draft:AISkillDraft|null}>;
    'ai.skills.persistPersonal@1':CommandContract<undefined,{saved:boolean}>;
    'ai.skills.restorePersonal@1':CommandContract<{id:string},{restored:boolean}>;
    'ai.skills.import@1': CommandContract<AISkillImport, AISkillDescriptor>;
    'ai.skills.import@2': CommandContract<AISkillImportV2, AISkillDescriptor>;
    'ai.skills.import@3': CommandContract<AISkillImportV3, AISkillDescriptor>;
    'ai.skills.remove@1': CommandContract<AISkillRemove>;
    'ai.skills.update@1': CommandContract<AISkillUpdate,AISkillDescriptor>;
    'ai.skills.create@2': CommandContract<AISkillCreateV2,AISkillDescriptor>;
    'ai.skills.update@2': CommandContract<AISkillUpdateV2,AISkillDescriptor>;
    'ai.skills.create@3': CommandContract<AISkillCreateV3,AISkillDescriptor>;
    'ai.skills.remove@2': CommandContract<AISkillRemove>;
    'ai.skills.restoreDefaults@1': CommandContract;
    'ai.skills.export@1': CommandContract<AISkillRemove,AISkillExport>;
  }
}
export interface AISkillCatalogContribution { version: 1; provider: string; skills: AISkillDescriptor[] }
/** v2 raises the bounded metadata catalog without changing selected-skill or resource budgets. */
export const MAX_AI_SKILL_CATALOG=128;
export interface AISkillCatalogContributionV2 {version:2;provider:string;skills:AISkillDescriptor[]}
export interface AISkillReadRequest { version: 1; id: string; expectedRevision: number }
export interface AISkillCompatibility {version:1;status:'ready'|'adapted'|'missing';missingResources:string[];unsupportedCapabilities:string[];originalPreserved:boolean}
export function isAISkillCompatibility(value:unknown):value is AISkillCompatibility{
  if(!value||typeof value!=='object')return false;const v=value as Record<string,unknown>;
  const list=(items:unknown,max:number)=>Array.isArray(items)&&items.length<=64&&items.every(item=>typeof item==='string'&&item.length>0&&item.length<=max);
  return v.version===1&&['ready','adapted','missing'].includes(String(v.status))&&typeof v.originalPreserved==='boolean'&&list(v.missingResources,240)&&list(v.unsupportedCapabilities,1024)&&
    ((v.status==='missing')===!!((v.missingResources as string[]).length+(v.unsupportedCapabilities as string[]).length));
}
export interface AISkillReadContribution {
  version: 1;
  handled: boolean;
  skill?: AISkillDescriptor;
  instructions?: string;
  resources?: AISkillResourceDescriptor[];
  role?: AIRoleDefinition;
  metadata?: Record<string,string>;
  compatibilityReport?:AISkillCompatibility;
}
declare module './messages.ts' {
  interface ApplicationQueryMap {'ai.skills.draft@1':MessageContract<{key:string},AISkillDraft|undefined>}
  interface ApplicationCapabilityMap {
    'ai.skills.catalog@1': MessageContract<undefined, AISkillCatalogContribution>;
    'ai.skills.catalog@2': MessageContract<undefined, AISkillCatalogContributionV2>;
    'ai.skills.read@1': MessageContract<AISkillReadRequest, AISkillReadContribution>;
    'ai.skills.resourceRead@1': MessageContract<AISkillResourceReadRequest, AISkillResourceReadContribution>;
    'ai.skills.automation@1': MessageContract<{version:1;skillIds:string[]},{version:1|2;capabilities:AIAutomationCapability[]}>;
    'ai.skills.automation@2': MessageContract<{version:2;skillIds:string[]},AISkillAutomation>;
  }
}

import { isRecord } from '../core/contracts.ts';
import type { CollaborationSource } from './ai-collaboration.ts';
import { isAssistantContextPolicy,type AssistantContextPolicy } from './assistant-context.ts';
import { isSkillAcceptanceContract,type SkillAcceptanceContract } from './skill-acceptance.ts';
import { assertSkillContractsCompatible } from './skill-contract-intersection.ts';
import { isSkillOutputContract,type SkillOutputContract } from './skill-output-contract.ts';

/** Immutable execution projection. Editable relationships remain owned by the canvas. */
export interface AssistantEnginePlan {
  version:1;
  graphRevision:number;
  scopeId:string;
  storageMode:'journal'|'session';
  cards:Array<{
    cardId:string;
    modelAdmission?:{version:1;mode:'catalog'|'adapter'};
    skills:Array<{id:string;revision:number}>;
    sources:CollaborationSource[];
    groups:Array<{id:string;memberIds:string[]}>;
    outputIds:string[];
    outputContracts?:SkillOutputContract[];
    contextPolicy?:AssistantContextPolicy;
    acceptance?:Array<{skillId:string;contract:SkillAcceptanceContract}>;
    provider?:{id:string;model:string;platform:string;contextWindowTokens?:number;configurationFingerprint?:string};
  }>;
}
export function isAssistantEnginePlan(value:unknown):value is AssistantEnginePlan {
  const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=200;
  const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
  const contracts=(v:unknown)=>{
    if(!Array.isArray(v)||v.length>3||!v.every(isSkillOutputContract))return false;
    try{assertSkillContractsCompatible(v.map((contract,i)=>({id:String(i),contract})));return true;}catch{return false;}
  };
  return isRecord(value)&&value.version===1&&id(value.scopeId)&&['journal','session'].includes(String(value.storageMode))&&count(value.graphRevision)&&Array.isArray(value.cards)&&value.cards.length<=100&&
    new Set(value.cards.map(c=>isRecord(c)&&c.cardId)).size===value.cards.length&&value.cards.every(c=>isRecord(c)&&id(c.cardId)&&
      (c.modelAdmission===undefined||isRecord(c.modelAdmission)&&c.modelAdmission.version===1&&['catalog','adapter'].includes(String(c.modelAdmission.mode))&&(c.modelAdmission.mode==='catalog'?isRecord(c.provider):c.provider===undefined))&&
      Array.isArray(c.skills)&&c.skills.length>0&&c.skills.length<=3&&new Set(c.skills.map(s=>isRecord(s)&&s.id)).size===c.skills.length&&c.skills.every(s=>isRecord(s)&&id(s.id)&&count(s.revision))&&
      Array.isArray(c.sources)&&c.sources.length<=2000&&c.sources.every(s=>isRecord(s)&&id(s.id)&&s.kind==='text'&&count(s.revision)&&count(s.length)&&typeof s.title==='string'&&
        (s.content===undefined||isRecord(s.content)&&s.content.version===1&&s.content.field==='title'&&count(s.content.nodeRevision)))&&
      Array.isArray(c.groups)&&c.groups.length<=33&&c.groups.every(g=>isRecord(g)&&id(g.id)&&Array.isArray(g.memberIds)&&g.memberIds.length<=2000&&g.memberIds.every(id))&&
      (c.outputContracts===undefined||contracts(c.outputContracts))&&(c.contextPolicy===undefined||isAssistantContextPolicy(c.contextPolicy))&&
      (c.acceptance===undefined||Array.isArray(c.acceptance)&&c.acceptance.length<=3&&new Set(c.acceptance.map(a=>isRecord(a)&&a.skillId)).size===c.acceptance.length&&c.acceptance.every(a=>isRecord(a)&&(c.skills as Array<{id:string}>).some(s=>s.id===a.skillId)&&isSkillAcceptanceContract(a.contract)))&&
      (!Array.isArray(c.outputContracts)||c.outputContracts.every(contract=>!isRecord(contract)||contract.acceptance===undefined||Array.isArray(c.acceptance)&&c.acceptance.some(a=>isRecord(a)&&JSON.stringify(a.contract)===JSON.stringify(contract.acceptance))))&&
      (c.provider===undefined||isRecord(c.provider)&&id(c.provider.id)&&typeof c.provider.model==='string'&&c.provider.model.length<=500&&typeof c.provider.platform==='string'&&(c.provider.contextWindowTokens===undefined||count(c.provider.contextWindowTokens))&&(c.provider.configurationFingerprint===undefined||typeof c.provider.configurationFingerprint==='string'&&/^sha256:[a-f0-9]{64}$/u.test(c.provider.configurationFingerprint)))&&
      Array.isArray(c.outputIds)&&c.outputIds.length<=20&&new Set(c.outputIds).size===c.outputIds.length&&c.outputIds.every(id));
}

export const ENGINE_OPERATION_COMMANDS=['ai.collaboration.tool.begin@1','ai.collaboration.tool.settle@1','ai.collaboration.tool.settle@2','ai.collaboration.tool.settle@3'] as const;
export interface AssistantToolBegin {runId:string;cardId:string;attempt:string;leaseId:string;operationId:string;name:string;argumentCharacters:number}
export interface AssistantToolSettlement {version:2;runId:string;cardId:string;attempt:string;leaseId:string;operationId:string;receipt:{version:1;source:'executor';sha256:string;messageCount:number}}
/** Runtime identity never enters the stored executor receipt. */
export interface AssistantBoundToolSettlement extends Omit<AssistantToolSettlement,'version'|'receipt'> {version:3;identity:{version:1;epoch:number};completed:boolean;receipt?:AssistantToolSettlement['receipt']}
declare module './commands.ts'{interface ApplicationCommandMap{
  'ai.collaboration.tool.begin@1':CommandContract<AssistantToolBegin>;
  'ai.collaboration.tool.settle@1':CommandContract<{runId:string;operationId:string;completed:boolean}>;
  'ai.collaboration.tool.settle@2':CommandContract<AssistantToolSettlement>;
  'ai.collaboration.tool.settle@3':CommandContract<AssistantBoundToolSettlement>;
}}

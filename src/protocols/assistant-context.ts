import { isRecord } from '../core/contracts.ts';
import type { CollaborationTaskKey } from './ai-collaboration.ts';

export const CONTEXT_CATEGORIES=['task','rules','flow','reference','memory','protocol'] as const;
export type AssistantContextCategory=typeof CONTEXT_CATEGORIES[number];
export type AssistantSourceCategory='flow'|'reference'|'memory';
export interface AssistantSourcePolicy {coverage:'full'|'excerpt';minSources?:number;maxCharacters?:number;weight?:number}
/** Skills declare input requirements. IDs and relationships always come from native connections. */
export interface AssistantContextPolicy {version:1;sources?:Partial<Record<AssistantSourceCategory,AssistantSourcePolicy>>;output?:{minimumTokens?:number;preferredTokens?:number}}
export function isAssistantContextPolicy(v:unknown):v is AssistantContextPolicy{
  const integer=(n:unknown,min:number,max:number)=>Number.isSafeInteger(n)&&Number(n)>=min&&Number(n)<=max;
  return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','sources','output'].includes(k))&&
    (v.sources===undefined||isRecord(v.sources)&&Object.entries(v.sources).every(([key,s])=>['flow','reference','memory'].includes(key)&&isRecord(s)&&['full','excerpt'].includes(String(s.coverage))&&Object.keys(s).every(k=>['coverage','minSources','maxCharacters','weight'].includes(k))&&(s.minSources===undefined||integer(s.minSources,0,2000))&&(s.maxCharacters===undefined||s.coverage==='excerpt'&&integer(s.maxCharacters,1,48000))&&(s.weight===undefined||integer(s.weight,1,100))))&&
    (v.output===undefined||isRecord(v.output)&&Object.keys(v.output).every(k=>['minimumTokens','preferredTokens'].includes(k))&&(v.output.minimumTokens===undefined||integer(v.output.minimumTokens,512,8192))&&(v.output.preferredTokens===undefined||integer(v.output.preferredTokens,512,8192))&&(v.output.minimumTokens===undefined||v.output.preferredTokens===undefined||Number(v.output.minimumTokens)<=Number(v.output.preferredTokens)));
}
export interface AssistantContextItem {
  key:string;category:AssistantContextCategory;id:string;title:string;revision?:number;path?:string;
  characters:number;includedCharacters:number;estimatedTokens:number;required:boolean;
  status:'included'|'excerpt'|'omitted'|'lazy'|'checked'|'missing'|'waiting'|'blocked';reason?:string;
  ranges:Array<{start:number;length:number}>;
}
export interface AssistantContextIssue {code:string;severity:'error'|'warning'|'waiting';message:string;ids?:string[]}
export interface AssistantContextReport {
  version:1;cardId:string;sessionId:string;createdAt:number;mode:'preview'|'execution';status:'ready'|'waiting'|'blocked';
  model?:{id:string;model:string;configuredWindowTokens?:number};
  skills:Array<{id:string;revision:number}>;
  budget:{windowTokens:number;inputTokens:number;outputTokens:number;minimumOutputTokens:number;reserveTokens:number;remainingTokens:number;sourceCharacterLimit:number;sourceCharacters:number};
  allocations:Array<{category:AssistantContextCategory;tokens:number}>;
  items:AssistantContextItem[];issues:AssistantContextIssue[];
}
export interface AssistantContextPage extends Omit<AssistantContextReport,'items'> {items:AssistantContextItem[];totalItems:number;nextOffset?:number;stale?:boolean}
export interface AssistantContextView {version:1;cardId:string;preparing?:{id:string};preview?:AssistantContextPage;actual?:AssistantContextPage;error?:string}
export const ASSISTANT_CONTEXT_COMMANDS=['ai.context.preview@1','ai.context.cancel@1','ai.collaboration.context.record@1','ai.collaboration.sources.record@1'] as const;
export function isAssistantContextReport(v:unknown):v is AssistantContextReport{
  const id=(x:unknown)=>typeof x==='string'&&x.length>0&&x.length<=240;
  const count=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0;
  const only=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).every(k=>keys.includes(k));
  if(!isRecord(v)||v.version!==1||!only(v,['version','cardId','sessionId','createdAt','mode','status','model','skills','budget','allocations','items','issues'])||!id(v.cardId)||!id(v.sessionId)||!count(v.createdAt)||!['preview','execution'].includes(String(v.mode))||!['ready','waiting','blocked'].includes(String(v.status)))return false;
  const b=v.budget;if(!isRecord(b)||!only(b,['windowTokens','inputTokens','outputTokens','minimumOutputTokens','reserveTokens','remainingTokens','sourceCharacterLimit','sourceCharacters'])||Object.keys(b).length!==8||!Object.values(b).every(count)||Number(b.windowTokens)>131072)return false;
  if(v.model!==undefined&&(!isRecord(v.model)||!only(v.model,['id','model','configuredWindowTokens'])||!id(v.model.id)||typeof v.model.model!=='string'||v.model.model.length>500||v.model.configuredWindowTokens!==undefined&&!count(v.model.configuredWindowTokens)))return false;
  if(!Array.isArray(v.skills)||v.skills.length>3||!v.skills.every(s=>isRecord(s)&&only(s,['id','revision'])&&id(s.id)&&count(s.revision)))return false;
  if(!Array.isArray(v.allocations)||v.allocations.length!==6||new Set(v.allocations.map(a=>isRecord(a)&&a.category)).size!==6||!v.allocations.every(a=>isRecord(a)&&only(a,['category','tokens'])&&CONTEXT_CATEGORIES.includes(a.category as AssistantContextCategory)&&count(a.tokens)))return false;
  if(!Array.isArray(v.issues)||v.issues.length>128||!v.issues.every(i=>isRecord(i)&&only(i,['code','severity','message','ids'])&&id(i.code)&&['error','warning','waiting'].includes(String(i.severity))&&typeof i.message==='string'&&i.message.length<=2000&&(i.ids===undefined||Array.isArray(i.ids)&&i.ids.length<=2000&&i.ids.every(id))))return false;
  return Array.isArray(v.items)&&v.items.length<=2200&&new Set(v.items.map(i=>isRecord(i)&&i.key)).size===v.items.length&&v.items.every(i=>isRecord(i)&&only(i,['key','category','id','title','revision','path','characters','includedCharacters','estimatedTokens','required','status','reason','ranges'])&&typeof i.key==='string'&&i.key.length>0&&i.key.length<=500&&id(i.id)&&typeof i.title==='string'&&i.title.length<=500&&CONTEXT_CATEGORIES.includes(i.category as AssistantContextCategory)&&typeof i.required==='boolean'&&['included','excerpt','omitted','lazy','checked','missing','waiting','blocked'].includes(String(i.status))&&['characters','includedCharacters','estimatedTokens'].every(k=>count(i[k]))&&Number(i.includedCharacters)<=Number(i.characters)&&(i.revision===undefined||count(i.revision))&&(i.path===undefined||id(i.path))&&(i.reason===undefined||typeof i.reason==='string'&&i.reason.length<=2000)&&Array.isArray(i.ranges)&&i.ranges.length<=2&&i.ranges.every(r=>isRecord(r)&&only(r,['start','length'])&&count(r.start)&&count(r.length)&&Number(r.start)+Number(r.length)<=Number(i.characters))&&i.ranges.reduce((n,r)=>n+Number(r.length),0)===i.includedCharacters);
}
declare module './commands.ts'{interface ApplicationCommandMap{
  'ai.context.preview@1':CommandContract<{version:1;cardId:string}>;
  'ai.context.cancel@1':CommandContract<{id:string}>;
  'ai.collaboration.context.record@1':CommandContract<CollaborationTaskKey&{version:1;leaseId:string;report:AssistantContextReport}>;
}}
declare module './messages.ts'{interface ApplicationQueryMap{
  'ai.context.state@1':MessageContract<{cardId:string;offset?:number},AssistantContextView>;
}}

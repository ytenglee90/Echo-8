import {isRecord,type PluginContext} from '../../../core/contracts.ts';
import type {AIProviderCatalog,AIProviderOption} from '../../../protocols/ai.ts';
import {AssistantFault} from '../../../protocols/assistant-fault.ts';

/** Absence is a declared legacy adapter; an available but broken catalog never becomes absence. */
export async function readWorkflowModelCatalog(context:PluginContext,signal?:AbortSignal):Promise<AIProviderCatalog|undefined>{
 let values:AIProviderCatalog[];
 try{values=await context.capabilities.requestAll<AIProviderCatalog>('ai.provider.catalog@1',undefined,signal);}catch{signal?.throwIfAborted();throw new AssistantFault('model-catalog-unavailable','当前无法读取模型配置，已阻止执行；请恢复模型连接后重试','unavailable');}
 signal?.throwIfAborted();if(!values.length)return;
 const value=values[0];
 if(values.length!==1||!isRecord(value)||!Array.isArray(value.options)||value.options.length>128||value.activeId!==undefined&&typeof value.activeId!=='string'||new Set(value.options.map(p=>p?.id)).size!==value.options.length||value.options.some(p=>!isRecord(p)||typeof p.id!=='string'||!p.id||p.id.length>200||typeof p.model!=='string'||p.model.length>500||typeof p.platform!=='string'||!p.platform||p.platform.length>200||typeof p.configured!=='boolean'||p.configured&&!p.model.trim()||['toolCallingSupported','canvasToolCallingSupported','structuredOutputSupported'].some(k=>p[k]!==undefined&&typeof p[k]!=='boolean')||p.contextWindowTokens!==undefined&&(!Number.isSafeInteger(p.contextWindowTokens)||Number(p.contextWindowTokens)<1)||p.configurationFingerprint!==undefined&&(typeof p.configurationFingerprint!=='string'||!/^sha256:[a-f0-9]{64}$/u.test(p.configurationFingerprint))))throw new AssistantFault('model-catalog-invalid','模型配置目录来源或版本无效，已阻止执行','unavailable');
 return structuredClone(value);
}
export function selectWorkflowModel(catalog:AIProviderCatalog|undefined,providerId?:string):AIProviderOption|undefined{
 if(!catalog)return;
 const provider=catalog.options.find(p=>p.id===(providerId??catalog.activeId));
 if(!provider)throw new AssistantFault('model-missing','助手所选模型连接已不可用','unavailable');
 if(!provider.configured)throw new AssistantFault('model-unconfigured','当前模型连接尚未配置，请先保存有效的模型连接后再执行','unavailable');
 return provider;
}

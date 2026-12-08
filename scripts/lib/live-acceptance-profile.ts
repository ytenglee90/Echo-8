import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import type {AIProviderProfileDraft} from '../../src/plugins/ai-provider/types.ts';
/** Local acceptance helper; credentials are returned only to memory, never written to reports. */
export async function liveAcceptanceProfile(path:string,index=0){
 const backup=(await readFile(path,'utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n'),blocks=[...backup.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)],profiles=blocks.flatMap((m,i)=>m[1]!=='模型连接'?[]:[Object.fromEntries(backup.slice(m.index!+m[0].length,blocks[i+1]?.index??backup.length).split('\n').flatMap(line=>{const match=/^([^：]+)：(.*)$/u.exec(line);return match?[[match[1]!.trim(),match[2]!.trim()]]:[];}))]),selected=profiles[index];assert(selected);
 const secret=selected['当前平台 KEY']??'';assert(secret||selected['认证方式']==='不需要 KEY');
 const profile:AIProviderProfileDraft={id:'nested-live-profile',label:'真实嵌套续跑验收',platform:selected['平台名称']!,endpoint:selected['完整接口地址']!,model:selected['模型名称']!,contextWindowTokens:Number(selected['模型上下文上限'])||16000,authentication:selected['认证方式']==='API KEY 请求头（Gemini）'?'api-key':selected['认证方式']==='不需要 KEY'?'none':'bearer',apiStyle:selected['接口格式']==='Google Gemini 原生'?'gemini':'openai',secretPersistence:'session-only',reasoningMode:selected['思考模式']==='enabled'?'enabled':selected['思考模式']==='disabled'?'disabled':'auto'};
 return {profile,secret};
}

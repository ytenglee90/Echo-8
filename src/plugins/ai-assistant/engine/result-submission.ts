import { isRecord } from '../../../core/contracts.ts';
import { isLoopVerdict } from '../../../protocols/ai-collaboration-loop.ts';
import type { CollaborationCard } from '../../../protocols/ai-collaboration.ts';
import type { AIToolDefinition } from '../../../protocols/ai.ts';
import { invalidAssistantArgument } from '../../../protocols/assistant-fault.ts';
import { parseCollaborationJSON } from '../collaboration-format.ts';

export const CARD_RESULT_TOOL='submit_assistant_result';
/** Transport only. Skill checks and the durable output owner still run after submission. */
export function cardResultTool(card:CollaborationCard):AIToolDefinition|undefined{
 if(!card.loop&&card.outputTitles.length===1)return undefined;
 const properties:Record<string,unknown>={version:{type:'integer',enum:[2]},outputs:{type:'array',minItems:card.outputTitles.length,maxItems:card.outputTitles.length,items:{type:'object',additionalProperties:false,required:['body'],properties:{body:{type:'string',minLength:1,maxLength:100000}}}}};
 if(card.loop)properties.loopVerdict={type:'object',additionalProperties:false,required:['version','passed','feedback'],properties:{version:{type:'integer',enum:[1]},passed:{type:'boolean'},feedback:{type:'string',maxLength:4000},resolution:{type:'object',additionalProperties:false,required:['version','status'],properties:{version:{type:'integer',enum:[1]},status:{type:'string',enum:['undetermined']}}}}};
 if(card.loop){const output=properties.outputs as {items:{properties:Record<string,unknown>}};output.items.properties.loopVerdict=properties.loopVerdict;}
 return {type:'function',function:{name:CARD_RESULT_TOOL,description:'以外层version=2提交本卡完整成果及可选循环判定。只接受数据，不保存、不放行；原执行器仍校验技能、引用和修订。优先把loopVerdict放根对象；v2也接受每项outputs里完全相同的明确判定，矛盾或缺失仍拒绝，不推断通过。',parameters:{type:'object',additionalProperties:false,required:['version','outputs'],...card.loop?{anyOf:[{required:['loopVerdict']},{properties:{outputs:{items:{required:['loopVerdict']}}}}]}:{},properties}}};
}
export function serializeCardResult(value:unknown,card:CollaborationCard):string{
 if(isRecord(value)&&value.version===2&&card.loop&&value.loopVerdict===undefined&&Array.isArray(value.outputs)&&value.outputs.length){const verdicts=value.outputs.map(o=>isRecord(o)?o.loopVerdict:undefined),first=verdicts[0];if(isLoopVerdict(first)&&verdicts.every(v=>isLoopVerdict(v)&&v.passed===first.passed&&v.feedback===first.feedback&&v.resolution?.status===first.resolution?.status))value={...value,loopVerdict:first};}
 if(!isRecord(value))throw new Error('提交参数无效，须为完整对象，未接受成果');
 if(card.loop&&!isLoopVerdict(value.loopVerdict))throw invalidAssistantArgument('assistant-result-verdict-root','提交参数无效：loopVerdict缺失或位置错误：必须在根对象，与version、outputs并列；不能放在outputs[0]里面。正确外层为{"version":1,"outputs":[{"body":"完整报告的JSON字符串"}],"loopVerdict":{"version":1,"passed":原判定布尔值,"feedback":"原判定意见"}}。保留原判定，只调整位置与字段，不把false改为true。');
 const sameVerdict=(copy:unknown)=>isLoopVerdict(copy)&&isLoopVerdict(value.loopVerdict)&&copy.passed===value.loopVerdict.passed&&copy.feedback===value.loopVerdict.feedback&&copy.resolution?.status===value.loopVerdict.resolution?.status;
 // Some integrations duplicate the already valid top-level verdict in each item.
 // Accept only identical copies; a missing root or any disagreement remains an error.
 if(![1,2].includes(Number(value.version))||!Number.isInteger(value.version)||Object.keys(value).some(k=>!['version','outputs',...card.loop?['loopVerdict']:[]].includes(k))||!Array.isArray(value.outputs)||value.outputs.length!==card.outputTitles.length||value.outputs.some(o=>!isRecord(o)||Object.keys(o).some(k=>k!=='body'&&!(k==='loopVerdict'&&card.loop&&sameVerdict(o.loopVerdict)))||typeof o.body!=='string'||!o.body.trim())||value.outputs.reduce((n,o)=>n+String(o.body).length,0)>100000||card.loop&&!isLoopVerdict(value.loopVerdict))throw new Error('提交参数无效：外层version=1或2，outputs须按数量包含独立{body:string}；循环须有明确一致的loopVerdict，未接受成果');
 return JSON.stringify({outputs:value.outputs.map(o=>({body:o.body})),...card.loop?{loopVerdict:value.loopVerdict}:{}});
}
export function serializeLegacyCardResult(text:string,card:CollaborationCard):string{
 const value=parseCollaborationJSON(text);return serializeCardResult(isRecord(value)?{...value,version:value.version??1}:value,card);
}

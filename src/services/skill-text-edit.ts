import { isRecord } from '../core/contracts.ts';
import { invalidAssistantArgument } from '../protocols/assistant-fault.ts';

/** Atomic literal edits to submitted data only. Every anchor must identify exactly one occurrence. */
export function editSkillText(baseline:string,parameters:Record<string,unknown>,signal:AbortSignal):{text:string;editsApplied:number}{
  if(Object.keys(parameters).some(k=>!['edits','minimum','maximum'].includes(k))||!Array.isArray(parameters.edits)||parameters.edits.length>128)throw invalidAssistantArgument('skill-text-edit','文字修订须提供edits数组，最多128项；不接受代码或其他参数');
  let text=baseline;
  for(const [index,edit]of parameters.edits.entries()){
    signal.throwIfAborted();
    if(!isRecord(edit)||Object.keys(edit).some(k=>!['find','replace'].includes(k))||typeof edit.find!=='string'||!edit.find||edit.find.length>2400||typeof edit.replace!=='string'||edit.replace.length>4800||edit.find===edit.replace)throw invalidAssistantArgument('skill-text-edit',`第${index+1}项须有非空find和不同的replace；请提交真正的文字修订`);
    const at=text.indexOf(edit.find);
    if(at<0||text.indexOf(edit.find,at+1)>=0)throw invalidAssistantArgument('skill-text-edit',`第${index+1}项find须在当前稿唯一命中；未产生候选，请扩大原句锚点或核对前序修订`);
    text=text.slice(0,at)+edit.replace+text.slice(at+edit.find.length);
    if(text.length>24000)throw invalidAssistantArgument('skill-text-edit','修订稿超过24000字符，未产生候选');
  }
  return {text,editsApplied:parameters.edits.length};
}

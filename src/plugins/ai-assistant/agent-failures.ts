import { AssistantFault,type AssistantFailureCategory } from '../../protocols/assistant-fault.ts';
import { isCanvasRevisionConflict } from './runtime-errors.ts';

export type AgentFailureCategory = AssistantFailureCategory;
const READ_TOOLS = new Set(['query_canvas','read_canvas','load_skill','read_skill_resource','search_memory','read_tool_result']);

/** Recovery advice is data for the Agent, never permission to replay a mutation. */
export function agentToolFailure(error: unknown, tool: string) {
  for(let depth=0,cause=error;depth<4&&cause instanceof Error;depth++,cause=cause.cause)if(cause instanceof AssistantFault){error=cause;break;}
  const message = error instanceof Error ? error.message.slice(0,500) : '工具调用未完成';
  if(error instanceof AssistantFault)return {error:message,failure:{...error.failure},instruction:error.failure.recovery==='correct-arguments'?'保留原任务，按工具回执修正参数；未执行或保存任何被拒绝的变更。':error.failure.recovery==='reobserve'?'按当前准入重新核对来源与修订；不重放写入。':'保留实际回执并处理明确缺口；不扩大权限或自动重放。'};
  let category: AgentFailureCategory = 'unknown';
  if (/预算|超时|timed? ?out|deadline|超过.{0,10}(?:上限|限制)|context.{0,20}(?:limit|window)/iu.test(message)) category='budget';
  else if (isCanvasRevisionConflict(error) || /修订.{0,20}(?:变化|失效)|过期|stale|revision.{0,20}(?:changed|conflict)/iu.test(message)) category='stale-evidence';
  else if (/权限|授权|未获准|不在本轮|不允许|目录外|HTTP\s+(?:401|403)\b/iu.test(message)) category='scope-denied';
  else if (/参数|格式|字段|JSON|锚点|代号/iu.test(message)) category='invalid-arguments';
  else if (/范围|只允许|只能/iu.test(message)) category='scope-denied';
  else if (/HTTP\s+(?:408|429|500|502|503|504)\b|fetch failed|network|连接中断|网络|暂时失败/iu.test(message)) category='transient';
  else if (/找不到|不存在|没有找到|目标缺失|未找到|not found/iu.test(message)) category='missing-target';
  else if (/不可用|已移除|未启用|Capability unavailable|No provider/iu.test(message)) category='unavailable';
  else if (/参数|格式|字段|JSON|锚点|匹配|无效|必须|invalid/iu.test(message)) category='invalid-arguments';
  const recovery = category==='invalid-arguments'?'correct-arguments':category==='stale-evidence'?'reobserve':
    category==='missing-target'?'locate-or-clarify':category==='transient'&&READ_TOOLS.has(tool)?'retry-read':'stop';
  const instructions = {
    'correct-arguments':'保留原任务，按工具定义修正参数；缺少原文时先读取，禁止猜测偏移或对象。',
    reobserve:'旧证据不能用于修改。重新读取当前对象或重新加载同一技能，核对原目标后再准备可审查计划，不重放写入。',
    'locate-or-clarify':'用已准入的查询定位现有目标；仍有歧义时只询问缺少的对象信息，禁止猜测或擅自创建替代对象。',
    'retry-read':'可以在共享预算内重试一次同一只读查询；不能据此重放提交或写入。',
    stop:'保留实际回执，说明限制或缺口；不得扩大来源、权限或反复提交未确认的修改。',
  };
  return { error:message, failure:{version:1,code:'legacy-'+category,category,recovery,writeConfirmed:false}, instruction:instructions[recovery] };
}

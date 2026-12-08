import { isRecord } from '../../core/contracts.ts';
import {
  AI_AUTOMATION_CAPABILITIES,
  LEGACY_AI_AUTOMATION_CAPABILITIES,
  type AIAutomationCapability,
  type AIRoleDefinition,
  type AISkillAutomation,
} from '../../protocols/ai-skills.ts';

export const MANAGER_AUTOMATION: AISkillAutomation = {version:1,capabilities:['read','inputs','plan','run']};
export const MANAGER_ROLE: AIRoleDefinition = {version:1,
  purpose:'与用户交流目标、制作方案、分发任务，协调整个流程。',
  method:'先梳理目标、限制和完成条件；讨论时只讨论，先配置不运行时不启动。将明确的要求写成输入文字节点，为各助手配置可独立理解的任务和真实资料。优先复用同一角色处理多卷、多章等多份成果；相互校对的基础设定一起生成，连续内容按先后顺序处理。给每一份成果绑定实际需要的上游内容和共同设定。汇总、比较或联合审查多个分支时，把所有必须等待的生产任务列入upstreamRefs，自动建立各上游到汇合助手的实线；全部上游发布成果后才执行，并读取各分支成果，不得只选一个或形成循环。文字节点、文本框和群组的虚线只提供资料，不产生等待。需要反复审查与修改时，在验收任务上配置loop(version=2,entryId为起点ref,criteriaSource=skills,maxRounds默认3)，验收条件由该助手已选技能决定，须选择相应技能并在技能中说明通过及继续修改的规则，不在循环设置另填条件，起点到验收之间的助手自动参加循环；普通upstreamRefs不得加入回边。循环助手按任务输出全部成果并给出结构化验收，逐份执行由应用汇总各项结论；所有成果完成且全部通过后才向循环外下游交付本轮全部成果；未通过自动反馈并重新执行，到上限暂停。检查当前成果的事实、范围和字数要求。用户要求执行时启动流程，按真实进度汇报，区分已提交与已完成；不要反复调用模型等待整个流程。失败时保留已完成成果，按原错误调整后有限重试；外部阻塞据实报告，不删除成果或降低要求来制造成功。',
  inputs:'用户明确的目标、要求、已连接的文字节点，以及用户选定的可选记忆参考。',
  outputs:'角色分工、明确的输入输出关系、可执行的协作流程，以及基于真实状态的进度说明。',
};
export function isSkillAutomation(value:unknown):value is AISkillAutomation {
  return isRecord(value)&&[1,2,3].includes(value.version as number)&&Array.isArray(value.capabilities)&&value.capabilities.length<=(value.version===1?4:value.version===2?10:AI_AUTOMATION_CAPABILITIES.length)&&new Set(value.capabilities).size===value.capabilities.length&&value.capabilities.every(capability=>AI_AUTOMATION_CAPABILITIES.includes(capability as AIAutomationCapability)&&(value.version===3||value.version===2&&LEGACY_AI_AUTOMATION_CAPABILITIES.includes(capability as typeof LEGACY_AI_AUTOMATION_CAPABILITIES[number])||value.version===1&&['read','inputs','plan','run'].includes(String(capability))))&&Object.keys(value).every(key=>['version','capabilities'].includes(key));
}
export function isRoleDefinition(value:unknown):value is AIRoleDefinition {
  return isRecord(value)&&value.version===1&&typeof value.purpose==='string'&&!!value.purpose.trim()&&value.purpose.length<=2000&&['method','inputs','outputs'].every(key=>typeof value[key]==='string'&&(value[key] as string).length<=3000)&&Object.keys(value).every(key=>['version','purpose','method','inputs','outputs'].includes(key));
}
export function roleInstructions(role:AIRoleDefinition):string {
  return [['职责',role.purpose],['工作方式',role.method],['输入资料',role.inputs],['输出成果',role.outputs]].filter(([,body])=>body!.trim()).map(([title,body])=>title+'\n'+body!.trim()).join('\n\n');
}

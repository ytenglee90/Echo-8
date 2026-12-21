import { isRecord,type PluginContext } from '../../../core/contracts.ts';
import type { CollaborationCard,CollaborationRun,CollaborationSource,CollaborationTask } from '../../../protocols/ai-collaboration.ts';
import type { AssistantContextIssue,AssistantContextReport } from '../../../protocols/assistant-context.ts';
import { AssistantFault } from '../../../protocols/assistant-fault.ts';
import { MATERIAL_LABELS,assertAcceptanceReport,type SkillAcceptanceContract } from '../../../protocols/skill-acceptance.ts';
import { readCollaborationSource } from '../collaboration-sources.ts';

export interface SelectedAcceptance {skillId:string;contract:SkillAcceptanceContract}
export function combinedAcceptance(contracts:SelectedAcceptance[]):SkillAcceptanceContract {
  return {version:1,materials:[],checks:contracts.flatMap(c=>c.contract.checks.map(check=>({...check,id:c.skillId+':'+check.id})))};
}
export async function assertTaskAcceptance(context:PluginContext,run:CollaborationRun,task:CollaborationTask,bodies:string[],verdict=task.delivery?.loopVerdict??task.loopVerdict){
  const contracts=run.engine?.cards.find(c=>c.cardId===task.cardId)?.acceptance??[],contract=combinedAcceptance(contracts);if(!contract.checks.length)return;
  const card=run.graph.cards.find(c=>c.id===task.cardId)!,report=context.store.readValue<AssistantContextReport>('aiCollaboration',`context:${run.id}:${task.attempt}`);
  const digest=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
  const proof={version:1 as const,bodies:await digest(bodies),binding:await digest({contracts,inputs:task.inputs,report,verdict})},prior=context.store.readValue<unknown>('aiCollaboration',`acceptance-proof:${run.id}:${task.attempt}`);
  if(prior!==undefined){if(!isRecord(prior)||prior.version!==1||!['bodies','binding'].every(k=>typeof prior[k]==='string'&&/^[a-f0-9]{64}$/u.test(prior[k] as string))||Object.keys(prior).some(k=>!['version','bodies','binding'].includes(k)))throw new AssistantFault('acceptance-proof-incompatible','证据校验回执不兼容，原件已保留','unavailable','stop');if(prior.bodies===proof.bodies&&prior.binding===proof.binding)return proof;}
  const sources=[{id:'task',revision:0,text:card.instruction}];
  for(const item of report?.items??[]){if(!['flow','reference','memory'].includes(item.category)||!['included','excerpt'].includes(item.status))continue;const source=task.inputs.find(s=>s.id===item.id&&s.revision===item.revision);if(!source)continue;
    for(const range of item.ranges)sources.push({id:source.id,revision:source.revision,text:await readCollaborationSource(context,source,new AbortController().signal,range.start,range.length)});
  }
  for(const body of bodies)assertAcceptanceReport(body,contract,sources,verdict);
  return proof;
}
export function materialSources(card:CollaborationCard,sources:CollaborationSource[],binding:'current'|'upstream'|'connected'|'previous') {
  if(binding==='current')binding=card.upstreamIds.length?'upstream':'connected';
  const connected=new Set(card.inputNodeIds),previous=new Set(card.outputNodeIds??[]);
  return sources.filter(s=>binding==='upstream'?s.relation==='flow'&&!connected.has(s.id):binding==='connected'?connected.has(s.id):previous.has(s.id));
}
export function inspectAcceptanceMaterials(card:CollaborationCard,sources:CollaborationSource[],contracts:SelectedAcceptance[],waiting=false,previousIds:string[]=[]):AssistantContextIssue[]{
  const issues:AssistantContextIssue[]=[];
  for(const {skillId,contract}of contracts)for(const material of contract.materials){
    if(material.when==='rerun'&&!previousIds.length)continue;
    const bound=material.binding==='previous'?sources.filter(s=>previousIds.includes(s.id)):materialSources(card,sources,material.binding);
    const count=new Set(bound.filter(s=>s.length>0).map(s=>s.id)).size;
    const upstream=material.binding==='upstream'||material.binding==='current'&&card.upstreamIds.length>0;
    if(count<material.minSources)issues.push({code:'material-'+material.purpose,severity:upstream&&waiting?'waiting':'error',message:`技能 ${skillId} 需要 ${material.minSources} 份${MATERIAL_LABELS[material.purpose]}，实际 ${count} 份。请通过${upstream?'上游实线':material.binding==='previous'?'既有成果':'资料虚线'}提供；当前无法判断。`,ids:[skillId]});
  }
  return issues;
}
export function acceptanceInstructions(contracts:SelectedAcceptance[]):string {
  return '所选技能资料与验收契约（仅说明本卡要求，不增加读取或写入权限）：\n'+JSON.stringify(contracts)+'\n本卡报告的完整检查项：'+JSON.stringify(combinedAcceptance(contracts).checks)+'\n资料用途由绑定方式确定：upstream=本轮已放行上游，connected=资料虚线，previous=保留的旧成果；不得按标题猜测。checks 非空的技能，其每份成果正文须为一个 JSON {version:1,checks:[{id,status:"pass|fail|undetermined",finding,change,evidence:[{sourceId,revision,quote}]}]}。逐项覆盖上述完整检查项（id包含技能前缀），明确发现和修改要求；通过也需真实短引，资料不足返回 undetermined 并说明缺少什么。引用仅限本轮已读范围及修订；任务要求可用 sourceId="task"、revision=0。循环通过必须全部 pass，任一无法判断须设置 loopVerdict.resolution={version:1,status:"undetermined"}。';
}

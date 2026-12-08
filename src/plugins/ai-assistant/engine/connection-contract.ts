import type {PluginContext} from '../../../core/contracts.ts';
import {assistantConnectionMeaningV1,type AssistantConnectionContractV1} from '../../../protocols/assistant-connection-contract.ts';
import {isTitleConnection,connectionExecutionControl,type ConnectionGraphSnapshot,type ConnectionLogicalGraph} from '../../../protocols/connections.ts';
import type {CollaborationGraph,CollaborationRun} from '../../../protocols/ai-collaboration.ts';
import {collaborationLinks} from '../collaboration-canvas.ts';

/** One bounded metadata audit shared by preview, execution, publication and recovery. */
export function auditAssistantConnectionContract(graph:CollaborationGraph,logical:ConnectionLogicalGraph,native:ConnectionGraphSnapshot,run?:CollaborationRun,allowLegacyLoopLines=false):AssistantConnectionContractV1{
 const report:AssistantConnectionContractV1={version:1,graphRevision:graph.revision,status:'ready',counts:{reads:0,writes:0,dependencies:0,returns:0},issueCount:0,issues:[]},cards=new Set(graph.cards.map(c=>c.id));
 if(logical.version!==1||native.version!==1)return {...report,status:'blocked',issueCount:1,issues:[{code:'endpoint',message:'连线投影版本不受支持，原始数据已保留',connectionIds:[],cardIds:[]}]};
 const records=new Map(native.connections.map(c=>[c.id,c]));
 const key=(from:string,to:string,kind:string)=>JSON.stringify([from,to,kind]);
 const expected=new Map(collaborationLinks(graph,run).map(link=>[key(link.from,link.to,link.kind),link])),observed=new Set<string>();
 const issue=(code:AssistantConnectionContractV1['issues'][number]['code'],message:string,connectionIds:string[],cardIds:string[])=>{report.issueCount++;report.status='blocked';if(report.issues.length<50)report.issues.push({code,message:message.slice(0,1000),connectionIds:connectionIds.slice(0,32),cardIds:cardIds.filter(id=>cards.has(id)).slice(0,32)});};
 for(const link of logical.links){
  if(!cards.has(link.from.nodeId)&&!cards.has(link.to.nodeId)&&link.from.kind!=='assistant'&&link.to.kind!=='assistant')continue;
  const ids=[link.from.nodeId,link.to.nodeId],segments=link.segments.map(id=>records.get(id));
  try{
   if(!segments.length||segments.some(edge=>!edge))throw Error('连线路径缺少实际线段');
   const controller=graph.cards.find(c=>c.id===link.from.nodeId&&c.loop?.entryId===link.to.nodeId),loop=controller?.loop;
   const declared=loop?{version:1 as const,kind:'loop' as const,maxRounds:loop.maxRounds,...loop.roundSource?{roundSource:loop.roundSource}:{}}:undefined;
   const legacy=!!loop&&allowLegacyLoopLines&&segments.every(edge=>edge!.control===undefined),control=legacy?declared:segments.find(edge=>edge!.control)?.control;
   const meaning=assistantConnectionMeaningV1({...link,control},cards);if(!meaning)throw Error('助手执行关系缺少明确的助手端点');
   if(meaning.kind==='loop'){
    if(!loop||loop.criteriaSource!=='skills'||link.segments.length!==1||!legacy&&segments.some(edge=>JSON.stringify(connectionExecutionControl(edge!.control))!==JSON.stringify(declared)))throw Error('循环线属性与任务绑定不一致；退回入口、轮数和技能判定来源必须一致');
   }else if(loop)throw Error('循环线属性与任务绑定不一致，普通实线不能代替循环退回线');
   if(segments.some(edge=>isTitleConnection(edge!)!==(meaning.kind==='insert')))throw Error('助手中转路径混合了资料线与任务线，请直接重新连接到目标对象');
   const kind=meaning.kind==='insert'?meaning.direction==='read'?'input':'output':meaning.kind==='flow'?'upstream':'loop',signature=key(meaning.fromId,meaning.toId,kind);
   if(!expected.has(signature))throw Error('画布连线与任务绑定不一致：'+meaning.fromId+' → '+meaning.toId);
   if(!observed.has(signature)){observed.add(signature);report.counts[meaning.kind==='insert'?meaning.direction==='read'?'reads':'writes':meaning.kind==='flow'?'dependencies':'returns']++;}
  }catch(error){issue('semantics',error instanceof Error?error.message:'助手连线语义无效',link.segments,ids);}
 }
 for(const [signature,link]of expected)if(!observed.has(signature)&&!report.issues.some(i=>i.cardIds.includes(link.cardId)&&i.connectionIds.length))issue('binding','缺少实际'+(link.kind==='loop'?'循环退回线':link.kind==='upstream'?'实线依赖':'虚线绑定')+'：'+link.from+' → '+link.to,[],[link.cardId]);
 return report;
}
export async function inspectAssistantConnectionContract(context:PluginContext,graph:CollaborationGraph,run?:CollaborationRun,allowLegacyLoopLines=false,native?:ConnectionGraphSnapshot){
 const [logical,connections]=await Promise.all([context.capabilities.request<ConnectionLogicalGraph>('connections.logicalGraph@1'),native??context.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')]);
 return auditAssistantConnectionContract(graph,logical,connections,run,allowLegacyLoopLines);
}

import { connectionExecutionControl,isConnectionLoopControl } from './connection-control.ts';
import type { ConnectionEndpoint } from './connections.ts';

/** Execution meaning, never inferred from prose, screen positions or model instructions. */
export type AssistantConnectionMeaningV1=
 |{version:1;kind:'insert';direction:'read'|'write';fromId:string;toId:string}
 |{version:1;kind:'flow';fromId:string;toId:string}
 |{version:1;kind:'loop';fromId:string;toId:string;criteriaSource:'skills';control:NonNullable<ReturnType<typeof connectionExecutionControl>>};
export interface AssistantConnectionContractV1 {
 version:1;graphRevision:number;status:'ready'|'blocked';
 counts:{reads:number;writes:number;dependencies:number;returns:number};
 issueCount:number;issues:Array<{code:'endpoint'|'semantics'|'binding';message:string;connectionIds:string[];cardIds:string[]}>;
}

export function assistantConnectionMeaningV1(link:{from:ConnectionEndpoint;to:ConnectionEndpoint;relation:'flow'|'insert';control?:unknown},assistantIds?:ReadonlySet<string>):AssistantConnectionMeaningV1|undefined{
 const {from,to}=link,source=from.kind==='assistant',target=to.kind==='assistant';
 if(assistantIds)for(const end of [from,to])if(assistantIds.has(end.nodeId)!==(end.kind==='assistant'))throw Error('助手连线端点身份与画布对象不一致：'+end.nodeId);
 if(!source&&!target)return;
 if(from.kind==='junction'||to.kind==='junction')throw Error('助手执行关系必须解析到实际对象，不能以中转点作为任务');
 if(from.nodeId===to.nodeId)throw Error('助手连线不能指向自身');
 if(source&&from.side!=='right')throw Error('助手输出必须使用右侧输出端：'+from.nodeId);
 if(target&&to.side!=='left')throw Error('助手输入必须使用左侧输入端：'+to.nodeId);
 const base={version:1 as const,fromId:from.nodeId,toId:to.nodeId};
 if(link.control!==undefined){
  if(!source||!target||link.relation!=='flow'||!isConnectionLoopControl(link.control))throw Error('循环退回线须连接助手输出与助手输入，并使用受支持的轮数配置');
  return {...base,kind:'loop',criteriaSource:'skills',control:structuredClone(connectionExecutionControl(link.control)!)};
 }
 if(source&&target){if(link.relation!=='flow')throw Error('助手间的依赖与成果交接必须使用实线');return {...base,kind:'flow'};}
 if(link.relation!=='insert')throw Error('资料读取和成果绑定必须使用虚线');
 return {...base,kind:'insert',direction:target?'read':'write'};
}

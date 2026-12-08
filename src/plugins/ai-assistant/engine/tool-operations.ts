import {createId,isRecord,type PluginContext,type PatchOperation,type CommandOutcome} from '../../../core/contracts.ts';
import type {DocumentRevisionSnapshot} from '../../../protocols/files.ts';
import {AI_COLLABORATION_NAMESPACE as NS,collaborationId,type CollaborationRun,type CollaborationTaskKey} from '../../../protocols/ai-collaboration.ts';
import type {AIChatToolCall} from '../../../protocols/ai.ts';
import type {AgentOperationGuard} from '../agent-utility-tools.ts';
import {assistantAttemptLimits,MAX_ATTEMPT_TOOL_CALLS,type AssistantAttemptLimits} from '../../../protocols/assistant-execution-limits.ts';
import {AssistantFault} from '../../../protocols/assistant-fault.ts';
import {changedCollaborationTasks,assertCollaborationBindings} from '../collaboration-integrity.ts';

import type {AssistantToolBegin as ToolBegin,AssistantToolSettlement,AssistantBoundToolSettlement} from '../../../protocols/assistant-card-engine.ts';
interface ToolReceipt extends ToolBegin {version:1;status:'started'|'completed'|'unknown'}
const key=(v:unknown):v is ToolBegin=>isRecord(v)&&['runId','cardId','attempt','leaseId','operationId','name'].every(k=>collaborationId(v[k]))&&Number.isSafeInteger(v.argumentCharacters)&&Number(v.argumentCharacters)>=0&&Number(v.argumentCharacters)<=65536;
const settlementKey=(v:unknown):v is Record<string,unknown>=>isRecord(v)&&['runId','cardId','attempt','leaseId','operationId'].every(k=>collaborationId(v[k]));
const executorReceipt=(v:unknown):v is AssistantToolSettlement['receipt']=>isRecord(v)&&v.version===1&&v.source==='executor'&&typeof v.sha256==='string'&&/^[a-f0-9]{64}$/u.test(v.sha256)&&Number.isSafeInteger(v.messageCount)&&Number(v.messageCount)>0&&Number(v.messageCount)<=32&&Object.keys(v).every(key=>['version','source','sha256','messageCount'].includes(key));

/** A recovered admission has no live operation or completion receipt; it must never replay. */
export function recoverEngineToolOperations(context:PluginContext,run:CollaborationRun):PatchOperation[]{
  const patches:PatchOperation[]=[];
  for(const task of Object.values(run.tasks)){
    const ids=context.store.readValue<string[]>(NS,`tool-operations:${run.id}:${task.attempt}`)??[];
    if(!Array.isArray(ids)||ids.length>MAX_ATTEMPT_TOOL_CALLS)throw new Error('工具操作目录版本或数量无效');
    for(const id of ids){
      const receipt=context.store.readValue<ToolReceipt>(NS,'operation:'+id);
      if(!receipt||receipt.version!==1||receipt.runId!==run.id||receipt.cardId!==task.cardId||receipt.attempt!==task.attempt)throw new Error('工具操作回执版本或归属无效');
      if(receipt.status==='started')patches.push({op:'set',domain:'document',namespace:NS,key:'operation:'+id,value:{...receipt,status:'unknown'}});
    }
  }
  return patches;
}

export function registerEngineToolOperations(context:PluginContext,held:()=>boolean){
  context.commands.register({type:'ai.collaboration.tool.begin@1',validate:key,handle:async input=>{
    const run=context.store.readValue<CollaborationRun>(NS,'run:'+input.runId),task=run?.tasks[input.cardId];
    if(held()||!run?.engine||run.state!=='running'||run.paused||context.store.readValue(NS,'latestRunId')!==run.id||!task||task.status!=='running'||task.attempt!==input.attempt||task.lease?.id!==input.leaseId||!task.lease.started||task.stale)throw new Error('工具操作的运行、尝试或授权已失效');
    if((await changedCollaborationTasks(context,run)).size)throw new Error('工具操作的输入或技能已过期');
    const listKey=`tool-operations:${run.id}:${task.attempt}`,list=context.store.readValue<string[]>(NS,listKey)??[];
    const operationKey='operation:'+input.operationId,countKey=`tool-count:${run.id}:${task.attempt}`;
    if(context.store.readValue(NS,operationKey))throw new Error('工具操作已经准入，不自动重放');
    const count=context.store.readValue<number>(NS,countKey)??0;
    const snapshot=context.store.readValue<{limits?:AssistantAttemptLimits}>(NS,`attempt:${run.id}:${task.attempt}`),limits=assistantAttemptLimits({attemptLimits:snapshot?.limits});
    if(!Number.isSafeInteger(count)||count<0||count>=limits.maxToolCalls)throw new AssistantFault('tool-budget-exhausted',`当前尝试已达到${limits.maxToolCalls}次工具调用上限，请调整单卡预算后明确重试或拆分任务`,'budget');
    const receipt:ToolReceipt={version:1,...input,status:'started'};
    return {transaction:{label:'登记实际工具操作',history:false,events:[{type:'ai.collaboration.telemetry@1',payload:{}}],patches:[{op:'set',domain:'document',namespace:NS,key:operationKey,value:receipt},{op:'set',domain:'document',namespace:NS,key:countKey,value:count+1},{op:'set',domain:'document',namespace:NS,key:listKey,value:[...list,input.operationId]}]}};
  }});
  context.commands.register({type:'ai.collaboration.tool.settle@1',validate:(v):v is {runId:string;operationId:string;completed:boolean}=>isRecord(v)&&collaborationId(v.runId)&&collaborationId(v.operationId)&&typeof v.completed==='boolean',handle:input=>{
    const operationKey='operation:'+input.operationId,receipt=context.store.readValue<ToolReceipt>(NS,operationKey);
    if(!receipt||receipt.version!==1||receipt.runId!==input.runId||receipt.status!=='started')return {};
    return {transaction:{label:'结算实际工具操作',history:false,patches:[{op:'set',domain:'document',namespace:NS,key:operationKey,value:{...receipt,status:input.completed?'completed':'unknown'}}]}};
  }});
  const settle=(received:AssistantToolSettlement):CommandOutcome=>{
    const input:AssistantToolSettlement={version:2,runId:received.runId,cardId:received.cardId,attempt:received.attempt,leaseId:received.leaseId,operationId:received.operationId,receipt:{version:1,source:'executor',sha256:received.receipt.sha256,messageCount:received.receipt.messageCount}};
    const receipt=context.store.readValue<ToolReceipt>(NS,'operation:'+input.operationId);
    if(!receipt||receipt.version!==1||['runId','cardId','attempt','leaseId','operationId'].some(k=>receipt[k as keyof ToolReceipt]!==input[k as keyof AssistantToolSettlement]))throw new Error('工具完成回执的运行、卡片、尝试或租约不匹配');
    const key='tool-receipt:'+input.operationId,existing=context.store.readValue<AssistantToolSettlement>(NS,key);
    if(existing){if(JSON.stringify(existing)!==JSON.stringify(input))throw new Error('同一工具操作收到冲突的完成回执');return {};}
    return {transaction:{label:'对账工具执行器的真实完成回执',history:false,patches:[{op:'set',domain:'document',namespace:NS,key,value:input},{op:'set',domain:'document',namespace:NS,key:'operation:'+input.operationId,value:{...receipt,status:'completed'}}]}};
  };
  context.commands.register({type:'ai.collaboration.tool.settle@2',validate:(v):v is AssistantToolSettlement=>settlementKey(v)&&v.version===2&&executorReceipt(v.receipt),handle:settle});
  context.commands.register({type:'ai.collaboration.tool.settle@3',validate:(v):v is AssistantBoundToolSettlement=>settlementKey(v)&&v.version===3&&isRecord(v.identity)&&v.identity.version===1&&Number.isSafeInteger(v.identity.epoch)&&Number(v.identity.epoch)>=0&&typeof v.completed==='boolean'&&(v.completed?executorReceipt(v.receipt):v.receipt===undefined),handle:async input=>{
    const current=await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision');if(current.identity?.version!==1||current.identity.epoch!==input.identity.epoch)return {};
    const receipt=context.store.readValue<ToolReceipt>(NS,'operation:'+input.operationId);
    if(!receipt||receipt.version!==1||['runId','cardId','attempt','leaseId','operationId'].some(k=>receipt[k as keyof ToolReceipt]!==input[k as keyof AssistantBoundToolSettlement]))throw new Error('工具完成回执的运行、卡片、尝试或租约不匹配');
    if(input.completed)return settle({version:2,runId:input.runId,cardId:input.cardId,attempt:input.attempt,leaseId:input.leaseId,operationId:input.operationId,receipt:input.receipt!});
    if(receipt.status!=='started')return {};
    return {transaction:{label:'保留未确认工具操作',history:false,patches:[{op:'set',domain:'document',namespace:NS,key:'operation:'+input.operationId,value:{...receipt,status:'unknown'}}]}};
  }});
}

export function engineToolGuard(context:PluginContext,task:CollaborationTaskKey,leaseId:string,dispatch:PluginContext['commands']['dispatch'],signal:AbortSignal,verify?:()=>Promise<void>):AgentOperationGuard{
  const admissions=new Map<string,NonNullable<DocumentRevisionSnapshot['identity']>>();
  const settle=async(operationId:string,completed:boolean,receipt?:AssistantToolSettlement['receipt'])=>{const identity=admissions.get(operationId);if(!identity)throw new Error('工具操作没有当前执行器的准入身份');const input:AssistantBoundToolSettlement={version:3,...task,leaseId,operationId,identity,completed,...receipt?{receipt}:{}};if(signal.aborted){context.commands.defer('ai.collaboration.tool.settle@3',input);return;}await dispatch('ai.collaboration.tool.settle@3',input);};
  return {
    before:async(call:AIChatToolCall)=>{
      signal.throwIfAborted();await verify?.();const operationId=createId('assistant-operation'),identity=(await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision')).identity;if(identity?.version!==1)throw new Error('缺少书籍执行身份，未执行工具');
      await dispatch('ai.collaboration.tool.begin@1',{...task,leaseId,operationId,name:call.name,argumentCharacters:call.arguments.length});
      admissions.set(operationId,identity);
      try{await context.capabilities.request('persistence.barrier@1',undefined,signal);await verify?.();signal.throwIfAborted();
        const currentIdentity=(await context.queries.ask<DocumentRevisionSnapshot>('system.document.revision')).identity;if(currentIdentity?.epoch!==identity.epoch)throw new Error('书籍已替换，工具准入已失效');
        const current=await context.queries.ask<import('../../../protocols/ai-collaboration.ts').CollaborationState>('ai.collaboration.state@1'),run=current.run,work=run?.tasks[task.cardId];
        if(!run||run.id!==task.runId||run.state!=='running'||run.paused||!work||work.attempt!==task.attempt||work.lease?.id!==leaseId||work.status!=='running'||work.stale)throw new Error('工具等待期间流程已暂停或尝试已失效');
        if((await changedCollaborationTasks(context,run)).size)throw new Error('工具操作的输入或技能已过期');await assertCollaborationBindings(context,current.graph,run);signal.throwIfAborted();return operationId;
      }catch(error){await settle(operationId,false).catch(()=>undefined);throw error;}
    },
    after:async(operationId,completed,messages)=>{
      if(completed&&messages?.length){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(messages)));const sha256=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');await settle(operationId,true,{version:1,source:'executor',sha256,messageCount:messages.length});}
      else await settle(operationId,false);
    },
  };
}

import {isRecord,type PluginContext} from '../../core/contracts.ts';
import { scopeAssistantContext } from './assistant-access.ts';
import type {AIAutomationCapability} from '../../protocols/ai-skills.ts';
import type {AIChatToolCall,AIChatMessage,AIPreparedContext,AIToolDefinition} from '../../protocols/ai.ts';
import type {CanvasAgentQueryResult,CanvasAgentReadResult} from '../../protocols/canvas-agent.ts';
import {CANVAS_CONTROL_ACTION_SCHEMA,parseCanvasControlPlan} from '../../services/canvas-control-validation.ts';
import {admittedRoleCapabilities} from './role-access.ts';
import {assertManagerWriteScope} from './collaboration-manager.ts';
import {canvasTurnId,turnAssembly} from './turn-route.ts';
import {hasAutomationCapability,visibleAutomationCapabilities,isCanvasAutomation,workflowAutomationCapabilities} from './automation-capabilities.ts';
import type {GroupRecord} from '../../protocols/groups.ts';
import type {ConnectionGraphSnapshot} from '../../protocols/connections.ts';
import type {ContentSummary} from '../../protocols/content.ts';

const workflowActionSchema = {...CANVAS_CONTROL_ACTION_SCHEMA, properties:{
  ...Object.fromEntries(Object.entries(CANVAS_CONTROL_ACTION_SCHEMA.properties).filter(([key])=>!['x','y','width','height','color','ids'].includes(key))),
  type:{type:'string',enum:['create-node','update-node','create-group','update-group','create-connection','update-connection']},
}};
export const ROLE_CANVAS_TOOLS:AIToolDefinition[]=[
  {type:'function',function:{name:'inspect_canvas_objects',description:'通过画布公共指令通道定位对象。只返回有界元数据；all 分页，search 按名称或正文查找，relations 查关系。',parameters:{type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['state','selection','recent','search','all','relations']},query:{type:'string',maxLength:300},ids:{type:'array',maxItems:80,items:{type:'string'}},cursor:{type:'integer',minimum:0}}}}},
  {type:'function',function:{name:'read_canvas_text',description:'按修订分段读取已定位的文字节点或文本框，每次最多 8192 字符。',parameters:{type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string'},start:{type:'integer',minimum:0},length:{type:'integer',minimum:1,maximum:8192}}}}},
  {type:'function',function:{name:'apply_canvas_operations',description:'提交现有画布操作计划，由所有者校验和执行。由助手的“允许 AI 自主操作与编排”开关授权文字创建、读写修改、连线和群组操作。text/append/edit互斥；文本框可见文字使用title。',parameters:{type:'object',additionalProperties:false,required:['plan'],properties:{
    plan:{type:'object',additionalProperties:false,required:['version','actions'],properties:{version:{type:'integer',enum:[1,2]},actions:{type:'array',maxItems:100,items:workflowActionSchema},answer:{type:'string'}}},
  }}}},
  {type:'function',function:{name:'control_canvas_history',description:'按用户明确要求调用全局撤销或重做，返回实际是否执行。',parameters:{type:'object',additionalProperties:false,required:['action'],properties:{action:{type:'string',enum:['undo','redo']}}}}},
];
export function admittedCanvasRoleTools(capabilities:AIAutomationCapability[]):AIToolDefinition[]{const has=(cap:AIAutomationCapability)=>hasAutomationCapability(capabilities,cap);return ROLE_CANVAS_TOOLS.filter(tool=>tool.function.name==='control_canvas_history'?has('history-undo')||has('history-redo'):tool.function.name==='apply_canvas_operations'?visibleAutomationCapabilities(capabilities).some(cap=>isCanvasAutomation(cap)&&!['canvas-query','text-read','history-undo','history-redo'].includes(cap)):tool.function.name==='read_canvas_text'?has('text-read'):has('canvas-query'));}
/** Per-call fresh grants supplement, never replace, the canvas owner's ordinary admission and revisions. */
export async function executeRoleCanvasTool(context:PluginContext,prepared:AIPreparedContext,call:AIChatToolCall,signal:AbortSignal):Promise<AIChatMessage>{
  context=scopeAssistantContext(context,{sessionId:prepared.sessionId,scope:prepared.accessScope,memorySourceIds:prepared.selectedMemorySourceIds,
    explicitSourceIds:prepared.sources.filter(source=>source.reason==='explicit-reference').map(source=>source.sourceId)});
  const capabilities=workflowAutomationCapabilities(await admittedRoleCapabilities(context,prepared.agentOptions,signal,prepared.sessionId));
  if(!admittedCanvasRoleTools(capabilities).some(tool=>tool.function.name===call.name))throw new Error('角色的画布操作能力未启用或已撤销');
  if(call.arguments.length>100000)throw new Error('画布操作参数超过上限');const args:unknown=JSON.parse(call.arguments);if(!isRecord(args))throw new Error('画布操作参数无效');
  const admission={preparationId:canvasTurnId(prepared),sessionId:prepared.sessionId,prompt:prepared.prompt,sourceIds:prepared.sources.filter(source=>source.kind==='text'&&source.reason==='explicit-reference').map(source=>source.sourceId)};let result:unknown;
  const assertCapability=(capability:AIAutomationCapability)=>{if(!hasAutomationCapability(capabilities,capability))throw new Error('此角色未启用：'+capability);};
  if(call.name==='inspect_canvas_objects'){
    const snapshot=await context.capabilities.request<CanvasAgentQueryResult>('canvasControl.agentQuery@2',{...admission,query:args},signal);
    result={...snapshot,nodes:snapshot.nodes.map(node=>node.presentation==='text-box'?{...node,revision:node.nodeRevision,length:node.title.length,field:'title'}:node)};
  }
  else if(call.name==='read_canvas_text'){
    if(typeof args.id!=='string'||Object.keys(args).some(key=>!['id','start','length'].includes(key)))throw new Error('读取文字参数无效');
    const node=(await context.capabilities.request<ContentSummary[]>('content.canvasSummariesById@1',{nodeIds:[args.id]},signal))[0];
    if(node?.presentation==='text-box'){
      await context.capabilities.request<CanvasAgentReadResult>('canvasControl.agentRead@2',{...admission,id:args.id,start:0,length:1,maxTotalCharacters:32000},signal);
      const start=args.start??0,length=args.length??4000;if(!Number.isSafeInteger(start)||Number(start)<0||Number(start)>node.title.length||!Number.isSafeInteger(length)||Number(length)<1||Number(length)>8192)throw new Error('文本框读取范围无效');
      const text=node.title.slice(Number(start),Number(start)+Number(length)),assembly=turnAssembly(prepared);if((assembly.workflowTitleCharacters??0)+text.length>32000)throw new Error('本轮文本框读取超过 32000 字符');assembly.workflowTitleCharacters=(assembly.workflowTitleCharacters??0)+text.length;
      result={id:node.id,revision:node.nodeRevision??node.revision,nodeRevision:node.nodeRevision,start,text,totalLength:node.title.length,field:'title',...Number(start)+text.length<node.title.length?{nextStart:Number(start)+text.length}:{}};
    }else result=await context.capabilities.request<CanvasAgentReadResult>('canvasControl.agentRead@2',{...admission,...args,maxTotalCharacters:32000},signal);
  }else if(call.name==='control_canvas_history'){
    assertManagerWriteScope(prepared);if(!['undo','redo'].includes(String(args.action))||Object.keys(args).some(key=>key!=='action'))throw new Error('历史操作参数无效');
    assertCapability(args.action==='undo'?'history-undo':'history-redo');
    const dispatch=turnAssembly(prepared).taskDispatch??context.commands.dispatch,changed=await dispatch(args.action==='undo'?'history.undo':'history.redo');
    result={changed,message:changed?(args.action==='undo'?'已撤销上一步操作。':'已重做上一步操作。'):'没有可'+(args.action==='undo'?'撤销':'重做')+'的操作。'};
  }else{
    assertManagerWriteScope(prepared);if(Object.keys(args).some(key=>!['plan','focusIds','setting'].includes(key)))throw new Error('画布计划参数无效');const plan=parseCanvasControlPlan(JSON.stringify(args.plan));
    if(args.focusIds!==undefined)assertCapability('canvas-view');
    if(args.setting!==undefined){if(!isRecord(args.setting)||!['theme','background'].includes(String(args.setting.kind)))throw new Error('画布外观参数无效');assertCapability(args.setting.kind==='theme'?'theme':'canvas-background');}
    for(const action of plan.actions){
      if(action.type==='delete'){
        const [groups,edges]=await Promise.all([context.capabilities.request<GroupRecord[]>('groups.list@1'),context.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')]);
        for(const id of action.ids)assertCapability(groups.some(group=>group.id===id)?'group-remove':edges.connections.some(edge=>edge.id===id)||edges.junctions.some(point=>point.id===id)?'connection-delete':'node-delete');
      }else if(action.type==='create-connection'||action.type==='update-connection'){
        if(action.type==='create-connection')assertCapability('connection-create');else if(['from','to','line','label'].some(key=>key in action))assertCapability('connection-edit');if('color'in action)assertCapability('connection-color');
      }else if(action.type==='create-group'||action.type==='update-group'){
        if(action.type==='create-group')assertCapability('group-create');else if(['title','members'].some(key=>key in action))assertCapability('group-edit');if('color'in action)assertCapability('group-color');
      }else{
        if(action.type==='create-node')assertCapability(action.presentation==='text-box'?'textbox-create':'node-create');
        else{if('title'in action)assertCapability('node-rename');if('text'in action)assertCapability('text-write');if('append'in action)assertCapability('text-append');if('edit'in action)assertCapability('text-replace');if('presentation'in action)assertCapability('node-presentation');}
        if('x'in action||'y'in action)assertCapability('node-move');if('width'in action||'height'in action)assertCapability('node-resize');if('color'in action)assertCapability('node-color');
      }
    }
    const proposal=await context.capabilities.request<{text:string}>('canvasControl.agentPlan@1',{...admission,plan,...args.focusIds!==undefined?{focusIds:args.focusIds}:{},...args.setting!==undefined?{setting:args.setting}:{}},signal);
    signal.throwIfAborted();const dispatch=turnAssembly(prepared).taskDispatch??context.commands.dispatch;
    const offer=await dispatch('canvasControl.offer@1',{...admission,text:proposal.text,complete:true});
    result=offer.directPlanId?await dispatch('canvasControl.generate@1',{id:offer.directPlanId}):offer;
  }
  return {role:'tool',toolCallId:call.id,content:JSON.stringify({version:1,result}).replaceAll('<','\\u003c').replaceAll('>','\\u003e')};
}

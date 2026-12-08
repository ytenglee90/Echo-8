import {isRecord,type PluginContext} from '../../core/contracts.ts';
import type {CanvasOperationParticipant,CanvasOperationParticipantRequest,CanvasOperationPreparation,CanvasOperationReceipt} from '../../protocols/canvas-control.ts';
import type {ContentSummary} from '../../protocols/content.ts';
import {parseCanvasControlPlan,parseOwnedCanvasOperationPlan} from '../../services/canvas-control-validation.ts';
import {readControlOwners,type ControlSnapshot} from './context.ts';
import {planControlApplication} from './planning.ts';

/** No alternate mutation engine: automation and UI both use planControlApplication. */
export function registerCanvasOperation(context:PluginContext){
  for(const version of [1,2] as const)context.commands.register({type:version===1?'canvasControl.execute@1':'canvasControl.execute@2',validate:(value):value is {owner:string;token:string}=>isRecord(value)&&typeof value.owner==='string'&&typeof value.token==='string'&&value.token.length<=200,
    handle:async(input,envelope)=>{
      if(input.owner!==envelope.sourcePlugin)throw new Error('画布操作必须由授权它的功能发起');
      const participant=async(request:CanvasOperationParticipantRequest)=>{
        const replies=(await context.capabilities.requestAll<CanvasOperationParticipant>('canvasControl.operationParticipant@1',request)).filter(reply=>reply.handled);
        if(replies.length!==1)throw new Error('画布操作授权已失效或不唯一');return replies[0]!;
      };
      const prepared=await participant({...input,phase:'prepare'}),admission:CanvasOperationPreparation|undefined=prepared.preparation;
      if(!admission)throw new Error('缺少画布操作范围');
      if(version===2?admission.version!==2:admission.version!==undefined)throw new Error('画布操作准备版本与执行入口不匹配');
      const plan=(version===2?parseOwnedCanvasOperationPlan:parseCanvasControlPlan)(JSON.stringify(admission.plan));
      const [nodes,owners]=await Promise.all([context.capabilities.request<ContentSummary[]>('content.summariesById@1',{nodeIds:admission.sourceIds}),readControlOwners(context)]);
      const ids=new Set(admission.sourceIds),graph=owners.graph??{version:1 as const,connections:[],junctions:[]};
      const snapshot:ControlSnapshot={preparationId:input.token,sessionId:input.owner,prompt:admission.label,expiresAt:Date.now()+30000,writable:ids,nodes,groups:(owners.groups??[]).filter(group=>ids.has(group.id)),graph:{...graph,connections:graph.connections.filter(edge=>ids.has(edge.id))},available:{groups:!!owners.groups,connections:!!owners.graph},origin:{x:0,y:0},allocateCreationTitles:true,externalTargets:admission.targets};
      snapshot.initialLabelSizes=admission.initialLabelSizes;
      if(version===2)snapshot.ownedOperation={version:2};
      snapshot.connectionControls=admission.connectionControls;
      const changes=plan.actions.length?await planControlApplication(context,snapshot,plan):{patches:[],events:[],created:{},nodes:[]};
      const receipt:CanvasOperationReceipt={created:changes.created,nodes:changes.nodes??[]};
      const committed=await participant({...input,phase:'commit',receipt});
      return {result:receipt,transaction:{label:admission.label,history:admission.history,patches:[...changes.patches,...committed.patches??[]],events:[...changes.events??[],...committed.events??[]]}};
    }});
}

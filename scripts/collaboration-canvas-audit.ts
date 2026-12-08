/** Observation only: preserve the production router, provider and owner results verbatim. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import type {ApplicationKernel} from '../src/core/kernel.ts';
import type {CanvasOperationParticipant,CanvasOperationParticipantRequest,CanvasOperationReceipt} from '../src/protocols/canvas-control.ts';
import type {CollaborationState,CollaborationSource} from '../src/protocols/ai-collaboration.ts';
import {isTitleConnection,type ConnectionGraphSnapshot} from '../src/protocols/connections.ts';
import {collaborationLinks} from '../src/plugins/ai-assistant/collaboration-canvas.ts';

const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
export interface CanvasWriteAudit {token:string;action:string;id:string;revision:number;length:number;sha256:string}
export interface CanvasAuditHistory {canvasCommands?:Array<Record<string,unknown>>;canvasWrites?:CanvasWriteAudit[]}
export function observeCollaborationCanvas(kernel:ApplicationKernel){
  const preparations=new Map<string,CanvasOperationParticipant['preparation']>();
  const originalAll=kernel.capabilities.requestAll.bind(kernel.capabilities),originalInvoke=kernel.router.invoke.bind(kernel.router);
  const commands:Array<Record<string,unknown>>=[],writes:CanvasWriteAudit[]=[];
  kernel.capabilities.requestAll=async function<T=unknown>(key:string,input?:unknown,signal?:AbortSignal):Promise<T[]>{
    const result=await originalAll<T>(key,input,signal);
    if(key==='canvasControl.operationParticipant@1'){
      const request=input as CanvasOperationParticipantRequest;
      if(request.phase==='prepare'){const entries=(result as CanvasOperationParticipant[]).filter(item=>item.handled&&item.preparation);assert.equal(entries.length,1);preparations.set(request.token,entries[0]!.preparation);}
    }
    return result;
  };
  kernel.router.invoke=async function<T=unknown>(...args:Parameters<typeof kernel.router.invoke>):Promise<T>{
    if(args[0]!=='canvasControl.execute@1')return originalInvoke<T>(...args);
    const request=args[1] as {owner:string;token:string},entry:Record<string,unknown>={command:args[0],source:args[2],owner:request.owner,token:request.token,startedAt:new Date().toISOString()};commands.push(entry);
    try{
      const result=await originalInvoke<T>(...args),receipt=result as CanvasOperationReceipt,prepared=preparations.get(request.token);assert(prepared);
      entry.status='applied';entry.label=prepared.label;entry.created=receipt.created;
      entry.actions=prepared.plan.actions.map(action=>{
        if(action.type==='create-node'||action.type==='update-node'){
          const id=action.type==='create-node'?receipt.created[action.ref]!:action.id,node=receipt.nodes.find(node=>node.id===id)!;assert(node);
          const body=action.type==='create-node'?action.text:action.text??action.edit?.insert;
          if(body!==undefined)writes.push({token:request.token,action:action.type,id,revision:node.revision,length:body.length,sha256:hash(body)});
          return {type:action.type,id,title:action.title,length:body?.length};
        }
        if(action.type==='create-connection')return {type:action.type,id:receipt.created[action.ref],from:receipt.created[action.from]??action.from,to:receipt.created[action.to]??action.to,line:action.line};
        return {...action};
      });
      return result;
    }catch(error){entry.status='failed';entry.error=error instanceof Error?error.message:String(error);throw error;}
    finally{entry.finishedAt=new Date().toISOString();preparations.delete(request.token);}
  };
  async function verify(state:CollaborationState,read:(source:CollaborationSource)=>Promise<string>,history:CanvasAuditHistory[]=[]){
    const allCommands=[...history.flatMap(report=>report.canvasCommands??[]),...commands],allWrites=[...history.flatMap(report=>report.canvasWrites??[]),...writes];
    assert.equal(state.run?.state,'completed');
    const raw=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
    assert.deepEqual(await kernel.capabilities.requestAll('connections.projection@1'),[]);
    assert.deepEqual(await kernel.capabilities.request('connections.displayGraph@1'),raw);
    const links=collaborationLinks(state.graph,state.run),lineAudit=[];
    for(const link of links){const edge=raw.connections.find(edge=>edge.from.nodeId===link.from&&edge.to.nodeId===link.to);assert(edge,'Missing actual connection');assert.equal(isTitleConnection(edge),link.relation==='insert');const command=allCommands.find(command=>command.status==='applied'&&(command.actions as Array<{type:string;id?:string}>|undefined)?.some(action=>action.type==='create-connection'&&action.id===edge.id));assert(command,'No command created actual connection');lineAudit.push({id:edge.id,from:link.from,to:link.to,kind:link.kind,relation:link.relation,line:isTitleConnection(edge)?'dashed':'solid',commandToken:command.token});}
    assert(lineAudit.some(edge=>edge.line==='dashed'));assert.equal(raw.connections.length,links.length);
    const outputWrites=[];
    for(const task of Object.values(state.run!.tasks))for(const source of task.outputs){const body=await read(source),write=allWrites.find(write=>write.id===source.id&&write.revision===source.revision&&write.length===source.length&&write.sha256===hash(body));assert(write,'Output did not pass through an actual canvas command');outputWrites.push({...source,commandToken:write.token,sha256:write.sha256});}
    assert.equal(outputWrites.length,18);
    return {commands:allCommands,writes:allWrites,outputWrites,lineAudit,rawConnections:raw.connections.length,solid:lineAudit.filter(edge=>edge.line==='solid').length,dashed:lineAudit.filter(edge=>edge.line==='dashed').length,allGeneratedNodesUsedCanvasCommand:true,noAIProjection:true};
  }
  return {commands,writes,verify,restore(){kernel.capabilities.requestAll=originalAll;kernel.router.invoke=originalInvoke;}};
}

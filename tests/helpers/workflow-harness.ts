import assert from 'node:assert/strict';
import type { PluginContext } from '../../src/core/contracts.ts';
import { ApplicationKernel } from '../../src/core/kernel.ts';
import { createAIAssistantPlugin } from '../../src/plugins/ai-assistant/model.ts';
import { createSkillBundle } from '../../src/plugins/ai-assistant/skill-bundle-layout.ts';
import { parseStandardSkill,serializeStandardSkill } from '../../src/plugins/ai-assistant/skill-package-format.ts';
import { createCanvasControlPlugin } from '../../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../../src/plugins/import-export/codec.ts';
import { defineManifest } from '../../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import type { CollaborationPlan,CollaborationState } from '../../src/protocols/ai-collaboration.ts';
import type { AIGenerateRequest,AIGenerateResult } from '../../src/protocols/ai.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';
import type { SkillAcceptanceContract } from '../../src/protocols/skill-acceptance.ts';
export const generated=(text:string):AIGenerateResult=>({text,provider:'fixed-fixture',model:'fixed-fixture',finishReason:'stop',usage:{inputTokens:10,outputTokens:5,inputEstimated:false,outputEstimated:false}});
export const workflowTask=(ref:string,upstreamRefs:string[]=[],skillIds=['builtin/task-execution']):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:'CASE='+ref,upstreamRefs,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds}});
export async function workflowHarness(generate:(request:AIGenerateRequest,signal:AbortSignal)=>Promise<AIGenerateResult>|AIGenerateResult=()=>generated('固定成果')){
 const requests:AIGenerateRequest[]=[],provider={manifest:defineManifest('workflow-reliability-fixture','可靠性测试',{providesCapabilities:['ai.generate@1']}),start(context:PluginContext){context.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async(request,signal)=>{requests.push(request);return generate(request,signal??new AbortController().signal);}});}};
 const create=()=>new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
 let kernel=create();await kernel.start();
 const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test'),ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test'),state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const stop=async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);};
 const wait=async(predicate:(s:CollaborationState)=>boolean,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){const s=await state();if(predicate(s))return s;await new Promise(r=>setTimeout(r,5));}const s=await state();assert.fail(JSON.stringify({state:s.run?.state,paused:s.run?.paused,tasks:Object.values(s.run?.tasks??{}).map(t=>({id:t.cardId,status:t.status,error:t.error}))}));};
 const book=async()=>serializeProject(await ask<ProjectSource>('system.project.source'));
 return {get kernel(){return kernel;},requests,dispatch,ask,state,stop,wait,book,
   plan:async(tasks:CollaborationPlan['tasks'],concurrency=4)=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency,tasks}),
   reopen:async(releaseInFlight?:()=>void)=>{const blob=await book(),before=requests.length;const stopping=stop();releaseInFlight?.();await stopping;kernel=create();await kernel.start();await dispatch('system.document.replace',await parseProject(blob));const current=await ask<{identity:{epoch:number}}>('system.document.revision');await dispatch('ai.collaboration.recover@2',{epoch:current.identity.epoch});assert.equal(requests.length,before);},
   skill:async(id:string,contract:SkillAcceptanceContract)=>{const bundle=createSkillBundle(id,id,'资料与证据验收测试'),parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:id,metadata:{...parsed.metadata,'echo8-output-contract':'references/format.json'}});bundle.files.push({path:'references/format.json',text:JSON.stringify({version:2,kind:'text',acceptance:contract})});return dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});},
 };
}

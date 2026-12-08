import {writeFile} from 'node:fs/promises';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {defineManifest} from '../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {createSkillBundle} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {parseStandardSkill,serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {assertOutputContract,isSkillOutputContract,type SkillOutputContract} from '../src/protocols/skill-output-contract.ts';
import type {PluginContext} from '../src/core/contracts.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../src/protocols/ai.ts';
import type {CollaborationPlan,CollaborationState} from '../src/protocols/ai-collaboration.ts';

/** Isolated audit probes: synthetic data, no user books, no network, no product mutations. */
const response=(text:string):AIGenerateResult=>({text,provider:'audit-fixture',model:'audit-model',finishReason:'stop'});
const task=(ref:string,upstreamRefs:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name:ref,instruction:ref,upstreamRefs,inputNodeIds:[],memorySourceIds:[],outputTitles:[ref+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}});
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
async function harness(generate:(request:AIGenerateRequest)=>Promise<AIGenerateResult>){
  const requests:AIGenerateRequest[]=[];
  const provider={manifest:defineManifest('engine-audit-fixture','audit',{providesCapabilities:['ai.generate@1']}),start(c:PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:async request=>{requests.push(request);return generate(request);}});}};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()]);await kernel.start();
  const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.audit');
  const state=()=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.audit');
  const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<400;i++){const s=await state();if(predicate(s))return s;await delay(10);}throw new Error('Audit wait timed out: '+JSON.stringify(await state()));};
  const plan=async(tasks:CollaborationPlan['tasks'])=>dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:(await state()).graph.revision,concurrency:2,tasks});
  const skill=async(id:string,contract:SkillOutputContract)=>{const bundle=createSkillBundle(id,id,'审计用结构化输出');const parsed=parseStandardSkill(bundle.markdown);bundle.markdown=serializeStandardSkill({...parsed,name:id,metadata:{...parsed.metadata,'echo8-output-contract':'result.json'}});bundle.files.push({path:'result.json',text:JSON.stringify(contract)});return dispatch<{id:string}>('ai.skills.saveBundle@1',{version:1,...bundle});};
  const close=async()=>{for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);};
  return {kernel,dispatch,state,wait,plan,skill,close,requests};
}
type Finding={id:string;expected:string;observed:unknown;reproduced:boolean};
const findings:Finding[]=[];
async function probe(id:string,work:()=>Promise<Omit<Finding,'id'>>){try{findings.push({id,...await work()});}catch(error){findings.push({id,expected:'Probe completes',observed:{error:error instanceof Error?error.message:String(error)},reproduced:false});process.exitCode=1;}}

await probe('manual-publish-contract',async()=>{
  const h=await harness(async request=>response(request.messages.some(m=>m.content.includes('任务要求：\nproducer'))?'{"headline":"事实"}':'后续成果'));
  try{
    const skill=await h.skill('audit-headline',{version:1,kind:'json',schema:{type:'object',properties:{headline:{type:'string'}},required:['headline']}});
    await h.plan([{...task('producer'),autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}},task('consumer',['producer'])]);await h.dispatch('ai.collaboration.start@1');
    const before=await h.wait(s=>s.run?.tasks[s.graph.cards[0]!.id]?.status==='review'),run=before.run!,card=before.graph.cards[0]!,producer=run.tasks[card.id]!,output=producer.outputs[0]!;
    // Two adjacent public intents reproduce an edit followed by publish before background invalidation.
    const edit=h.dispatch('content.applyDelta',{nodeId:output.id,start:0,deleteCount:output.length,insert:'{"headline":7}',expectedRevision:output.revision});
    const publication=h.dispatch('ai.collaboration.publish@1',{runId:run.id,cardId:card.id,attempt:producer.attempt});
    const outcomes=await Promise.allSettled([edit,publication]);if(outcomes[0]!.status==='rejected')throw outcomes[0]!.reason;
    const rejected=outcomes[1]!.status==='rejected'?String(outcomes[1]!.reason):undefined;await delay(80);const after=await h.state();
    const inherited=h.requests.slice(1).some(request=>{const raw=request.messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'))?.content;return raw&&JSON.parse(raw.slice(raw.indexOf('\n')+1)).some((item:{text:string})=>item.text==='{"headline":7}');});
    return {expected:'Invalid edited JSON is rejected at manual publication',observed:{rejected:rejected??null,producer:after.run?.tasks[card.id]?.status,consumer:after.run?.tasks[before.graph.cards[1]!.id]?.status,calls:h.requests.length,invalidDataInDownstreamRequest:inherited},reproduced:!rejected&&inherited};
  }finally{await h.close();}
});

await probe('incompatible-json-skills',async()=>{
  const h=await harness(async()=>response('{"value":"文字"}'));
  try{
    const a=await h.skill('audit-string',{version:1,kind:'json',schema:{type:'object',required:['value'],properties:{value:{type:'string'}}}}),b=await h.skill('audit-number',{version:1,kind:'json',schema:{type:'object',required:['value'],properties:{value:{type:'number'}}}});
    await h.plan([{...task('conflict'),agentOptions:{version:1,mode:'auto',skillIds:[a.id,b.id]}}]);let rejected:string|undefined;
    try{await h.dispatch('ai.collaboration.start@1');}catch(error){rejected=String(error);}
    if(!rejected)await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));
    const final=await h.state();return {expected:'Contradictory declared field types fail before generation',observed:{startRejected:rejected??null,calls:h.requests.length,error:Object.values(final.run?.tasks??{})[0]?.error},reproduced:!rejected&&h.requests.length>0};
  }finally{await h.close();}
});

await probe('unfulfillable-array-contract',async()=>{
  const contract:SkillOutputContract={version:1,kind:'json',schema:{type:'array',items:{type:'integer'},minItems:2001,maxItems:2001}};
  let error:string|undefined;try{assertOutputContract(JSON.stringify(Array.from({length:2001},()=>0)),contract);}catch(e){error=String(e);}
  return {expected:'Accepted contracts must be satisfiable within declared limits',observed:{declarationAccepted:isSkillOutputContract(contract),outputItems:2001,error:error??null},reproduced:isSkillOutputContract(contract)&&!!error};
});

await probe('startup-blocks-command-lane',async()=>{
  const h=await harness(async()=>response('成果'));let entered=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  const stop=h.kernel.capabilities.register('audit-slow-journal',{key:'persistence.barrier@1',priority:100,invoke:async()=>{entered=true;await gate;return {version:1,mode:'session',revision:0};}});
  try{
    await h.plan([task('prepare')]);const start=h.dispatch('ai.collaboration.start@1');for(let i=0;i<100&&!entered;i++)await delay(5);
    let editFinished=false;const at=performance.now();const edit=h.dispatch('node.create',{title:'并行操作',body:'仅审计数据'}).then(()=>{editFinished=true;});await delay(150);const blocked=!editFinished;
    release();await Promise.all([start,edit]);return {expected:'Slow preparation can be cancelled without blocking unrelated canvas commands',observed:{slowStorageEntered:entered,unrelatedCommandBlockedFor150ms:blocked,elapsedMs:Math.round(performance.now()-at)},reproduced:entered&&blocked};
  }finally{release();stop();await h.close();}
});

await probe('unknown-tool-reconciliation',async()=>{
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const h=await harness(async()=>{await gate;return response('成果');});
  try{
    await h.plan([task('operation')]);await h.dispatch('ai.collaboration.start@1');const s=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.lease?.started)),run=s.run!,card=s.graph.cards[0]!,currentTask=run.tasks[card.id]!;
    await h.dispatch('ai.collaboration.tool.begin@1',{runId:run.id,cardId:card.id,attempt:currentTask.attempt,leaseId:currentTask.lease!.id,operationId:'audit-op',name:'read_skill_resource',argumentCharacters:0});await h.dispatch('ai.collaboration.recover@1');
    await h.dispatch('ai.collaboration.tool.settle@1',{runId:run.id,operationId:'audit-op',completed:true});const receipt=h.kernel.store.snapshot().document.namespaces.aiCollaboration!['operation:audit-op'];
    return {expected:'A confirmed late receipt can reconcile an unknown operation without replay',observed:receipt,reproduced:(receipt as {status?:string}).status==='unknown'};
  }finally{release();await h.close();}
});

await writeFile('artifacts/assistant-engine-audit-probes-20261201.json',JSON.stringify({date:'2026-12-01',network:'none',productFilesChanged:false,findings},null,2));
for(const f of findings)console.log(`${f.id}: ${f.reproduced?'REPRODUCED':'NOT_REPRODUCED'} ${JSON.stringify(f.observed)}`);

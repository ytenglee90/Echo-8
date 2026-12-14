/** Deterministic model oracle for exercising the production workflow, never a second scheduler. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ApplicationKernel} from '../../src/core/kernel.ts';
import {defineManifest} from '../../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../../src/plugins/ai-assistant/model.ts';
import {parseProject,serializeProject} from '../../src/plugins/import-export/codec.ts';
import type {AIChatMessage,AIGenerateRequest,AIGenerateResult} from '../../src/protocols/ai.ts';
import type {CollaborationCard,CollaborationGraph,CollaborationPlan,CollaborationSource,CollaborationState} from '../../src/protocols/ai-collaboration.ts';
import type {CollaborationPolicyView} from '../../src/protocols/ai-collaboration-execution.ts';
import type {ConnectionGraphSnapshot} from '../../src/protocols/connections.ts';
import type {ContentSummary} from '../../src/protocols/content.ts';
import type {GroupRecord} from '../../src/protocols/groups.ts';
import type {ProjectSource} from '../../src/protocols/files.ts';

export const STRESS_VERSION=1;
export const PRIVATE_CANARY='UNCONNECTED_LARGE_DOCUMENT_MUST_NEVER_ENTER_MODEL_8f41';
export const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
export const refOf=(card:Pick<CollaborationCard,'instruction'>)=>/STRESS_TASK=([A-Z]\d{2}(?:S\d)?)/u.exec(card.instruction)![1]!;
export interface StressSpec {ref:string;parents:string[];outputTitles:string[];sequence:boolean;review?:'inner-a'|'inner-b'|'outer';lane?:number;slot?:number;inputIds:string[];groupIds:string[]}
export interface StressFixture {version:1;book:Uint8Array;specs:StressSpec[];background:Record<string,string>;groups:number;initialNodes:number;initialConnections:number;guideId:string;groupOutputCards:number;bulkPlanError?:string}
export interface StressCall {ref:string;ordinal:number;item?:number;inputCount:number;inputCharacters:number;inputHashes:Array<{id:string;revision:number;sha256:string}>;outputTitles:string[];bodyHashes:string[];passed?:boolean;start:number;end?:number;injected?:string}
interface Evidence {source:CollaborationSource;text:string;range?:{start:number;length:number}}
interface StressBody {stressVersion:1;task:string;ordinal:number;item:number;title:string;inputsDigest:string;sourceCount:number;summary:string}
const parseBody=(text:string):StressBody|undefined=>{try{const v=JSON.parse(text);if(v.stressVersion===1)return v;const nested=v.version===1&&v.checks?.[0]?.finding?JSON.parse(v.checks[0].finding):undefined;return nested?.stressVersion===1?nested:undefined;}catch{return undefined;}};
const sourceText=(messages:AIChatMessage[])=>{
  const message=messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'));
  assert(message,'Request lost source envelope');return JSON.parse(message.content.slice(message.content.indexOf('\n')+1)) as Evidence[];
};

export class StressOracle {
  calls:StressCall[]=[];active=0;maxActive=0;
  latest=new Map<string,Map<string,string>>();
  private counts=new Map<string,number>();
  private injected=new Set<string>();
  private malformedCount=0;
  readonly specs:StressSpec[];
  readonly options:{delayMs?:number;failOnce?:string;malformedOnce?:string;malformedAttempts?:number;gate?:(call:StressCall)=>Promise<void>};
  constructor(specs:StressSpec[],options:StressOracle['options']={}){this.specs=specs;this.options=options;}
  async respond(messages:AIChatMessage[]):Promise<string>{
    const task=messages.find(m=>m.content.startsWith('任务要求：\n'));assert(task,'Request missing current task');
    const ref=refOf({instruction:task.content}),spec=this.specs.find(s=>s.ref===ref);assert(spec,`Unknown task ${ref}`);
    const rawTitles=JSON.parse(/\n成果标题（按顺序）：([^\n]+)/u.exec(task.content)![1]!) as string[];
    const titles=rawTitles.map(title=>title.replace(/（目标 \d+）$/u,''));
    const item=spec.sequence?spec.outputTitles.indexOf(titles[0]!):undefined;
    assert.deepEqual(titles,spec.sequence?[spec.outputTitles[item!]]:spec.outputTitles,`${ref}: output routing`);
    const ordinal=(this.counts.get(ref)??0)+1;this.counts.set(ref,ordinal);
    const evidence=sourceText(messages);assert(!JSON.stringify(messages).includes(PRIVATE_CANARY),'Unconnected large text leaked into request');
    const inputs=evidence.map(e=>({id:e.source.id,revision:e.source.revision,sha256:hash(e.text)}));
    for(const id of spec.inputIds)assert(evidence.some(e=>e.source.id===id),`${ref}: missing connected input ${id}`);
    for(const parent of spec.parents){
      const expected=this.latest.get(parent);assert(expected,`${ref}: admitted before ${parent}`);
      const required:string[]=spec.sequence&&parent===spec.parents[0]?[spec.outputTitles[item!]!.replace(ref,parent)]:[...expected.keys()];
      for(const title of required){
        const body=evidence.find(e=>parseBody(e.text)?.task===parent&&parseBody(e.text)?.title===title);
        assert(body,`${ref}: missing ${parent}/${title}`);
        assert.equal(hash(body.text),expected.get(title),`${ref}: consumed obsolete round of ${parent}/${title}`);
      }
    }
    // Validate sequential self-handoff as well as dependency handoff.
    if(spec.sequence&&item!>0){const previous=this.latest.get(ref)!.get(spec.outputTitles[item!-1]!);assert(evidence.some(e=>hash(e.text)===previous),`${ref}: missing previous item`);}
    const passed=spec.review==='inner-a'?true:spec.review==='inner-b'?ordinal%2===0:spec.review==='outer'?ordinal%2===0:undefined;
    let bodies=titles.map((title,index)=>JSON.stringify({stressVersion:1,task:ref,ordinal,item:item??index,title,inputsDigest:hash(JSON.stringify(inputs)),sourceCount:inputs.length,summary:`${ref} 的第 ${item===undefined?index+1:item+1} 份成果。本轮读取 ${evidence.length} 份已准入原文；完整来源、修订和散列记录在配套执行报告。本内容由确定性测试模型产生，用于验证流程连接，不代表真实模型的业务判断。`} satisfies StressBody));
    if(spec.review){const source=evidence.find(e=>e.text.trim())!;bodies=bodies.map(body=>JSON.stringify({version:1,checks:[{id:'builtin/content-review:task-requirements',status:passed?'pass':'fail',finding:body,change:passed?'':'按合成返工信号重新执行当前循环范围。',evidence:[{sourceId:source.source.id,revision:source.source.revision,quote:source.text.slice(0,80)}]}]}));}
    const call:StressCall={ref,ordinal,...item!==undefined?{item}:{},inputCount:evidence.length,inputCharacters:evidence.reduce((n,e)=>n+e.text.length,0),inputHashes:inputs,outputTitles:titles,bodyHashes:bodies.map(hash),...passed!==undefined?{passed}:{},start:Date.now()};
    this.calls.push(call);this.active++;this.maxActive=Math.max(this.maxActive,this.active);
    try{
      await this.options.gate?.(call);
      await new Promise(r=>setTimeout(r,this.options.delayMs??4+(ordinal*7+ref.charCodeAt(0))%13));
      if(this.options.failOnce===ref&&!this.injected.has('transport')){this.injected.add('transport');call.injected='transport';throw new Error('STRESS_INJECTED_TRANSPORT_FAILURE');}
      if(this.options.malformedOnce===ref&&this.malformedCount<(this.options.malformedAttempts??1)){this.malformedCount++;this.injected.add('format');call.injected='format';return JSON.stringify({outputs:[]});}
      const previous=this.latest.get(ref)??new Map<string,string>();for(const [i,title]of titles.entries())previous.set(title,hash(bodies[i]!));this.latest.set(ref,previous);
      if(spec.review)return JSON.stringify({outputs:bodies.map(body=>({body})),loopVerdict:{version:1,passed,feedback:passed?'':`${ref} 测试返工信号：必须重新执行当前循环范围后再次验收。`}});
      return bodies.length===1?bodies[0]!:JSON.stringify({outputs:bodies.map(body=>({body}))});
    }finally{this.active--;call.end=Date.now();}
  }
  generate=async(request:AIGenerateRequest):Promise<AIGenerateResult>=>({text:await this.respond(request.messages),provider:'deterministic-stress',model:'stress-oracle-v1',finishReason:'stop',usage:{inputTokens:100,outputTokens:100}});
}

export async function stressKernel(oracle?:StressOracle){
  const provider={manifest:defineManifest('workflow-stress-provider','Deterministic workflow fixture',{providesCapabilities:['ai.generate@1']}),start(c:import('../../src/core/contracts.ts').PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:r=>{assert(oracle,'Fixture generation cannot call a model');return oracle.generate(r);}});}};
  const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
  await kernel.start();return kernel;
}
export const dispatch=<T=unknown>(kernel:ApplicationKernel,type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
export const state=(kernel:ApplicationKernel)=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');
export async function stop(kernel:ApplicationKernel){for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
export async function waitState(kernel:ApplicationKernel,predicate:(s:CollaborationState)=>boolean,timeout=180000){const end=Date.now()+timeout;while(Date.now()<end){const s=await state(kernel);if(predicate(s))return s;if(s.run&&Object.values(s.run.tasks).some(t=>t.status==='failed'))throw new Error('Workflow failed: '+JSON.stringify(Object.values(s.run.tasks).filter(t=>t.status==='failed').map(t=>({cardId:t.cardId,error:t.error}))));await new Promise(r=>setTimeout(r,100));}throw new Error('Workflow timeout: '+JSON.stringify(await state(kernel)));}
export async function bookBytes(kernel:ApplicationKernel,compact=true){const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');const exported=compact?{...source,history:{undo:[],redo:[]}}:source;return new Uint8Array(await(await serializeProject(exported)).arrayBuffer());}
export async function openBook(kernel:ApplicationKernel,bytes:Uint8Array){await dispatch(kernel,'system.document.replace',await parseProject(new Blob([bytes as Uint8Array<ArrayBuffer>])));}
const pad=(n:number)=>String(n).padStart(2,'0');

/** Uses public routed commands; all task relationships become real native connections. */
export async function createStressFixture(options:{lanes?:number;backgroundNodes?:number;ordinaryLinks?:number;largeCharacters?:number;log?:(stage:string)=>void}={}):Promise<StressFixture>{
  const lanes=options.lanes??8,nodeCount=options.backgroundNodes??2000,ordinaryLinks=options.ordinaryLinks??200;
  assert(lanes>=1&&lanes<=8);assert(nodeCount>=lanes*10+8);
  const kernel=await stressKernel();
  try{
    const background:Record<string,string>={},nodeIds:string[]=[],groupIds:string[]=[],specs:StressSpec[]=[];
    const create=async(title:string,body:string,x:number,y:number)=>{const node=await dispatch<{id:string}>(kernel,'node.create',{title,body,x,y});return node.id;};
    const guideId=await create('开始这里｜100 卡复杂流程压力画布',`这是确定性流程验证样本，不含模型密钥。\n\n画布包含 ${lanes*10+20} 张助手卡，8 路并行、嵌套及共同验收、逐份成果、群组输入与群组输出。\n\nSTRESS_TASK 标记只供测试模型定位任务，所有运行关系由真实连线决定。普通模型可运行，但没有义务复现测试模型的轮次与 JSON 散列。\n\n参考配套验证报告。运行前文件保留空成果目标；运行后文件保留实际发布结果、循环历史和装配回执。导出副本省略全局撤销栈，执行历史保留。\n\n最下方为大量背景资料，其中巨型资料没有连接到助手，应始终不进入模型请求。`,-500,-450);
    options.log?.('creating text nodes');
    for(let i=0;i<nodeCount;i++){
      const body=i===nodeCount-1?PRIVATE_CANARY+'\n'+('未连接的大文本，不应成为模型上下文。\n'.repeat(Math.ceil((options.largeCharacters??2000000)/22))).slice(0,options.largeCharacters??2000000):`资料索引 ${i}；来源标识 DATA-${String(i).padStart(4,'0')}。\n`+('通用流程验证资料：编号、修订、来源与范围必须准确交接。\n'.repeat(10));
      const x=i<lanes*10?-650+(i%10)*900:(i%40)*360,y=i<lanes*10?Math.floor(i/10)*2300+350:lanes*2300+1000+Math.floor(i/40)*240;
      const id=await create(`资料 ${String(i).padStart(4,'0')}`,body,x,y);nodeIds.push(id);background[id]=hash(body);
      if(i>0&&i%400===0)options.log?.(`text nodes ${i}/${nodeCount}`);
    }
    const makeGroup=async(title:string,ids:string[])=>{await dispatch(kernel,'selection.set',{ids});return (await dispatch<{id:string}>(kernel,'group.create',{title})).id;};
    for(let i=0;i<nodeIds.length;i+=10)groupIds.push(await makeGroup(`资料群组 ${pad(i/10)}｜十份独立资料`,nodeIds.slice(i,i+10)));
    const tasks:CollaborationPlan['tasks']=[];let groupOutputCards=0;
    const add=async(ref:string,parents:string[],lane:number|undefined,slot:number|undefined,review?:StressSpec['review'],sequence=false)=>{
      const outputTitles=Array.from({length:4},(_,j)=>`${ref} 成果 ${j+1}`),index=specs.length,inputIds=[nodeIds[index]!],inputGroups=index%5===0?[groupIds[Math.floor(index/10)]!]:[];
      const spec:StressSpec={ref,parents,outputTitles,sequence,...review?{review}:{},...lane!==undefined?{lane,slot}:{},inputIds,groupIds:inputGroups};specs.push(spec);
      let outputNodeIds:string[]|undefined,outputGroupId:string|undefined;
      if(index%5!==4){outputNodeIds=[];for(let j=0;j<4;j++)outputNodeIds.push(await create(outputTitles[j]!,'',lane===undefined?10000+(index%5)*1200:(slot??0)*900,lane===undefined?lanes*2300+300+(index-80)*180:lane*2300+850+j*210));
        if(index%5===0){outputGroupId=await makeGroup(`${ref} 成果群组`,outputNodeIds);outputNodeIds=undefined;groupOutputCards++;}}
      tasks.push({ref,name:ref+(review?' 验收':sequence?' 逐份执行':' 处理'),instruction:`STRESS_TASK=${ref}\n按已连接的资料与上游成果执行通用数据交接任务。每份成果记录当前来源、修订及内容散列。不得读取未连接资料。此卡用于验证执行引擎，业务要求由已选技能承担。`,upstreamRefs:parents,inputNodeIds:inputIds,memorySourceIds:[],outputTitles,autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[review?'builtin/content-review':'builtin/task-execution']},...outputNodeIds?{outputNodeIds}:{},...inputGroups.length||outputGroupId?{objectBindings:{version:1,inputGroupIds:inputGroups,insertionGroupIds:inputGroups,...outputGroupId?{outputGroupId}:{}}}:{},...review?{loopEnabled:true,loop:{version:2,entryId:`L${pad(lane!)}S${review==='outer'?0:1}`,criteriaSource:'skills',maxRounds:3}}:{},...sequence?{sequence:{version:1,inputs:parents.length?[{upstreamId:parents[0]!,outputIndexes:outputTitles.map((_,j)=>[j])}]:[]}}:{}});
    };
    options.log?.('creating 100 assistant cards and 400 output routes');
    for(let lane=0;lane<lanes;lane++){
      const ref=(s:number)=>`L${pad(lane)}S${s}`;
      await add(ref(0),[],lane,0);await add(ref(1),[ref(0)],lane,1);await add(ref(2),[ref(1)],lane,2);await add(ref(3),[ref(1)],lane,3);
      await add(ref(4),[ref(2),ref(3)],lane,4,'inner-a');await add(ref(5),[ref(2),ref(3)],lane,5,'inner-b');
      await add(ref(6),[ref(0)],lane,6);await add(ref(7),[ref(4),ref(5),ref(6)],lane,7);await add(ref(8),[ref(7)],lane,8,'outer');await add(ref(9),[ref(8)],lane,9,undefined,true);
    }
    for(let i=0;i<20;i++){
      const parents=i<8?[`L${pad(i%lanes)}S9`,`L${pad((i+1)%lanes)}S9`]:i<12?Array.from({length:8},(_,j)=>`X${pad(j)}`):i<16?['X08','X09','X10','X11']:i<19?['X12','X13','X14','X15']:['X16','X17','X18'];
      await add('X'+pad(i),[...new Set(parents)],undefined,undefined,undefined,i>=16);
    }
    await dispatch<CollaborationGraph>(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:8,tasks});
    for(const card of (await state(kernel)).graph.cards){const spec=specs.find(s=>s.ref===refOf(card))!;await dispatch(kernel,'ai.collaboration.move@1',{cardId:card.id,x:spec.lane===undefined?10000+(Number(spec.ref.slice(1))%4)*1000:spec.slot!*900,y:spec.lane===undefined?Math.floor(Number(spec.ref.slice(1))/4)*1700:spec.lane*2300});}
    const p=await kernel.router.ask<CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test');await dispatch(kernel,'ai.collaboration.policy@1',{version:1,expectedRevision:p.revision,policy:{version:1,maxRequests:1000,maxTokens:12000000,maxRetries:2}});
    options.log?.('creating background connections');
    for(let i=0;i<ordinaryLinks;i++){const from=lanes*10+i%(nodeCount-lanes*10-1),to=lanes*10+(i*37+11)%(nodeCount-lanes*10-1);if(from===to)continue;await dispatch(kernel,'connection.create',{from:{nodeId:nodeIds[from],side:'right'},to:{nodeId:nodeIds[to],side:'left'}});if(i%50===49)options.log?.(`background connections ${i+1}/${ordinaryLinks}`);}
    await dispatch(kernel,'selection.clear');
    const book=await bookBytes(kernel),connections=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
    return {version:1,book,specs,background,groups:(await kernel.capabilities.request<GroupRecord[]>('groups.list@1')).length,initialNodes:(await kernel.capabilities.request<ContentSummary[]>('content.summaries@1')).length,initialConnections:connections.connections.length,guideId,groupOutputCards};
  }finally{await stop(kernel);}
}

export async function verifyStressCompletion(kernel:ApplicationKernel,fixture:StressFixture,oracle:StressOracle){
  const s=await state(kernel),run=s.run!;assert.equal(run.state,'completed');assert.equal(Object.keys(run.tasks).length,fixture.specs.length);
  const summaries=await kernel.capabilities.request<ContentSummary[]>('content.summaries@1'),groups=await kernel.capabilities.request<GroupRecord[]>('groups.list@1'),native=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  const read=async(id:string,length:number)=>{const parts:string[]=[];for(let start=0;start<length;start+=8192)parts.push((await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:id,start,length:Math.min(8192,length-start)})).text);return parts.join('');};
  const outputs:Array<{ref:string;id:string;revision:number;title:string;sha256:string}>=[];
  let verifiedNativeBindings=0;
  const line=(from:string,to:string,loop=false)=>{const matches=native.connections.filter(edge=>edge.from.nodeId===from&&edge.to.nodeId===to&&Boolean(edge.control)===loop);assert.equal(matches.length,1,`Missing or duplicate native binding ${from} -> ${to}`);verifiedNativeBindings++;return matches[0]!;};
  for(const card of run.graph.cards){const ref=refOf(card),task=run.tasks[card.id]!,spec=fixture.specs.find(s=>s.ref===ref)!;assert.equal(task.status,'published',ref);assert(!task.stale,ref);assert.equal(task.outputs.length,4,ref);assert(!task.delivery,ref);
    for(const parent of card.upstreamIds)assert.equal(line(parent,card.id).from.kind,'assistant');
    for(const input of card.inputNodeIds)line(input,card.id);
    for(const group of card.objectBindings?.inputGroupIds??[])line(group,card.id);
    if(card.objectBindings?.outputGroupId)line(card.id,card.objectBindings.outputGroupId);
    const grouped=groups.find(g=>g.id===card.objectBindings?.outputGroupId)?.memberIds??[];
    const automaticGroup=run.automation?.outputGroups[card.id];
    if(automaticGroup){
      const resultGroup=groups.find(g=>g.id===automaticGroup);assert(resultGroup,`${ref}: missing result group`);line(card.id,automaticGroup);
      for(const source of task.outputs){assert(resultGroup.memberIds.includes(source.id),`${ref}: output missing from its group`);assert(!native.connections.some(edge=>edge.from.nodeId===card.id&&edge.to.nodeId===source.id),`${ref}: redundant result-node connection`);}
    }else for(const source of task.outputs)if(!grouped.includes(source.id))line(card.id,source.id);
    if(card.loop)assert.equal(line(card.id,card.loop.entryId,true).control!.maxRounds,card.loop.maxRounds);
    for(const [i,source]of task.outputs.entries()){const text=await read(source.id,source.length),body=parseBody(text);assert(body,`${ref}: output not generated by fixture`);assert.equal(body.title,spec.outputTitles[i]);assert.equal(hash(text),oracle.latest.get(ref)!.get(body.title),`${ref}: final output is not latest`);assert.equal(summaries.find(n=>n.id===source.id)!.revision,source.revision);outputs.push({ref,id:source.id,revision:source.revision,title:source.title,sha256:hash(text)});}
    if(card.sequence)assert.equal(task.sequence?.completed.length,4,`${ref}: sequential receipts`);
    if(card.loop){const loop=run.loops![card.id]!;assert.equal(loop.status,'passed');assert.equal(loop.round,2);assert.equal(loop.history.length,2);assert(loop.history[1]!.verdict.passed);if(spec.review!=='outer')assert.equal(loop.previousCycles?.length,1);}
    const totalCalls=oracle.calls.filter(c=>c.ref===ref&&!c.injected).length;
    const expected=spec.lane!==undefined?(spec.slot===9?4:[1,2,3,4,5].includes(spec.slot!)?4:2):spec.sequence?4:1;
    assert.equal(totalCalls,expected,`${ref}: duplicate, omitted, or incorrectly repeated invocation`);
    if(card.objectBindings?.outputGroupId)assert.deepEqual(task.outputs.map(o=>o.id),groups.find(g=>g.id===card.objectBindings!.outputGroupId)!.memberIds);
  }
  for(const [id,expected]of Object.entries(fixture.background)){const node=summaries.find(n=>n.id===id)!;assert(node,`Background node lost: ${id}`);assert.equal(hash(await read(id,node.length)),expected,`Unrelated text overwritten: ${id}`);}
  assert.equal(new Set(outputs.map(o=>o.id)).size,outputs.length,'Duplicate output targets');assert.equal(groups.length,fixture.groups+new Set(Object.values(run.automation?.outputGroups??{})).size);
  assert(oracle.maxActive<=8,'Exceeded global concurrency');assert(oracle.maxActive>=2,'Workflow never exercised parallel generation');
  assert.deepEqual(await kernel.capabilities.requestAll('connections.projection@1'),[],'Unexpected second AI graph');
  const policy=await kernel.router.ask<CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test');
  const project=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'),receipts=Object.entries(project.document.namespaces.aiCollaboration??{}).filter(([key,value])=>key.startsWith('request:')&&(value as {runId?:string})?.runId===run.id).map(([,value])=>value as import('../../src/protocols/ai-collaboration-execution.ts').CollaborationRequestReceipt);
  // The fixture reports 200 tokens for every physical response. Explicit zero settlements
  // are host-proven unsent admissions; these still count against the admission budget.
  const unsentAdmissions=receipts.filter(receipt=>receipt.status==='completed'&&receipt.tokens===0&&receipt.estimated===false).length;
  assert.equal(receipts.length,policy.ledger!.requests);assert.equal(policy.ledger!.requests,oracle.calls.length+unsentAdmissions);assert.equal(policy.ledger!.reservedTokens,0);assert.equal(policy.ledger!.pending.length,0);
  return {cards:run.graph.cards.length,outputs:outputs.length,nodes:summaries.length,groups:groups.length,connections:native.connections.length,verifiedNativeBindings,loopControllers:Object.keys(run.loops??{}).length,sequenceCards:run.graph.cards.filter(c=>c.sequence).length,calls:oracle.calls.length,unsentAdmissions,maxConcurrentCalls:oracle.maxActive,backgroundVerified:Object.keys(fixture.background).length,ledger:policy.ledger,outputManifest:outputs};
}

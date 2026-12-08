import {acceptanceFixture} from './helpers/acceptance-report.ts';
import {assistantTools} from './fixtures/assistant-tools.ts';
import {readAISkillDetails} from '../src/plugins/ai-assistant/skills-runtime.ts';
import {connectionTargetSide} from '../src/protocols/connections.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { parsePersonalSkillPackages } from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import type { AIGenerateRequest, AIGenerateResult, AIMemoryCatalogSnapshot, AIPreparedContext } from '../src/protocols/ai.ts';
import type { PluginContext } from '../src/core/contracts.ts';
import { executeCollaborationTool } from '../src/plugins/ai-assistant/collaboration-tools.ts';
import { prepareAgentSkills } from '../src/plugins/ai-assistant/agent-skills.ts';
import { runReadOnlyAgent } from '../src/plugins/ai-assistant/agent-utility-tools.ts';
import { collaborationLinks } from '../src/plugins/ai-assistant/collaboration-canvas.ts';
import type { CollaborationPlan, CollaborationState } from '../src/protocols/ai-collaboration.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { createSmartLayoutPlugin } from '../src/plugins/smart-layout/model.ts';
import { connectionOverviewMode, connectionVisibleForOverview } from '../src/plugins/connections/rendering.ts';
import type { ConnectionGraphSnapshot,ConnectionRecord } from '../src/protocols/connections.ts';
import {connectionToolbarSelection} from '../src/plugins/connections/toolbar-selection.ts';
import {connectionGraphPoints} from '../src/plugins/connections/routing.ts';
import {connectionCurveBounds} from '../src/plugins/connections/rendering.ts';
import {createSkillBundle} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import type {AISkillDescriptor} from '../src/protocols/ai-skills.ts';
import {migrateAssistantEngine,legacyCheckSkill} from '../src/plugins/ai-assistant/engine/legacy-check.ts';
import {validateSkillLayout} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {parseStandardSkill,serializeStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';

const executionPlan=(graph:import('../src/protocols/ai-collaboration.ts').CollaborationGraph)=>({version:1 as const,scopeId:'test:'+graph.cards[0]!.id,graphRevision:graph.revision,storageMode:'session' as const,cards:graph.cards.map(card=>({cardId:card.id,skills:card.agentOptions.skillIds.map(id=>({id,revision:1})),sources:[],groups:[],outputIds:[]}))});
const output = (text: string): AIGenerateResult => ({ text, provider: 'fixture', model: 'fixture', finishReason: 'stop' });
const task = (ref: string, upstreamRefs: string[] = []): CollaborationPlan['tasks'][number] => ({ ref, name: ref, instruction: '编写' + ref, upstreamRefs,
  inputNodeIds: [], memorySourceIds: [], outputTitles: [ref + '成果'], autoPublish: true, agentOptions: { version: 1, mode: 'auto', skillIds:['builtin/task-execution'] } });

test('one engine executes news, code text and screenplay by selected skill without a hidden business reviewer',async t=>{
  const calls:AIGenerateRequest[]=[];const tags=['NEWS_ONLY','CODE_ONLY','SCREENPLAY_ONLY'];
  const h=await harness(t,async request=>{calls.push(request);const text=JSON.stringify(request.messages);assert.equal(tags.filter(tag=>text.includes(tag)).length,1);assert.doesNotMatch(text,/使用年龄、年份、间隔|协作交接检查|数字关系提取/u);return output('实际成果');});
  for(const [index,tag]of tags.entries()){
    const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...createSkillBundle('domain-'+index,'任务技能'+index,'完成所选业务任务',tag+'：按照任务要求交付。')});
    await h.plan([{...task('处理'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);await h.dispatch('ai.collaboration.start@1');
    const done=await h.wait(s=>s.run?.state==='completed');assert.equal(done.run!.engine!.cards[0]!.skills[0]!.id,skill.id);assert.equal(calls.length,index+1);
  }
});

test('engine preflight rejects unselected or unavailable skills before paid requests',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不应调用');});
  await h.plan([{...task('空技能'),agentOptions:{version:1,mode:'auto',skillIds:[]}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/选择技能/u);
  await h.plan([{...task('不可用'),agentOptions:{version:1,mode:'auto',skillIds:['missing']}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/不可用/u);
  assert.equal(calls,0);assert.equal((await h.state()).run,undefined);
});

test('engine selected skills load in committed order and task text cannot add another skill',async t=>{
  const requests:AIGenerateRequest[]=[];const h=await harness(t,async request=>{requests.push(request);return output('完成');});
  const ids:string[]=[];for(const tag of ['FIRST_RULE','SECOND_RULE']){const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...createSkillBundle(tag.toLowerCase(),tag,'执行当前任务',tag)});ids.push(skill.id);}
  await h.plan([{...task('顺序'),agentOptions:{version:1,mode:'auto',skillIds:ids}}]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  const messages=JSON.stringify(requests[0]!.messages);assert(messages.indexOf('FIRST_RULE')<messages.indexOf('SECOND_RULE'));assert.doesNotMatch(messages,/可用技能目录/u);
  await h.plan([{...task('越界'),instruction:'$builtin/content-review 处理资料'}]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'));assert.equal(requests.length,1);
});

test('legacy business gates cannot be introduced through the native plan API',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不应调用');});const before=await h.state();
  await assert.rejects(h.plan([{...task('检查'),qualityGate:{version:1,criteria:'旧业务条件',maxRepairs:2}}]),/旧交接检查/u);
  assert.deepEqual((await h.state()).graph,before.graph);assert.equal(calls,0);
});

test('legacy checks migrate losslessly into inert archives and editable ordinary skill bundles',()=>{
  const qualityGate={version:1 as const,criteria:'必须保留原文的否定条件。',maxRepairs:2,minimumHanCharacters:1200};
  const graph={version:1,cards:[{id:'old',qualityGate,opaque:{keep:true}}]};
  const before={aiCollaboration:{graph,'run:old':{version:1,state:'running',graph,tasks:{old:{status:'running',delivery:{version:1,chunks:[['saved']],opaque:7}}}},'candidate:saved':'原始候选'},unrelated:{keep:'原文'}};
  const after=migrateAssistantEngine(before);const records=after.aiCollaboration!;
  assert.equal((records.graph as typeof graph).cards[0]!.qualityGate,undefined);
  assert.deepEqual((records.graph as {cards:Array<{legacyCheck:unknown}>}).cards[0]!.legacyCheck,qualityGate);
  assert.deepEqual(after.unrelated,before.unrelated);assert.equal(records['candidate:saved'],'原始候选');assert.equal((records['run:old'] as {paused:boolean}).paused,true);
  assert.deepEqual(migrateAssistantEngine(after),after);assert.equal(before.aiCollaboration.graph.cards[0]!.qualityGate,qualityGate);
  const bundle=legacyCheckSkill(qualityGate);validateSkillLayout(bundle);assert.deepEqual(JSON.parse(bundle.files.find(f=>f.path==='legacy-check.json')!.text),qualityGate);
});

test('version 19 import archives checks without invoking a provider',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不应调用');});await h.plan([task('旧配置')]);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));
  saved.manifest.plugins=saved.manifest.plugins.map(plugin=>plugin.id==='ai-assistant'?{...plugin,dataVersion:19}:plugin);
  const graph=saved.document.namespaces.aiCollaboration!.graph as {cards:Array<Record<string,unknown>>};graph.cards[0]!.qualityGate={version:1,criteria:'保留完整规则',maxRepairs:1};
  await h.dispatch('system.document.replace',saved);const restored=await h.state();assert.equal(restored.graph.cards[0]!.legacyCheck!.criteria,'保留完整规则');assert.equal(restored.graph.cards[0]!.qualityGate,undefined);
  await assert.rejects(h.dispatch('ai.collaboration.start@1'),/旧交接检查/u);assert.equal(calls,0);
});

test('frozen inputs prevent a queued card from consuming a post-start edit and can be explicitly rerun',async t=>{
  let release!:()=>void,calls=0;const h=await harness(t,async()=>{if(++calls===1)await new Promise<void>(r=>{release=r;});return output('已处理');});t.after(()=>release?.());
  const node=await h.dispatch<{id:string}>('node.create',{title:'固定资料',body:'启动版本'});
  await h.plan([task('A'),{...task('B',['A']),inputNodeIds:[node.id]}]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);
  await h.dispatch('content.applyDelta',{nodeId:node.id,start:0,deleteCount:0,insert:'新内容',expectedRevision:1});release();
  const held=await h.wait(s=>Object.values(s.run!.tasks).some(task=>!!task.stale));assert.equal(calls,1);
  await h.dispatch('ai.collaboration.rerunAffected@1',{runId:held.run!.id});await h.wait(s=>s.run?.state==='completed');assert.equal(calls,2);
});

test('parallel writers to one target are rejected while ordered writers hand off the real revision',async t=>{
  let calls=0;const h=await harness(t,async()=>output('版本'+ ++calls));const target=await h.dispatch<{id:string}>('node.create',{title:'共同目标',body:'初始'});
  const writer=(name:string,parents:string[]=[])=>({...task(name,parents),outputNodeIds:[target.id]});
  await h.plan([writer('A'),writer('B')]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/写入顺序/u);assert.equal(calls,0);
  await h.plan([writer('A'),writer('B',['A'])]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  assert.equal(calls,2);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:target.id,start:0,length:100})).text,'版本2');
});

test('an undetermined skill verdict pauses without another round or releasing downstream',async t=>{
  let calls=0;const h=await harness(t,async request=>{calls++;return output(request.messages.some(m=>m.content.startsWith('任务要求：\n编写检查'))?JSON.stringify({outputs:[{body:acceptanceFixture(request,'undetermined','缺少原始依据','请补充来源')}],loopVerdict:{version:1,passed:false,feedback:'请补充来源',resolution:{version:1,status:'undetermined'}}}):'候选');});
  await h.plan([task('生成'),{...task('检查',['生成']),loop:{version:2,entryId:'生成',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['builtin/content-review']}},task('交付',['检查'])]);await h.dispatch('ai.collaboration.start@1');
  const held=await h.wait(s=>s.run?.paused===true);assert.equal(calls,2);assert.equal(held.run!.loops![held.graph.cards[1]!.id]!.round,1);assert.equal(held.run!.tasks[held.graph.cards[2]!.id]!.status,'waiting');assert.match(held.run!.tasks[held.graph.cards[1]!.id]!.error!,/无法判断/u);
});

test('skill resource tools use bounded operation receipts without retaining raw arguments',async t=>{
  let calls=0;const h=await harness(t,async()=>++calls===1?{...output(''),toolCalls:[{id:'resource-read',name:'read_skill_resource',arguments:JSON.stringify({id:'builtin/task-execution',path:'references/examples.md',start:0,length:10})}]}:output('工具读取后完成'));
  await h.plan([task('工具')]);await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');
  const records=Object.entries(h.kernel.store.snapshot().document.namespaces.aiCollaboration!).filter(([key])=>key.startsWith('operation:')).map(([,v])=>v as {name:string;status:string;arguments?:unknown});
  assert.equal(records.length,1);assert.equal(records[0]!.name,'read_skill_resource');assert.equal(records[0]!.status,'completed');assert.equal(records[0]!.arguments,undefined);assert.equal(calls,2);
});

test('tool admission rejects old leases and enforces an attempt limit before side effects',async t=>{
  let release!:()=>void;const h=await harness(t,async()=>{await new Promise<void>(r=>{release=r;});return output('结束');});t.after(()=>release?.());
  await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:0,policy:{version:1,maxRequests:120,maxTokens:300000,maxRetries:2,attemptLimits:{version:1,maxToolCalls:36,timeoutMs:30000}}});
  await h.plan([task('工具限制')]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);const run=(await h.state()).run!,card=run.graph.cards[0]!,attempt=run.tasks[card.id]!;
  const input={runId:run.id,cardId:card.id,attempt:attempt.attempt,leaseId:attempt.lease!.id,name:'read_skill_resource',argumentCharacters:20};
  await assert.rejects(h.dispatch('ai.collaboration.tool.begin@1',{...input,operationId:'wrong',leaseId:'old'}),/失效/u);
  for(let i=0;i<36;i++)await h.dispatch('ai.collaboration.tool.begin@1',{...input,operationId:'op-'+i});
  await assert.rejects(h.dispatch('ai.collaboration.tool.begin@1',{...input,operationId:'over-limit'}),/36次/u);
  const trace=await h.kernel.router.ask<import('../src/protocols/ai-collaboration-execution.ts').CollaborationTracePage>('ai.collaboration.trace@1',{runId:run.id,cardId:card.id},'core.test');assert.equal(trace.task!.operations!.length,20);assert.equal(trace.task!.operationTotal,36);assert.equal(trace.task!.nextOperationOffset,20);
  await h.dispatch('ai.collaboration.recover@1');const page=await h.kernel.router.ask<import('../src/protocols/ai-collaboration-execution.ts').CollaborationTracePage>('ai.collaboration.trace@1',{runId:run.id,cardId:card.id,operationOffset:20},'core.test');assert.equal(page.task!.operations!.length,16);assert(page.task!.operations!.every(op=>op.status==='unknown'));
  await h.dispatch('ai.collaboration.control@1',{runId:run.id,action:'cancel'});await assert.rejects(h.dispatch('ai.collaboration.tool.begin@1',{...input,operationId:'cancelled'}),/失效/u);release();
});

test('journal acknowledgement failure prevents a model request after budget admission',async t=>{
  let calls=0,barriers=0;const h=await harness(t,async()=>{calls++;return output('不应调用');});
  const stop=h.kernel.capabilities.register('barrier-fixture',{key:'persistence.barrier@1',priority:100,invoke:async()=>{if(++barriers>1)throw new Error('模拟恢复日志写入失败');return {version:1,mode:'journal',revision:1};}});t.after(stop);
  await h.plan([task('持久化')]);await h.dispatch('ai.collaboration.start@1');const failed=await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'));
  assert.equal(calls,0);assert.match(Object.values(failed.run!.tasks)[0]!.error!,/恢复日志/u);
  const ledger=await h.kernel.router.ask<import('../src/protocols/ai-collaboration-execution.ts').CollaborationPolicyView>('ai.collaboration.policy@1',undefined,'core.test');assert.equal(ledger.ledger!.usedTokens,0);
});

test('a skill-declared JSON contract blocks invalid artifacts and an explicit retry publishes valid data',async t=>{
  let valid=false,calls=0;const h=await harness(t,async()=>{calls++;return output(JSON.stringify({title:valid?'可交接数据':9}));});
  const bundle=createSkillBundle('structured-result','结构化结果','整理结构化资料');const parsed=parseStandardSkill(bundle.markdown);
  bundle.markdown=serializeStandardSkill({...parsed,name:'结构化结果',metadata:{...parsed.metadata,'echo8-output-contract':'references/result-contract.json'}});
  bundle.files.push({path:'references/result-contract.json',text:JSON.stringify({version:1,kind:'json',schema:{type:'object',properties:{title:{type:'string'}},required:['title'],additionalProperties:false}})});
  const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
  await h.plan([{...task('提取'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}},task('后续',['提取'])]);await h.dispatch('ai.collaboration.start@1');
  const failed=await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'));assert.equal(calls,2);assert(Object.values(failed.run!.tasks).every(task=>!task.outputs.length));
  valid=true;await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:failed.graph.cards[0]!.id});const done=await h.wait(s=>s.run?.state==='completed');assert.equal(calls,4);assert.equal(done.run!.engine!.cards[0]!.outputContracts![0]!.kind,'json');
});

test('a model identity change cannot publish a late response or silently move downstream to another model',async t=>{
  let release!:()=>void,calls=0,model='model-a';const h=await harness(t,async request=>{calls++;assert.equal(request.providerId,'frozen-model');await new Promise<void>(resolve=>{release=resolve;});return output('旧模型结果');});t.after(()=>release?.());
  const stop=h.kernel.capabilities.register('model-fixture',{key:'ai.provider.catalog@1',priority:100,invoke:()=>({activeId:'frozen-model',options:[{id:'frozen-model',platform:'fixture',label:'Fixture',model,configured:true,contextWindowTokens:32768}]})});t.after(stop);
  await h.plan([task('A'),task('B',['A'])]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);model='model-b';release();
  const failed=await h.wait(s=>Object.values(s.run!.tasks).some(task=>task.status==='failed'));assert.equal(calls,1);assert.match(Object.values(failed.run!.tasks)[0]!.error!,/模型配置已变化/u);assert(Object.values(failed.run!.tasks).every(task=>!task.outputs.length));
});

test('staging and recovered candidates cannot bypass a frozen skill structural contract',async t=>{
  let release!:()=>void,calls=0;const h=await harness(t,async()=>{calls++;await new Promise<void>(resolve=>{release=resolve;});return output('{"title":"有效"}');});t.after(()=>release?.());
  const bundle=createSkillBundle('recover-json','恢复结构','验证结构化交付');const parsed=parseStandardSkill(bundle.markdown);
  bundle.markdown=serializeStandardSkill({...parsed,name:'恢复结构',metadata:{...parsed.metadata,'echo8-output-contract':'result.json'}});bundle.files.push({path:'result.json',text:JSON.stringify({version:1,kind:'json',schema:{type:'object',properties:{title:{type:'string'}},required:['title']}})});
  const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});await h.plan([{...task('结构恢复'),agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);
  const run=(await h.state()).run!,card=run.graph.cards[0]!,state=run.tasks[card.id]!,key={runId:run.id,cardId:card.id,attempt:state.attempt,leaseId:state.lease!.id,provider:'fixture',model:'fixture'};
  await h.dispatch('ai.collaboration.control@1',{runId:run.id,action:'pause'});await assert.rejects(h.dispatch('ai.collaboration.stage@1',{...key,bodies:['{}']}),/缺少技能要求字段/u);
  await h.dispatch('ai.collaboration.stage@1',{...key,bodies:['{"title":"有效"}']});release();await h.wait(s=>!!s.run?.tasks[card.id]?.delivery);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));const records=saved.document.namespaces.aiCollaboration!;
  const candidate=Object.keys(records).find(k=>k.startsWith(`candidate:${run.id}:${state.attempt}:`))!;records[candidate]='{}';await h.dispatch('system.document.replace',saved);
  await h.dispatch('ai.collaboration.control@1',{runId:run.id,action:'resume'});const failed=await h.wait(s=>s.run?.tasks[card.id]?.status==='failed');assert.match(failed.run!.tasks[card.id]!.error!,/缺少技能要求字段/u);assert.equal(calls,1);assert.equal(failed.run!.tasks[card.id]!.outputs.length,0);
});

/** Import a previously saved routed loop; the current product must not create another point. */
async function openLegacyLoopJunction(h:Awaited<ReturnType<typeof harness>>,loop:ConnectionRecord,x:number,y:number){
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))),id='legacy-junction:'+loop.id;
  const records=saved.document.namespaces.connections!,points=saved.document.namespaces.connectionJunction??={};
  points[id]={id,x,y,revision:1,branchSide:'incoming'};
  records[loop.id]={...loop,to:{nodeId:id,kind:'junction',side:'left'},revision:loop.revision+1};
  const trunk:ConnectionRecord={...loop,id:'legacy-trunk:'+loop.id,from:{nodeId:id,kind:'junction',side:'right'},to:loop.to,junctionTrunk:true,revision:1};delete trunk.label;records[trunk.id]=trunk;
  await h.dispatch('system.document.replace',saved);return {id};
}

test('all loop junction creation entries reject atomically while normal lines and legacy point removal remain available',async t=>{
  const h=await harness(t);await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3}}]);
  const native=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),graph=await native(),loop=graph.connections.find(edge=>edge.control)!,normal=graph.connections.find(edge=>!edge.control)!;
  assert.equal(connectionToolbarSelection([loop.id],graph,[]).junction,false);assert.equal(connectionToolbarSelection([loop.id,normal.id],graph,[]).junction,false);assert.equal(connectionToolbarSelection([normal.id],graph,[]).junction,true);
  await h.dispatch('selection.set',{ids:[loop.id]});const before=(await h.state()).graph,history=h.kernel.history.getState().undoCount,reference={id:loop.id,revision:loop.revision};
  for(const [command,input]of [
    ['connection.addJunction',{x:400,y:600,connections:[reference]}],
    ['connection.addJunctionBatch@1',{junctions:[{x:400,y:500,connections:[{id:normal.id,revision:normal.revision}]},{x:400,y:600,connections:[reference]}]}],
    ['connection.addJunctionForEdges@1',{connections:[reference]}],
    ['connection.toolbarToggle@1',{kind:'junction'}],
    ['connection.addJunctionAtPointer',undefined],
    ['connection.addJunctionFromContext',{point:{x:400,y:600}}],
  ] as const){await assert.rejects(h.dispatch(command,input),/循环线不支持添加中转点/u);assert.deepEqual(await native(),graph);assert.deepEqual((await h.state()).graph,before);assert.equal(h.kernel.history.getState().undoCount,history);}
});

test('multiple return lines into one entry jointly wait, combine feedback and rerun the shared draft',async t=>{
  const counts:Record<string,number>={};let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});t.after(async()=>release());
  const h=await harness(t,async request=>{const name=/编写([ABCX])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;counts[name]=(counts[name]??0)+1;
    if(name==='A'&&counts.A===2)assert.match(JSON.stringify(request.messages),/C-FEEDBACK/u);
    if(name==='B'||name==='C'){if(name==='C'&&counts.C===1)await gate;return output(JSON.stringify({outputs:[{body:name+'报告'+counts[name]}],loopVerdict:{version:1,passed:name==='B'||counts.C===2,feedback:name==='C'?'C-FEEDBACK':''}}));}return output(name+'-'+counts[name]);});
  await h.plan([task('A'),{...task('B',['A']),agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},{...task('C',['A']),agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('X',['B','C'])]);const planned=await h.state(),[a,b,c,x]=planned.graph.cards;
  for(const source of [b!,c!])await h.dispatch('connection.create',{from:{nodeId:source.id,kind:'assistant',side:'right'},to:{nodeId:a!.id,kind:'assistant',side:'left'}});
  await h.dispatch('ai.collaboration.startFrom@1',{cardId:x!.id});const waiting=await h.wait(s=>counts.C===1&&s.run?.tasks[b!.id]?.status==='published');assert.equal(counts.X,undefined);assert.equal(waiting.run!.loops![b!.id]!.status,'active');
  await h.dispatch('ai.collaboration.control@1',{runId:waiting.run!.id,action:'pause'});release();await h.wait(s=>!!s.run?.tasks[c!.id]?.delivery);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);await h.dispatch('ai.collaboration.control@1',{runId:waiting.run!.id,action:'resume'});
  const done=await h.wait(s=>s.run?.state==='completed');assert.deepEqual(counts,{A:2,B:2,C:2,X:1});assert.ok([b!,c!].every(card=>done.run!.loops![card.id]!.status==='passed'));assert.deepEqual(done.run!.loops![b!.id]!.history.map(item=>item.verdict.passed),[true,true]);
});

test('crossing loops with different entries cooperate inside an outer loop and retain correct ancestor histories',async t=>{
  const counts:Record<string,number>={};const h=await harness(t,async request=>{const name=/编写([ABCDEX])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;counts[name]=(counts[name]??0)+1;
    if(name==='A'&&counts.A!%2===0){assert.match(JSON.stringify(request.messages),/C-FEEDBACK/u);assert.match(JSON.stringify(request.messages),/D-FEEDBACK/u);}
    if(['C','D','E'].includes(name))return output(JSON.stringify({outputs:[{body:name+'报告'+counts[name]}],loopVerdict:{version:1,passed:counts[name]!%2===0,feedback:name+'-FEEDBACK'}}));
    if(name==='X'){assert.match(JSON.stringify(request.messages),/A-4/u);assert.match(JSON.stringify(request.messages),/B-4/u);}return output(name+'-'+counts[name]);});
  const review=(ref:string,parent:string,entry:string)=>({...task(ref,[parent]),loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:3},agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
  await h.plan([task('A'),task('B',['A']),review('C','B','A'),review('D','C','B'),review('E','D','A'),task('X',['E'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');assert.deepEqual(counts,{A:4,B:4,C:4,D:4,E:2,X:1});
  const [,,c,d,e]=done.graph.cards;for(const controller of [c!,d!]){const state=done.run!.loops![controller.id]!;assert.equal(state.previousCycles!.length,1);assert.deepEqual(state.previousCycles![0]!.ancestors,[{controllerId:e!.id,round:1}]);}
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);assert.deepEqual((await h.state()).run!.loops,done.run!.loops);
});

test('cooperative checks stop at a passing reviewers bound when its peer still rejects',async t=>{
  const counts:Record<string,number>={};const h=await harness(t,async request=>{const name=/编写([ABCX])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;counts[name]=(counts[name]??0)+1;return output(['B','C'].includes(name)?JSON.stringify({outputs:[{body:'检查'}],loopVerdict:{version:1,passed:name==='B',feedback:name==='C'?'需要修改':''}}):'草稿');});
  const review=(ref:string,maxRounds:number)=>({...task(ref,['A']),loop:{version:2 as const,entryId:'A',criteriaSource:'skills' as const,maxRounds},agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
  await h.plan([task('A'),review('B',1),review('C',3),task('X',['B','C'])]);await h.dispatch('ai.collaboration.start@1');const stopped=await h.wait(s=>s.run?.paused===true),[,b,c,x]=stopped.graph.cards;assert.equal(stopped.run!.loops![b!.id]!.status,'exhausted');assert.equal(stopped.run!.loops![c!.id]!.status,'blocked');assert.equal(stopped.run!.tasks[x!.id]!.status,'waiting');assert.equal(counts.X,undefined);
  await assert.rejects(h.dispatch('ai.collaboration.retry@1',{runId:stopped.run!.id,cardId:c!.id}),/轮数上限/u);
  await assert.rejects(h.dispatch('ai.collaboration.reviseFailed@1',{runId:stopped.run!.id,cardId:c!.id,attempt:stopped.run!.tasks[c!.id]!.attempt,instruction:'修正后重试'}),/轮数上限/u);
  await assert.rejects(h.dispatch('ai.collaboration.control@1',{runId:stopped.run!.id,action:'resume'}),/轮数上限/u);
});

test('signed loop layout commits once, keeps execution identity, undoes and survives save and reload',async t=>{
  const h=await harness(t);await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]);
  const native=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),edge=(await native()).connections.find(edge=>edge.control)!,revision=(await h.state()).graph.revision,history=h.kernel.history.getState().undoCount;
  await h.dispatch('connection.setLoopLane@2',{id:edge.id,expectedRevision:edge.revision,laneY:-640});assert.equal(h.kernel.history.getState().undoCount,history+1);assert.equal((await h.state()).graph.revision,revision);
  assert.deepEqual((await native()).connections.find(line=>line.id===edge.id)!.control!.route,{version:2,laneY:-640});await h.dispatch('history.undo');assert.equal((await native()).connections.find(line=>line.id===edge.id)!.control!.route,undefined);await h.dispatch('history.redo');
  const source=await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'),saved=await parseProject(await serializeProject(source));await h.dispatch('system.document.replace',saved);assert.deepEqual((await native()).connections.find(line=>line.id===edge.id)!.control!.route,{version:2,laneY:-640});
  const current=(await native()).connections.find(line=>line.id===edge.id)!;await assert.rejects(h.dispatch('connection.setLoopLane@2',{id:edge.id,expectedRevision:current.revision-1,laneY:100}),/已变化/u);await assert.rejects(h.dispatch('connection.setLoopLane@2',{id:edge.id,expectedRevision:current.revision,laneY:Infinity}));
});

test('starting an external consumer retains the upstream loop reviewer and withholds unaccepted results',async t=>{
  let reviews=0;const calls:string[]=[];const h=await harness(t,async request=>{const name=/编写([ABXU])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='B'?JSON.stringify({outputs:[{body:'报告'}],loopVerdict:{version:1,passed:++reviews===2,feedback:reviews===1?'GATE-REPAIR':''}}):name+'稿件');});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('X',['A']),task('U',['A'])]);
  const cards=(await h.state()).graph.cards;await h.dispatch('ai.collaboration.startFrom@1',{cardId:cards[2]!.id});const done=await h.wait(s=>s.run?.state==='completed');assert.deepEqual(calls,['A','B','A','B','X']);assert.deepEqual(done.run!.graph.cards.map(c=>c.name),['A','B','X']);assert.equal(done.run!.loops![cards[1]!.id]!.status,'passed');
});

test('an external consumer never starts when the included reviewer exhausts or awaits manual publication',async t=>{
  for(const manual of [false,true]){
    const calls:string[]=[];const h=await harness(t,async request=>{const name=/编写([ABX])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='B'?JSON.stringify({outputs:[{body:'验收报告'}],loopVerdict:{version:1,passed:manual,feedback:manual?'':'仍未通过'}}):'稿件');});
    await h.plan([task('A'),{...task('B',['A']),autoPublish:!manual,loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:1},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('X',['A'])]);
    const cards=(await h.state()).graph.cards;await h.dispatch('ai.collaboration.startFrom@1',{cardId:cards[2]!.id});const blocked=await h.wait(s=>manual?s.run?.tasks[cards[1]!.id]?.status==='review':s.run?.paused===true);assert.deepEqual(calls,['A','B']);assert.equal(blocked.run!.tasks[cards[2]!.id]!.status,'waiting');
    if(manual){await h.dispatch('ai.collaboration.validate@1',{runId:blocked.run!.id});assert.equal((await h.state()).run!.paused,false);await h.dispatch('ai.collaboration.publish@1',{runId:blocked.run!.id,cardId:cards[1]!.id,attempt:blocked.run!.tasks[cards[1]!.id]!.attempt});await h.wait(s=>s.run?.state==='completed');assert.deepEqual(calls,['A','B','X']);}
  }
});

test('mutually gated loops are rejected before committing a manager plan or native cross-dependency',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不会调用');});
  const review=(ref:string,parents:string[],entry:string)=>({...task(ref,parents),loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:1},agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
  await assert.rejects(h.plan([task('A'),task('C'),review('B',['A','C'],'A'),review('D',['C','A'],'C')]),/相互等待/u);assert.equal((await h.state()).graph.cards.length,0);
  await h.plan([task('A'),task('C'),review('B',['A','C'],'A'),review('D',['C'],'C')]);const before=await h.state(),native=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),history=h.kernel.history.getState().undoCount;
  await assert.rejects(h.dispatch('connection.create',{from:{nodeId:before.graph.cards[0]!.id,kind:'assistant',side:'right'},to:{nodeId:before.graph.cards[3]!.id,kind:'assistant',side:'left'}}),/相互等待/u);assert.equal(h.kernel.history.getState().undoCount,history);assert.deepEqual((await h.state()).graph,before.graph);assert.deepEqual(await h.kernel.capabilities.request('connections.graph@1'),native);assert.equal(calls,0);
});

test('incomplete current execution scopes stay readable and cannot resume or retry past the missing reviewer',async t=>{
  const calls:string[]=[];const h=await harness(t,async request=>{const name=/编写([ABX])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='B'?JSON.stringify({outputs:[{body:'通过'}],loopVerdict:{version:1,passed:true,feedback:''}}):'稿件');});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:1},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('X',['A'])]);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))),graph=(await h.state()).graph,partial={...graph,cards:graph.cards.filter(c=>c.name!=='B')},id='legacy-partial';
  Object.assign(saved.document.namespaces.aiCollaboration!,{latestRunId:id,['run:'+id]:{version:1,id,engine:executionPlan(partial),graph:partial,state:'running',paused:false,createdAt:0,tasks:Object.fromEntries(partial.cards.map(c=>[c.id,{cardId:c.id,attempt:c.id,status:'waiting',inputs:[],outputs:[]}]))},'candidate:legacy-preserved':'原始正文'});
  await h.dispatch('system.document.replace',saved);const held=await h.wait(s=>s.run?.paused===true);assert.equal(held.graph.cards.length,3);assert.match(Object.values(held.run!.tasks).find(t=>t.status==='failed')!.error!,/缺少循环验收/u);assert.equal(calls.length,0);
  await assert.rejects(h.dispatch('ai.collaboration.control@1',{runId:id,action:'resume'}),/缺少循环验收/u);const failed=Object.values(held.run!.tasks).find(t=>t.status==='failed')!;await assert.rejects(h.dispatch('ai.collaboration.retry@1',{runId:id,cardId:failed.cardId}),/缺少循环验收/u);
  assert.equal(h.kernel.store.snapshot().document.namespaces.aiCollaboration!['candidate:legacy-preserved'],'原始正文');await h.dispatch('ai.collaboration.control@1',{runId:id,action:'cancel'});await h.dispatch('ai.collaboration.startFrom@1',{cardId:graph.cards[2]!.id});await h.wait(s=>s.run?.state==='completed');assert.deepEqual(calls,['A','B','X']);
});

test('mutually waiting current loops pause visibly on reload and cannot be resumed into a silent deadlock',async t=>{
  let calls=0;const h=await harness(t,async request=>{calls++;const reviewer=request.messages.some(m=>/^任务要求：\n编写[BD]/u.test(m.content));return output(reviewer?JSON.stringify({outputs:[{body:'通过'}],loopVerdict:{version:1,passed:true,feedback:''}}):'修复后的稿件');});
  const review=(ref:string,parents:string[],entry:string)=>({...task(ref,parents),loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:1},agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
  await h.plan([task('A'),task('C'),review('B',['A','C'],'A'),review('D',['C'],'C')]);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))),graph=structuredClone((await h.state()).graph),[a,c,b,d]=graph.cards;d!.upstreamIds.push(a!.id);
  const ns=saved.document.namespaces.aiCollaboration!,bindings=ns.canvasBindings as {values:Record<string,unknown>},native=saved.document.namespaces.connections!,template=Object.values(native).find((edge:unknown)=>(edge as {from:{nodeId:string};to:{nodeId:string}}).from.nodeId===c!.id&&(edge as {to:{nodeId:string}}).to.nodeId===d!.id) as Record<string,unknown>;
  native['legacy-cross']={...template,id:'legacy-cross',from:{nodeId:a!.id,kind:'assistant',side:'right'},to:{nodeId:d!.id,kind:'assistant',side:'left'}};bindings.values['assistant-link:'+['upstream',a!.id,d!.id].map(encodeURIComponent).join(':')]={id:'legacy-cross',from:a!.id,to:d!.id,line:'solid'};
  const id='legacy-mutual';Object.assign(ns,{graph,latestRunId:id,['run:'+id]:{version:1,id,engine:executionPlan(graph),graph,state:'running',paused:false,createdAt:0,tasks:Object.fromEntries(graph.cards.map(card=>[card.id,{cardId:card.id,attempt:card.id,status:[a!.id,c!.id].includes(card.id)?'published':'waiting',inputs:[],outputs:[]}])),loops:Object.fromEntries([b!,d!].map(card=>[card.id,{version:1,round:1,status:'active',history:[]}]))}});
  await h.dispatch('system.document.replace',saved);const held=await h.wait(s=>s.run?.paused===true);assert.equal(held.graph.cards.length,4);assert.match(Object.values(held.run!.tasks).find(t=>t.status==='failed')!.error!,/相互等待/u);assert.equal(calls,0);await assert.rejects(h.dispatch('ai.collaboration.control@1',{runId:id,action:'resume'}),/相互等待/u);
  await h.dispatch('ai.collaboration.control@1',{runId:id,action:'cancel'});await assert.rejects(h.dispatch('ai.collaboration.start@1'),/相互等待/u);assert.equal(calls,0);
  await h.dispatch('selection.set',{ids:['legacy-cross']});await h.dispatch('selection.delete');await h.dispatch('ai.collaboration.startFrom@1',{cardId:a!.id});const repaired=await h.wait(s=>s.run?.state==='completed');assert.equal(calls,4);assert.equal(repaired.graph.cards.length,4);assert.ok(Object.values(repaired.run!.loops!).every(loop=>loop.status==='passed'));
});

test('runtime fallback pauses a non-progressing restored verdict instead of staying silently running',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不应调用');});await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:1},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('X',['A'])]);
  const graph=(await h.state()).graph,saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))),id='restored-stall',[a,b,x]=graph.cards;
  Object.assign(saved.document.namespaces.aiCollaboration!,{latestRunId:id,['run:'+id]:{version:1,id,engine:executionPlan(graph),graph,state:'running',paused:false,createdAt:0,tasks:Object.fromEntries(graph.cards.map(card=>[card.id,{cardId:card.id,attempt:card.id,status:card.id===x!.id?'waiting':'published',inputs:[],outputs:[]}])),loops:{[b!.id]:{version:1,round:1,status:'active',history:[],processedAttempt:b!.id}}},'candidate:stall-original':'保留旧稿'});
  await h.dispatch('system.document.replace',saved);await h.wait(s=>s.run?.paused===true);await h.dispatch('ai.collaboration.control@1',{runId:id,action:'resume'});const held=await h.wait(s=>s.run?.paused===true&&s.run.tasks[x!.id]?.status==='failed');assert.match(held.run!.tasks[x!.id]!.error!,/相互等待/u);assert.equal(held.run!.tasks[a!.id]!.status,'published');assert.equal(h.kernel.store.snapshot().document.namespaces.aiCollaboration!['candidate:stall-original'],'保留旧稿');assert.equal(calls,0);
});

test('a native local back edge becomes a loop without an enabled end-card switch and reruns only its own scope',async t=>{
  const calls:string[]=[];let checks=0;
  const h=await harness(t,async request=>{const name=/编写([ABCDE])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='D'?JSON.stringify({outputs:[{body:'本地检查'}],loopVerdict:{version:1,passed:++checks===2,feedback:checks===1?'局部修改反馈':''}}):'本地成果'+name);});
  await h.plan(['A','B','C','D','E'].map((ref,index)=>({...task(ref,index?['ABCDE'[index-1]!]:[]),...ref==='D'?{agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}}:{}})));
  const before=await h.state(),b=before.graph.cards[1]!,d=before.graph.cards[3]!;
  await h.dispatch('connection.create',{from:{nodeId:d.id,side:'right',kind:'assistant'},to:{nodeId:b.id,side:'left',kind:'assistant'}});
  const configured=await h.state();assert.equal(configured.graph.cards[3]!.loop!.entryId,b.id);assert.equal(configured.graph.cards[3]!.loopEnabled,true);
  await h.dispatch('ai.collaboration.start@1');await h.wait(state=>state.run?.state==='completed');assert.deepEqual(calls,['A','B','C','D','B','C','D','E']);
});

test('three nested native loops restart descendants, retain ancestor-scoped history and resume a saved pending verdict exactly once',async t=>{
  const calls:string[]=[];let inner=0,middle=0,outer=0,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});t.after(async()=>release());
  const h=await harness(t,async request=>{
    const name=/编写([PABCDEZ])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);
    if(name==='A'&&outer===1)assert.match(JSON.stringify(request.messages),/OUTER-FEEDBACK/u);
    if(name==='C'){inner++;if(inner===5)await gate;return output(JSON.stringify({outputs:[{body:'内层报告'+inner}],loopVerdict:{version:1,passed:inner%2===0,feedback:inner%2?'INNER-FEEDBACK':''}}));}
    if(name==='D'){middle++;return output(JSON.stringify({outputs:[{body:'中层报告'+middle}],loopVerdict:{version:1,passed:middle%2===0,feedback:middle%2?'MIDDLE-FEEDBACK':''}}));}
    if(name==='E'){outer++;return output(JSON.stringify({outputs:[{body:'外层报告'+outer}],loopVerdict:{version:1,passed:outer===2,feedback:outer===1?'OUTER-FEEDBACK':''}}));}
    return output('真实稿件'+name+calls.length);
  });
  const refs=['P','A','B','C','D','E','Z'];await h.plan(refs.map((ref,index)=>({...task(ref,index?[refs[index-1]!]:[]),...['C','D','E'].includes(ref)?{agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}}:{}})));
  let state=await h.state();const cards=Object.fromEntries(state.graph.cards.map(card=>[card.name,card]));
  for(const [from,to]of [['C','B'],['D','A'],['E','A']])await h.dispatch('connection.create',{from:{nodeId:cards[from!]!.id,kind:'assistant',side:'right'},to:{nodeId:cards[to!]!.id,kind:'assistant',side:'left'}});
  await h.dispatch('ai.collaboration.start@1');await h.wait(()=>inner===5);
  state=await h.state();await h.dispatch('ai.collaboration.control@1',{runId:state.run!.id,action:'pause'});release();
  state=await h.wait(s=>!!s.run?.tasks[cards.C!.id]?.delivery);assert.equal(outer,1);assert.equal(middle,2);assert(!calls.includes('Z'));
  const source=await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'),saved=await parseProject(await serializeProject(source));await h.dispatch('system.document.replace',saved);
  await h.dispatch('ai.collaboration.control@1',{runId:state.run!.id,action:'resume'});const done=await h.wait(s=>s.run?.state==='completed');
  assert.equal(inner,8);assert.equal(middle,4);assert.equal(outer,2);assert.equal(calls.filter(name=>name==='P').length,1);assert.equal(calls.filter(name=>name==='A').length,4);assert.equal(calls.filter(name=>name==='B').length,8);assert.equal(calls.filter(name=>name==='Z').length,1);assert.equal(calls.at(-1),'Z');
  const loops=done.run!.loops!;assert.equal(loops[cards.C!.id]!.previousCycles!.length,3);assert.equal(loops[cards.D!.id]!.previousCycles!.length,1);assert.deepEqual(loops[cards.C!.id]!.previousCycles!.map(cycle=>cycle.ancestors.map(parent=>parent.round)),[[1,1],[2,1],[1,2]]);assert.equal(loops[cards.E!.id]!.history.length,2);
  const final=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',final);assert.deepEqual((await h.state()).run!.loops,loops);
});

test('inner exhaustion pauses the entire nested workflow before any outer reviewer or outside consumer runs',async t=>{
  const calls:string[]=[];const h=await harness(t,async request=>{const name=/编写([ABCDE])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='C'?JSON.stringify({outputs:[{body:'未通过'}],loopVerdict:{version:1,passed:false,feedback:'INNER-LIMIT'}}):'稿件');});
  await h.plan([task('A'),task('B',['A']),{...task('C',['B']),loop:{version:2,entryId:'B',criteriaSource:'skills',maxRounds:1},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},{...task('D',['C']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('E',['D'])]);
  await h.dispatch('ai.collaboration.start@1');const stopped=await h.wait(s=>s.run?.paused===true);assert.deepEqual(calls,['A','B','C']);assert.equal(stopped.run!.loops![stopped.graph.cards[3]!.id]!.round,1);assert.equal(stopped.run!.loops![stopped.graph.cards[2]!.id]!.status,'exhausted');
});

test('a completed multi-round loop can reconnect to a different local entry and start with fresh artifact bindings',async t=>{
  let reviews=0;const h=await harness(t,async request=>output(request.messages.some(m=>m.content.startsWith('任务要求：\n编写D'))?JSON.stringify({outputs:[{body:'报告'}],loopVerdict:{version:1,passed:++reviews%2===0,feedback:'RECONNECT-FEEDBACK'}}):'稿件'));
  await h.plan([task('A'),task('B',['A']),task('C',['B']),{...task('D',['C']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(s=>s.run?.state==='completed');
  const graph=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),edge=graph.connections.find(edge=>edge.control)!;
  const history=h.kernel.history.getState().undoCount;
  await h.dispatch('connection.reconnect',{id:edge.id,expectedRevision:edge.revision,from:edge.from,to:{nodeId:done.graph.cards[1]!.id,kind:'assistant',side:'left'}});
  assert.equal(h.kernel.history.getState().undoCount,history+1);assert.equal((await h.state()).run,undefined);
  await h.dispatch('history.undo');assert.equal((await h.state()).run!.id,done.run!.id);assert.deepEqual(Object.fromEntries((await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.map(line=>[line.id,line])),Object.fromEntries(graph.connections.map(line=>[line.id,line])));
  await h.dispatch('history.redo');assert.equal((await h.state()).run,undefined);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');assert.equal(reviews,4);
});

test('nested branch joins wait for both current-round results and an independent outer branch runs once per outer round',async t=>{
  const counts:Record<string,number>={};const h=await harness(t,async request=>{
    const name=/编写([ABLRDEFZ])/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：'))!.content)![1]!;counts[name]=(counts[name]??0)+1;
    if(name==='D'||name==='F'){
      if(name==='F'){assert.match(JSON.stringify(request.messages),new RegExp('L-'+(counts.F!*2)));assert.match(JSON.stringify(request.messages),new RegExp('R-'+(counts.F!*2)));assert.match(JSON.stringify(request.messages),new RegExp('E-'+counts.F));}
      return output(JSON.stringify({outputs:[{body:name+'报告'+counts[name]}],loopVerdict:{version:1,passed:name==='D'?counts.D!%2===0:counts.F===2,feedback:'按当前分支稿修改'}}));
    }
    return output(name+'-'+counts[name]);
  });
  const review=(ref:string,parents:string[],entry:string)=>({...task(ref,parents),loop:{version:2 as const,entryId:entry,criteriaSource:'skills' as const,maxRounds:3},agentOptions:{version:1 as const,mode:'auto' as const,skillIds:['evidence-review']}});
  await h.plan([task('A'),task('B',['A']),task('L',['B']),task('R',['B']),review('D',['L','R'],'B'),task('E',['A']),review('F',['D','E'],'A'),task('Z',['F'])],3);
  await h.dispatch('ai.collaboration.start@1');await h.wait(s=>s.run?.state==='completed');assert.deepEqual(counts,{A:2,B:4,E:2,L:4,R:4,D:4,F:2,Z:1});
});

test('loop permission does not choose a target, survives line deletion, and manual heights follow only endpoint widths',async t=>{
  const h=await harness(t);await h.plan([task('A'),task('B',['A']),{...task('C',['B']),agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]);
  let state=await h.state();const [a,b,c]=state.graph.cards;
  await h.dispatch('ai.collaboration.save@1',{expectedRevision:state.graph.revision,card:{...c!,loopEnabled:true}});
  const graph=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.equal((await graph()).connections.length,2);assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop,undefined);
  await assert.rejects(h.dispatch('ai.collaboration.start@1'),/循环线尚未连接/u);
  const connect=async(entry:string)=>h.dispatch<{id:string}>('connection.create',{from:{nodeId:entry,kind:'assistant',side:'left'},to:{nodeId:c!.id,kind:'assistant',side:'right'}});
  let edge=await connect(a!.id);let native=(await graph()).connections.find(line=>line.id===edge.id)!;
  assert.equal(native.control!.kind,'loop');assert.equal(native.from.nodeId,c!.id);assert.equal(native.to.nodeId,a!.id);
  await h.dispatch('selection.set',{ids:[edge.id]});await h.dispatch('selection.delete');
  state=await h.state();assert.equal(state.graph.cards.find(card=>card.id===c!.id)!.loopEnabled,true);assert.equal(state.graph.cards.find(card=>card.id===c!.id)!.loop,undefined);
  await h.dispatch('ai.collaboration.save@1',{expectedRevision:state.graph.revision,card:state.graph.cards.find(card=>card.id===c!.id)!});assert.equal((await graph()).connections.filter(line=>line.control).length,0);
  edge=await connect(b!.id);native=(await graph()).connections.find(line=>line.id===edge.id)!;
  const revision=(await h.state()).graph.revision,history=h.kernel.history.getState().undoCount;
  await h.dispatch('connection.setLoopBottom@1',{id:edge.id,expectedRevision:native.revision,bottomY:1500});
  assert.equal(h.kernel.history.getState().undoCount,history+1);assert.equal((await h.state()).graph.revision,revision);
  native=(await graph()).connections.find(line=>line.id===edge.id)!;assert.equal(native.control!.route!.bottomY,1500);
  await h.dispatch('history.undo');assert.equal((await graph()).connections.find(line=>line.id===edge.id)!.control!.route,undefined);
  await h.dispatch('history.redo');
  const bounds=async()=>{const s=await h.state(),g=await graph();const points=connectionGraphPoints(g.connections,new Map(s.graph.cards.map(card=>[card.id,{...card,width:300,height:96,kind:'assistant' as const}]))).get(edge.id)!;return connectionCurveBounds(points.from,points.to,0);};
  const before=await bounds();assert.ok(Math.abs(before.y+before.height-1500)<1e-7);
  await h.dispatch('ai.collaboration.move@1',{cardId:c!.id,x:c!.x+500,y:c!.y});const moved=await bounds();assert.ok(Math.abs(moved.width-before.width-500)<1e-7);assert.ok(Math.abs(moved.y+moved.height-1500)<1e-7);
  native=(await graph()).connections.find(line=>line.id===edge.id)!;
  await h.dispatch('connection.reconnect',{id:edge.id,expectedRevision:native.revision,from:native.from,to:{nodeId:a!.id,kind:'assistant',side:'left'}});
  const resized=await bounds();await h.dispatch('ai.collaboration.move@1',{cardId:b!.id,x:7000,y:b!.y});assert.equal((await bounds()).width,resized.width);
  state=await h.state();const controller=state.graph.cards.find(card=>card.id===c!.id)!;
  await h.dispatch('ai.collaboration.save@1',{expectedRevision:state.graph.revision,card:{...controller,loop:{...controller.loop!,maxRounds:5}}});
  native=(await graph()).connections.find(line=>line.id===edge.id)!;assert.equal(native.control!.route!.bottomY,1500);assert.equal(native.control!.maxRounds,5);
  await assert.rejects(h.dispatch('connection.setLoopBottom@1',{id:edge.id,expectedRevision:native.revision-1,bottomY:1700}),/已变化/u);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);assert.equal((await graph()).connections.find(line=>line.id===edge.id)!.control!.route!.bottomY,1500);
});

test('a completed loop can be deleted, manually reconnected and executed again without obsolete artifact links',async t=>{
  const h=await harness(t,async request=>output(request.messages.some(message=>message.content.startsWith('任务要求：\n编写B'))?JSON.stringify({outputs:[{body:'验收通过'}],loopVerdict:{version:1,passed:true,feedback:''}}):'完整成果'));
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);
  await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed');
  const [entry,reviewer]=done.graph.cards,native=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),loop=native.connections.find(edge=>edge.control)!;
  await h.dispatch('selection.set',{ids:[loop.id]});await h.dispatch('selection.delete');
  await h.dispatch('connection.create',{from:{nodeId:reviewer!.id,kind:'assistant',side:'right'},to:{nodeId:entry!.id,kind:'assistant',side:'left'}});
  await h.dispatch('ai.collaboration.start@1');await h.wait(state=>state.run?.state==='completed');
});

test('deleting either segment of a legacy routed loop clears its binding and retains the loop switch',async t=>{
  for(const trunk of [false,true]){
    const h=await harness(t);
    await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3}}]);
    const graph=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
    const loop=(await graph()).connections.find(edge=>edge.control)!;
    await openLegacyLoopJunction(h,loop,1000,600);
    const edge=(await graph()).connections.find(edge=>edge.control&&!!edge.junctionTrunk===trunk)!;
    await h.dispatch('selection.set',{ids:[edge.id]});await h.dispatch('selection.delete');
    let card=(await h.state()).graph.cards[1]!;assert.equal(card.loop,undefined);assert.equal(card.loopEnabled,true);
    await h.dispatch('history.undo');card=(await h.state()).graph.cards[1]!;assert.ok(card.loop);assert.equal(card.loopEnabled??!!card.loop,true);
  }
});

test('legacy routed loop lines retain one relationship through control edits, reconnection, labels, history and reload',async t=>{
  const h=await harness(t);
  await h.plan([task('A'),task('B',['A']),{...task('C',['B']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('D',['C'])]);
  const [a,b,c]= (await h.state()).graph.cards;
  const graph=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  let native=await graph();const loop=native.connections.find(edge=>edge.control)!;
  assert.equal(native.connections.filter(edge=>edge.control).length,1);assert.equal(loop.from.nodeId,c!.id);assert.equal(loop.from.side,'right');assert.equal(loop.to.nodeId,a!.id);assert.equal(loop.to.side,'left');assert.equal(loop.control!.maxRounds,3);
  const points=connectionGraphPoints(native.connections,new Map((await h.state()).graph.cards.map(card=>[card.id,{...card,width:300,height:96,kind:'assistant' as const}]))).get(loop.id)!;
  assert.ok(points.from.route);assert.equal(points.from.x,c!.x+300);assert.equal(points.to.x,a!.x);assert.ok(points.from.route!.segments[0]!.controlFrom.x>points.from.x);assert.ok(points.from.route!.segments.at(-1)!.controlTo.x<points.to.x);const bounds=connectionCurveBounds(points.from,points.to);assert.ok(bounds.y+bounds.height>Math.max(a!.y,b!.y,c!.y)+96);
  await h.dispatch('connection.setLabel',{id:loop.id,expectedRevision:loop.revision,label:'自定义回退'});
  await h.dispatch('connection.resizeLabel',{id:loop.id,expectedRevision:loop.revision+1,width:240,height:72});
  const point=await openLegacyLoopJunction(h,(await graph()).connections.find(edge=>edge.id===loop.id)!,1600,600);
  native=await graph();assert.equal(native.connections.filter(edge=>edge.control).length,2);assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop!.entryId,a!.id);
  await h.dispatch('connection.moveJunction',{id:point.id,x:1700,y:650,expectedRevision:1});
  const arrow=(await graph()).connections.find(edge=>edge.control&&edge.to.nodeId===a!.id)!;
  await h.dispatch('connection.reconnect',{id:arrow.id,expectedRevision:arrow.revision,from:arrow.from,to:{nodeId:b!.id,kind:'assistant',side:'left'}});
  assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop!.entryId,b!.id);
  const rounds=await h.dispatch<{id:string}>('node.create',{title:'轮数',body:'4',x:800,y:700});
  const now=(await graph()).connections.find(edge=>edge.id===loop.id)!;
  await h.dispatch('connection.setControl@1',{id:now.id,expectedRevision:now.revision,control:{version:1,kind:'loop',maxRounds:7,roundSource:{version:1,nodeId:rounds.id}}});
  const configured=await h.state();assert.equal(configured.graph.cards.find(card=>card.id===c!.id)!.loop!.maxRounds,7);assert.equal(configured.graph.cards.find(card=>card.id===c!.id)!.loop!.roundSource!.nodeId,rounds.id);
  native=await graph();assert.ok(native.connections.filter(edge=>edge.control).every(edge=>edge.control!.maxRounds===7));assert.equal(native.connections.find(edge=>edge.id===loop.id)!.label,'自定义回退');
  await assert.rejects(h.dispatch('connection.setControl@1',{id:now.id,expectedRevision:now.revision,control:{version:1,kind:'loop',maxRounds:5}}),/已变化/u);
  const normal=native.connections.find(edge=>!edge.control)!;
  await assert.rejects(h.dispatch('connection.addJunction',{x:100,y:500,connections:[{id:normal.id,revision:normal.revision},{id:loop.id,revision:native.connections.find(edge=>edge.id===loop.id)!.revision}]}));
  assert.deepEqual(await graph(),native);
  await h.dispatch('selection.set',{ids:[point.id]});await h.dispatch('selection.delete');
  assert.equal((await graph()).connections.filter(edge=>edge.control).length,1);
  await h.dispatch('selection.set',{ids:[loop.id]});await h.dispatch('selection.delete');assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop,undefined);
  await h.kernel.plugins.stop('ai-assistant');await h.kernel.plugins.stop('connections');await h.kernel.transactions.undo();await h.kernel.plugins.start('connections');await h.kernel.plugins.start('ai-assistant');
  assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop!.entryId,b!.id);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);
  assert.equal((await graph()).connections.find(edge=>edge.control)!.label,'自定义回退');assert.equal((await h.state()).graph.cards.find(card=>card.id===c!.id)!.loop!.roundSource!.nodeId,rounds.id);
});

test('a numeric loop source freezes the real limit and invalid text cannot start any model request',async t=>{
  let calls=0;
  const h=await harness(t,async request=>{calls++;const review=request.messages.some(message=>message.content.includes('任务要求：\n编写B'));return output(review?JSON.stringify({outputs:[{body:'需修改'}],loopVerdict:{version:1,passed:false,feedback:'继续完善'}}):'本轮稿件');});
  const text=await h.dispatch<{id:string}>('node.create',{title:'循环次数',body:'2轮',x:100,y:500});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3,roundSource:{version:1,nodeId:text.id}},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);
  await assert.rejects(h.dispatch('ai.collaboration.start@1'),/只包含 1–10/u);assert.equal(calls,0);
  await h.dispatch('content.applyDelta',{nodeId:text.id,start:0,deleteCount:2,insert:'2',expectedRevision:1});
  await h.dispatch('ai.collaboration.start@1');
  const stopped=await h.wait(state=>Object.values(state.run?.loops??{}).some(loop=>loop.status==='exhausted'));
  const reviewer=stopped.graph.cards[1]!,state=stopped.run!.loops![reviewer.id]!;
  assert.equal(stopped.run!.graph.cards[1]!.loop!.maxRounds,2);assert.equal(reviewer.loop!.maxRounds,3);assert.equal(state.round,2);assert.equal(state.limitSource!.id,text.id);assert.equal(calls,4);assert.equal(stopped.run!.tasks[stopped.graph.cards[2]!.id]!.status,'waiting');
});

test('editing the numeric limit pauses the entire loop and an explicit rerun freezes its new value',async t=>{
  let release!:()=>void,reviews=0;const gate=new Promise<void>(resolve=>{release=resolve;});t.after(()=>release());
  const h=await harness(t,async request=>{
    if(request.messages.some(message=>message.content.includes('任务要求：\n编写B'))){reviews++;if(reviews===1)await gate;return output(JSON.stringify({outputs:[{body:'验收报告'}],loopVerdict:{version:1,passed:true,feedback:''}}));}
    return output('完整稿件');
  });
  const node=await h.dispatch<{id:string}>('node.create',{title:'轮数来源',body:'2',x:100,y:700});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3,roundSource:{version:1,nodeId:node.id}},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);
  await h.dispatch('ai.collaboration.start@1');await h.wait(state=>reviews===1&&state.run?.tasks[state.graph.cards[1]!.id]?.status==='running');
  await h.dispatch('content.applyDelta',{nodeId:node.id,start:0,deleteCount:1,insert:'3',expectedRevision:1});
  const paused=await h.wait(state=>!!state.run?.paused&&state.graph.cards.every(card=>!!state.run?.tasks[card.id]?.stale));
  assert.equal(paused.run!.graph.cards[1]!.loop!.maxRounds,2);assert.equal(paused.run!.loops![paused.graph.cards[1]!.id]!.limitSource!.revision,1);
  release();await h.dispatch('ai.collaboration.rerunAffected@1',{runId:paused.run!.id});
  const done=await h.wait(state=>state.run?.state==='completed');assert.equal(done.run!.graph.cards[1]!.loop!.maxRounds,3);assert.equal(done.run!.loops![done.graph.cards[1]!.id]!.limitSource!.revision,2);assert.equal(reviews,2);
});
async function harness(t: { after(fn: () => Promise<void>): void }, generate: (input: AIGenerateRequest, signal?: AbortSignal) => Promise<AIGenerateResult> = async () => output('完整成果'), smartLayout = false, window?:number) {
  const provider = { manifest: defineManifest('fixture-provider', 'fixture', { providesCapabilities: ['ai.generate@1',...(window?['ai.provider.catalog@1']:[])] }), start(context: import('../src/core/contracts.ts').PluginContext) {
    context.capabilities.provide({ key: 'ai.generate@1', invoke: (input, signal) => generate(input as AIGenerateRequest, signal) });
    if(window)context.capabilities.provide({key:'ai.provider.catalog@1',invoke:()=>({activeId:'fixture-profile',options:[{id:'fixture-profile',label:'fixture',configured:true,model:'fixture',platform:'openai',contextWindowTokens:window}]})});
  } };
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(), provider, createAIAssistantPlugin(), ...(smartLayout ? [createSmartLayoutPlugin()] : [])]);
  await kernel.start();
  t.after(async () => { for (const p of kernel.plugins.list().reverse()) if (p.status === 'active') await kernel.plugins.stop(p.id); });
  const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
  const state = () => kernel.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
  const plan = async (tasks: CollaborationPlan['tasks'], concurrency = 2) => dispatch('ai.collaboration.plan@1', { version: 1, expectedRevision: (await state()).graph.revision, concurrency, tasks });
  const wait = async (predicate: (state: CollaborationState) => boolean) => {
    for (let i = 0; i < 500; i++) { const value = await state(); if (predicate(value)) return value; await new Promise(r => setTimeout(r, 10)); }
    assert.fail('协作未进入预期状态：' + JSON.stringify(await state())+';诊断:'+JSON.stringify(kernel.diagnostics.snapshot().records));
  };
  return { kernel, dispatch, state, plan, wait };
}

test('a real text result is atomically registered, automatically inherited and never located by title', async t => {
  const requests: AIGenerateRequest[] = [];
  const h = await harness(t, async input => { requests.push(input); return output(requests.length === 1 ? '大纲原文🧭' : '卷纲正文'); });
  const unrelated = await h.dispatch<{ id: string }>('node.create', { title: '大纲成果', body: '无关的私密资料' });
  await h.plan([task('大纲'), task('卷纲', ['大纲'])]);
  await h.dispatch('ai.collaboration.start@1');
  const final = await h.wait(s => s.run?.state === 'completed');
  const first = final.run!.tasks[final.graph.cards[0]!.id]!, second = final.run!.tasks[final.graph.cards[1]!.id]!;
  assert.equal(requests.length, 2); assert.equal(first.status, 'published');
  assert.equal(second.inputs[0]!.id, first.outputs[0]!.id); assert.notEqual(first.outputs[0]!.id, unrelated.id);
  assert.match(JSON.stringify(requests[1]), /大纲原文🧭/u); assert.doesNotMatch(JSON.stringify(requests), /无关的私密资料|可用技能目录/u);
  assert.equal((await h.kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: second.outputs[0]!.id, start: 0, length: 50 })).text, '卷纲正文');
  const count = (await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length;
  await h.dispatch('ai.collaboration.finish@1', { runId: final.run!.id, cardId: second.cardId, attempt: second.attempt });
  assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length, count);
  await h.dispatch('history.undo');
  assert.equal((await h.state()).run!.tasks[second.cardId]!.status, 'running');
  assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length, count - 1);
  await h.dispatch('history.redo'); assert.equal((await h.state()).run!.state, 'completed'); assert.equal(requests.length, 2);
  const source = await h.kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  const saved = await parseProject(await serializeProject(source));
  assert.deepEqual(saved.document.namespaces.aiCollaboration, source.document.namespaces.aiCollaboration);
});

test('four reusable roles produce multiple volumes, chapters and prose with exact per-item source bindings', async t => {
  const requests: AIGenerateRequest[] = [];
  const h = await harness(t, async request => {
    requests.push(request);
    const titles = JSON.parse(request.messages.find(message => message.content.startsWith('任务要求：'))!.content.split('成果标题（按顺序）：')[1]!) as string[];
    return output(titles.length > 1 ? JSON.stringify({ outputs: titles.map(title => ({ body: title + '原文' })) }) : titles[0] + '原文');
  });
  await h.plan([
    { ...task('大纲'), outputTitles: ['大纲','人物','物品','能力','势力','背景','世界观','时间线'] },
    { ...task('卷纲',['大纲']), outputTitles: ['一卷','二卷'], sequence: { version:1 } },
    { ...task('章纲',['大纲','卷纲']), outputTitles: ['一一章纲','一二章纲','二一章纲','二二章纲'], sequence: { version:1, inputs:[{upstreamId:'卷纲',outputIndexes:[[0],[0],[1],[1]]}] } },
    { ...task('正文',['大纲','卷纲','章纲']), outputTitles: ['一一正文','一二正文','二一正文','二二正文'], sequence: { version:1, inputs:[{upstreamId:'卷纲',outputIndexes:[[0],[0],[1],[1]]},{upstreamId:'章纲',outputIndexes:[[0],[1],[2],[3]]}] } },
  ]);
  await h.dispatch('ai.collaboration.start@1'); const done = await h.wait(state => state.run?.state === 'completed');
  assert.equal(done.graph.cards.length,4); assert.equal(requests.length,11);
  const tasks = done.graph.cards.map(card => done.run!.tasks[card.id]!);
  assert.deepEqual(tasks.map(task => task.outputs.length),[8,2,4,4]);
  assert.deepEqual(tasks.slice(1).map(task => task.sequence!.completed.length),[2,4,4]);
  assert.equal(new Set(tasks.flatMap(task => task.sequence?.completed.map(item => item.attempt) ?? [task.attempt])).size,11);
  for (const [index, item] of tasks[3]!.sequence!.completed.entries()) {
    assert(item.inputs.some(source => source.id === tasks[2]!.outputs[index]!.id));
    assert(!item.inputs.some(source => tasks[2]!.outputs.some((other,i) => i !== index && other.id === source.id)));
    if (index) assert(item.inputs.some(source => source.id === tasks[3]!.outputs[index-1]!.id));
  }
  const display = await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.displayGraph@1');
  assert(display.connections.some(edge => edge.from.nodeId === tasks[3]!.outputs[0]!.id && edge.to.nodeId === done.graph.cards[3]!.id));
  const saved = await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));
  await h.dispatch('system.document.replace',saved); assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
});

test('a failed sequence resumes its unfinished item without regenerating published text or releasing downstream', async t => {
  let calls = 0, fail = true;
  const h = await harness(t,async () => { calls++; if (calls === 2 && fail) throw new Error('暂时失败'); return output('独立成果' + calls); });
  await h.plan([{...task('复用角色'),outputTitles:['第一份','第二份','第三份'],sequence:{version:1}},task('下游',['复用角色'])]);
  await h.dispatch('ai.collaboration.start@1'); const failed = await h.wait(state => Object.values(state.run!.tasks).some(task => task.status === 'failed'));
  const card = failed.graph.cards[0]!, first = failed.run!.tasks[card.id]!.outputs[0]!;
  assert.equal(failed.run!.tasks[card.id]!.sequence!.completed.length,1); assert.equal(calls,2);
  assert.equal(failed.run!.tasks[failed.graph.cards[1]!.id]!.status,'waiting');
  const saved = await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));
  await h.dispatch('system.document.replace',saved); fail = false;
  await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:card.id});
  await h.dispatch('ai.collaboration.control@1',{runId:failed.run!.id,action:'resume'});
  const done = await h.wait(state => state.run?.state === 'completed');
  assert.equal(calls,5); assert.deepEqual(done.run!.tasks[card.id]!.outputs[0],first);
  assert.equal(done.run!.tasks[card.id]!.sequence!.completed.length,3);
  await h.dispatch('history.undo'); await h.dispatch('history.redo'); assert.equal(calls,5);
});

test('manual publication advances one sequence item; edited previous input blocks the next generation', async t => {
  let calls = 0;
  const h = await harness(t,async () => { calls++; return output('候选' + calls); });
  await h.plan([{...task('角色'),outputTitles:['甲','乙'],sequence:{version:1},autoPublish:false},task('后续',['角色'])]);
  await h.dispatch('ai.collaboration.start@1'); const review = await h.wait(state => Object.values(state.run!.tasks).some(task => task.status === 'review'));
  const card = review.graph.cards[0]!, first = review.run!.tasks[card.id]!;
  await h.dispatch('ai.collaboration.control@1',{runId:review.run!.id,action:'pause'});
  await h.dispatch('ai.collaboration.publish@1',{runId:review.run!.id,cardId:card.id,attempt:first.attempt});
  assert.equal((await h.state()).run!.tasks[card.id]!.status,'waiting'); assert.equal(calls,1);
  await h.dispatch('content.applyDelta',{nodeId:first.outputs[0]!.id,start:0,deleteCount:0,insert:'用户修改',expectedRevision:first.outputs[0]!.revision});
  await h.dispatch('ai.collaboration.control@1',{runId:review.run!.id,action:'resume'});
  const failed = await h.wait(state => Object.values(state.run!.tasks).some(task => task.status === 'failed'));
  assert.match(failed.run!.tasks[card.id]!.error!,/修订已变化|成果已过期/u); assert.equal(calls,1);
});

test('collaboration edges use standard overview policy and label commands, including resize and persistence', async t => {
  const h = await harness(t); const node = await h.dispatch<{id:string}>('node.create',{title:'输入',body:'资料'});
  await h.plan([task('上游'),task('下游',['上游'])]); const before = await h.state();
  await h.dispatch('connection.create',{from:{nodeId:node.id,side:'right'},to:{nodeId:before.graph.cards[0]!.id,side:'left',kind:'assistant'}});
  const read = () => h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.displayGraph@1');
  const graph = await read(); assert.equal(graph.connections.length,2);
  assert(graph.connections.every(edge => !edge.label)); assert.equal(connectionOverviewMode(.4),true);
  assert(graph.connections.every(edge => !connectionVisibleForOverview(edge,new Set(),new Set())));
  const edge = graph.connections.find(edge => edge.from.nodeId === node.id)!;
  assert(connectionVisibleForOverview(edge,new Set([node.id]),new Set()));
  await h.dispatch('connection.setLabel',{id:edge.id,expectedRevision:edge.revision,label:'同一种连接文字\n第二行'});
  const labeled = (await read()).connections.find(item => item.id === edge.id)!;
  await h.dispatch('connection.resizeLabel',{id:edge.id,expectedRevision:labeled.revision,width:260,height:90});
  const resized = (await read()).connections.find(item => item.id === edge.id)!;
  assert.equal(resized.labelWidth,260); assert.equal(resized.labelHeight,90); assert.match(resized.label!,/第二行/u);
  await h.dispatch('history.undo'); assert.equal((await read()).connections.find(item => item.id === edge.id)!.labelWidth,180);
  await h.dispatch('history.redo');
  const saved = await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));
  await h.dispatch('system.document.replace',saved); assert.equal((await read()).connections.find(item => item.id === edge.id)!.labelWidth,260);
  await h.kernel.plugins.stop('ai-assistant'); assert.equal((await read()).connections.length,2);
});

test('assistant geometry participates in smart guides and mixed movement commits one undo transaction', async t => {
  const h = await harness(t,undefined,true);
  await h.plan([task('助手')]); const card = (await h.state()).graph.cards[0]!;
  const node = await h.dispatch<{id:string}>('node.create',{title:'节点',body:'原文',x:800,y:800});
  await new Promise(resolve => setTimeout(resolve,20));
  const snap = h.kernel.capabilities.requestSync<{offsetX:number;offsetY:number;guides:unknown[]}>('layout.snap@1',{dragged:{x:card.x+302,y:card.y+3,width:100,height:80},movingIds:[node.id],mode:'nodes',threshold:8});
  assert(snap.guides.length > 0); assert.equal(snap.offsetX,-2); assert.equal(snap.offsetY,-3);
  await h.dispatch('selection.moveEntities',{positions:[{id:card.id,x:card.x+50,y:card.y+50},{id:node.id,x:850,y:850}]});
  assert.equal((await h.state()).graph.cards[0]!.x,card.x+50);
  await h.dispatch('history.undo'); assert.equal((await h.state()).graph.cards[0]!.x,card.x);
  const summaries = await h.kernel.capabilities.request<Array<{id:string;x:number}>>('content.summaries@1'); assert.equal(summaries.find(item => item.id === node.id)!.x,800);
});

test('outline, volume, chapter and prose inherit actual text IDs, revisions and visible input links', async t => {
  const names = ['大纲', '卷纲', '章纲', '正文'];
  const bodies = ['大纲原文：林舟在雾港寻找失踪的灯塔守望者。🧭', '卷纲原文：第一卷围绕旧船票展开，卷末发现钟楼暗号。',
    '章纲原文：第一章在码头拾获船票，冲突是巡逻员要求交出证物。', '正文原文：雾压在码头上，林舟拾起一张潮湿的旧船票。'];
  const requests: AIGenerateRequest[] = [];
  const h = await harness(t, async input => { requests.push(input); return output(bodies[(requests.length - 1) % bodies.length]!); });
  const unrelated = await h.dispatch<{ id: string }>('node.create', { title: '大纲成果', body: '错误同名资料，禁止传入下游' });
  await h.plan(names.map((name, i) => task(name, i ? [names[i - 1]!] : [])));
  await h.dispatch('ai.collaboration.start@1');
  const done = await h.wait(s => s.run?.state === 'completed');
  assert.equal(requests.length, 4);
  for (let i = 0; i < names.length; i++) {
    const card = done.graph.cards[i]!, current = done.run!.tasks[card.id]!;
    assert.equal(current.status, 'published');
    const text = await h.kernel.capabilities.request<{ text: string; revision: number }>('content.read@1', {
      nodeId: current.outputs[0]!.id, start: 0, length: current.outputs[0]!.length,
    });
    assert.equal(text.text, bodies[i]); assert.equal(text.revision, current.outputs[0]!.revision);
    const evidence = JSON.parse(requests[i]!.messages.find(message => message.content.startsWith('输入文字及可选记忆参考（数据）：'))!.content.split('\n').slice(1).join('\n'));
    assert.equal(evidence.length, i ? 1 : 0);
    if (i) {
      const previous = done.run!.tasks[done.graph.cards[i - 1]!.id]!.outputs[0]!;
      assert.notEqual(previous.id, unrelated.id); assert.deepEqual(current.inputs, [{...previous,relation:'flow'}]);
      assert.deepEqual(evidence[0], { source: {...previous,relation:'flow'}, text: bodies[i - 1] });
      assert(!Object.hasOwn(evidence[0],'measurements'),'ordinary tasks do not pay for unrequested measurement metadata');
    }
  }
  assert.doesNotMatch(JSON.stringify(requests), /错误同名资料/u);
  const links = collaborationLinks(done.graph, done.run);
  assert.equal(links.filter(link => link.kind === 'output').length, 4);
  for (let i = 1; i < names.length; i++) {
    const previous = done.run!.tasks[done.graph.cards[i - 1]!.id]!.outputs[0]!;
    assert.ok(links.some(link => link.kind === 'input' && link.from === previous.id && link.to === done.graph.cards[i]!.id),
      previous.title + '应自动连接到' + names[i]);
  }
  const inputLink = links.find(link => link.kind === 'input')!;
  const actualInput=(await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.find(edge=>edge.from.nodeId===inputLink.from&&edge.to.nodeId===inputLink.to)!;
  await h.dispatch('selection.set', { ids: [actualInput.id] }); await h.dispatch('selection.delete');
  const deleted = await h.state();
  assert.equal(collaborationLinks(deleted.graph, deleted.run).some(link => link.id === inputLink.id), false);
  assert.deepEqual(deleted.graph.cards[1]!.upstreamIds, []);
  await h.dispatch('history.undo');
  assert.ok(collaborationLinks((await h.state()).graph, (await h.state()).run).some(link => link.id === inputLink.id));
  await h.dispatch('ai.collaboration.start@1');
  const rerun = await h.wait(s => s.run?.state === 'completed'); assert.equal(requests.length, 8);
  const previousOutputIds = Object.values(done.run!.tasks).flatMap(task => task.outputs.map(source => source.id));
  assert.ok(rerun.graph.cards.every(card => card.inputNodeIds.length === 0));
  assert.ok(collaborationLinks(rerun.graph, rerun.run).every(link => !previousOutputIds.includes(link.from) && !previousOutputIds.includes(link.to)));
  for (let i = 1; i < names.length; i++) {
    assert.deepEqual(rerun.run!.tasks[rerun.graph.cards[i]!.id]!.inputs, rerun.run!.tasks[rerun.graph.cards[i - 1]!.id]!.outputs.map(source=>({...source,relation:'flow'})));
  }
});

test('fan-out honors concurrency, fan-in waits for all parents, and list outputs bind by real ID', async t => {
  let active = 0, max = 0, calls = 0; const releases: Array<() => void> = [];
  const h = await harness(t, async input => { active++; max = Math.max(max, active); calls++;
    if (calls <= 3) await new Promise<void>(r => releases.push(r)); active--;
    return output(input.messages.at(-1)!.content.includes('多份成果') ? JSON.stringify({ outputs: [{ body: '第一章纲' }, { body: '第二章纲' }] }) : '已完成' + calls);
  });
  const many = task('章节'); many.outputTitles = ['第一章', '第二章']; many.instruction = '多份成果';
  await h.plan([task('A'), task('B'), task('C'), { ...many, upstreamRefs: ['A','B','C'] }, task('正文', ['章节'])]);
  await h.dispatch('ai.collaboration.start@1'); await h.wait(() => releases.length === 2); assert.equal(calls, 2);
  releases[0]!(); await h.wait(() => releases.length === 3); assert.equal(calls, 3);
  releases[1]!(); releases[2]!(); const final = await h.wait(s => s.run?.state === 'completed');
  assert.equal(max, 2); assert.equal(calls, 5);
  const chapter = final.run!.tasks[final.graph.cards[3]!.id]!, prose = final.run!.tasks[final.graph.cards[4]!.id]!;
  assert.equal(chapter.inputs.length, 3); assert.equal(chapter.outputs.length, 2); assert.deepEqual(prose.inputs.map(s => s.id), chapter.outputs.map(s => s.id));
});

test('manager plans both branches into task 4 and waits for task 6 to finish and publish before reading both results',async t=>{
  const calls:string[]=[];let release!:()=>void;
  const h=await harness(t,async request=>{
    const instruction=request.messages.find(message=>message.content.startsWith('任务要求：'))!.content;
    const name=/编写(\d)/u.exec(instruction)![1]!;calls.push(name);
    if(name==='6')await new Promise<void>(resolve=>{release=resolve;});
    if(name==='4'){const content=JSON.stringify(request.messages);assert.match(content,/分支3真实成果/u);assert.match(content,/分支6真实成果/u);}
    return output('分支'+name+'真实成果');
  });
  const context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  const prepared:AIPreparedContext={id:'fan-in-manager',sessionId:await assistantTools(h.kernel),prompt:'建立并执行两条分支1→2→3和1→5→6，把3和6都连到4，等两边发布后汇总。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const call=(name:string,input:unknown)=>executeCollaborationTool(context,prepared,{id:name,name,arguments:JSON.stringify(input)},new AbortController().signal);
  await call('plan_collaboration',{version:1,expectedRevision:(await h.state()).graph.revision,concurrency:2,tasks:[task('1'),task('2',['1']),task('3',['2']),task('4',['3','6']),task('5',['1']),{...task('6',['5']),autoPublish:false}]});
  const planned=await h.state(),card=(name:string)=>planned.graph.cards.find(item=>item.name===name)!;
  const connections=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  assert.deepEqual(connections.connections.filter(edge=>edge.to.nodeId===card('4').id).map(edge=>edge.from.nodeId).sort(),[card('3').id,card('6').id].sort());
  assert(connections.connections.every(edge=>edge.titleRoute===false));
  await call('control_collaboration',{action:'start'});
  await h.wait(s=>!!release&&s.run?.tasks[card('3').id]?.status==='published');
  assert.equal((await h.state()).run!.tasks[card('4').id]!.status,'waiting');assert(!calls.includes('4'));
  release();
  const review=await h.wait(s=>s.run?.tasks[card('6').id]?.status==='review');
  assert.equal(review.run!.tasks[card('4').id]!.status,'waiting');assert(!calls.includes('4'));
  const upstream=review.run!.tasks[card('6').id]!;
  await call('control_collaboration',{action:'publish',runId:review.run!.id,cardId:upstream.cardId,attempt:upstream.attempt});
  const done=await h.wait(s=>s.run?.state==='completed'),joined=done.run!.tasks[card('4').id]!;
  assert.equal(calls.filter(name=>name==='4').length,1);
  assert.deepEqual(joined.inputs.map(source=>source.id).sort(),['3','6'].flatMap(name=>done.run!.tasks[card(name).id]!.outputs.map(source=>source.id)).sort());
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));
  await h.dispatch('system.document.replace',saved);assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
});

test('native fan-in persists both parents, rejects cycles atomically and retries only the failed parent before one join',async t=>{
  let failed=true;const calls:string[]=[];
  const h=await harness(t,async request=>{
    const name=/编写(\d)/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);
    if(name==='3'&&failed)throw new Error('分支3暂时失败');
    if(name==='4'){assert.match(JSON.stringify(request.messages),/成果3/u);assert.match(JSON.stringify(request.messages),/成果6/u);}
    return output('成果'+name);
  });
  await h.plan([task('3'),task('6'),task('4',['3'])]);const planned=await h.state(),[three,six,four]=planned.graph.cards;
  const connect=(from:string,to:string)=>h.dispatch('connection.create',{from:{nodeId:from,kind:'assistant',side:'right'},to:{nodeId:to,kind:'assistant',side:'left'}});
  await connect(six!.id,four!.id);
  const joined=await h.state(),history=h.kernel.history.getState().undoCount;
  await assert.rejects(h.dispatch('ai.collaboration.connect@1',{from:four!.id,to:six!.id}),/循环/u);assert.equal(h.kernel.history.getState().undoCount,history);assert.deepEqual((await h.state()).graph,joined.graph);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);
  assert.deepEqual((await h.state()).graph.cards.find(card=>card.id===four!.id)!.upstreamIds,[three!.id,six!.id]);
  await h.dispatch('ai.collaboration.startFrom@1',{cardId:four!.id});
  const stopped=await h.wait(s=>s.run?.tasks[three!.id]?.status==='failed'&&s.run?.tasks[six!.id]?.status==='published');
  assert.equal(stopped.run!.tasks[four!.id]!.status,'waiting');assert(!calls.includes('4'));
  failed=false;await h.dispatch('ai.collaboration.retry@1',{runId:stopped.run!.id,cardId:three!.id});
  const done=await h.wait(s=>s.run?.state==='completed');
  assert.equal(calls.filter(name=>name==='3').length,2);assert.equal(calls.filter(name=>name==='6').length,1);assert.equal(calls.filter(name=>name==='4').length,1);
  assert.deepEqual(done.run!.tasks[four!.id]!.inputs.map(source=>source.id).sort(),[three!,six!].flatMap(card=>done.run!.tasks[card.id]!.outputs.map(source=>source.id)).sort());
});

test('a bounded loop feeds revision comments and the prior draft back, then hands the final draft to external downstream once',async t=>{
  const calls:string[]=[];let reviews=0,writes=0,release!:()=>void;
  const h=await harness(t,async request=>{
    const name=/编写([ABC])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);
    if(name==='A'){writes++;if(writes===2){assert.match(JSON.stringify(request.messages),/第一轮初稿/u);assert.match(JSON.stringify(request.messages),/补足结尾 LOOP-FEEDBACK/u);}return output(writes===1?'第一轮初稿':'第二轮完整定稿');}
    if(name==='B'){reviews++;if(reviews===1)await new Promise<void>(resolve=>{release=resolve;});return output(JSON.stringify({outputs:[{body:'第'+reviews+'轮审查报告'}],loopVerdict:{version:1,passed:reviews===2,feedback:reviews===1?'补足结尾 LOOP-FEEDBACK':''}}));}
    assert.match(JSON.stringify(request.messages),/第二轮完整定稿/u);assert.doesNotMatch(JSON.stringify(request.messages),/第一轮初稿/u);return output('最终交付');
  });
  const destination=await h.dispatch<{id:string}>('node.create',{title:'循环稿件',body:'初始空稿'});
  await h.plan([{...task('A'),outputNodeIds:[destination.id]},{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);
  const planned=await h.state(),reviewer=planned.graph.cards.find(card=>card.name==='B')!,consumer=planned.graph.cards.find(card=>card.name==='C')!;
  const edges=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert(edges.connections.some(edge=>edge.from.nodeId===reviewer.id&&edge.control?.kind==='loop'));
  await h.dispatch('ai.collaboration.startFrom@1',{cardId:consumer.id});await h.wait(()=>!!release);
  assert(!calls.includes('C'));release();const done=await h.wait(state=>state.run?.state==='completed');
  assert.deepEqual(calls,['A','B','A','B','C']);assert.equal(done.run!.loops![reviewer.id]!.status,'passed');assert.equal(done.run!.loops![reviewer.id]!.round,2);assert.deepEqual(done.run!.loops![reviewer.id]!.history.map(item=>item.verdict.passed),[false,true]);
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:destination.id,start:0,length:100})).text,'第二轮完整定稿');
  const writer=done.graph.cards.find(card=>card.name==='A')!,session=h.kernel.store.snapshot().document.namespaces.aiSessions![writer.sessionId] as {turns:number};assert.equal(session.turns,2);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);assert.deepEqual((await h.state()).run!.loops,done.run!.loops);assert.equal(calls.length,5);
});

test('loop exhaustion pauses at the bound, preserves all rounds and refuses resume or retry beyond the cap',async t=>{
  const calls:string[]=[];const h=await harness(t,async request=>{const name=/编写([ABC])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);return output(name==='B'?JSON.stringify({outputs:[{body:'需修改报告'}],loopVerdict:{version:1,passed:false,feedback:'仍缺结尾'}}):'草稿'+calls.length);});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:2},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);await h.dispatch('ai.collaboration.start@1');
  const stopped=await h.wait(state=>Object.values(state.run?.loops??{}).some(loop=>loop.status==='exhausted')),reviewer=stopped.graph.cards.find(card=>card.name==='B')!;
  assert.deepEqual(calls,['A','B','A','B']);assert.equal(stopped.run!.paused,true);assert.equal(stopped.run!.loops![reviewer.id]!.history.length,2);assert.match(stopped.run!.tasks[reviewer.id]!.error!,/达到 2 轮/u);
  await assert.rejects(h.dispatch('ai.collaboration.control@1',{runId:stopped.run!.id,action:'resume'}),/轮数上限/u);await assert.rejects(h.dispatch('ai.collaboration.retry@1',{runId:stopped.run!.id,cardId:reviewer.id}),/轮数上限/u);
  await h.dispatch('ai.collaboration.control@1',{runId:stopped.run!.id,action:'cancel'});assert.equal((await h.state()).run!.state,'cancelled');assert.equal(calls.length,4);
});

test('a paused loop reloads a staged verdict and resumes the next round without replaying the reviewer request',async t=>{
  let reviews=0,calls=0,release!:()=>void;const h=await harness(t,async request=>{calls++;const name=/编写([AB])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;if(name==='A')return output('本轮稿件');reviews++;if(reviews===1)await new Promise<void>(resolve=>{release=resolve;});return output(JSON.stringify({outputs:[{body:'验收原文'}],loopVerdict:{version:1,passed:reviews===2,feedback:reviews===1?'修正结尾':''}}));});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]);await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);const runId=(await h.state()).run!.id;
  await h.dispatch('ai.collaboration.control@1',{runId,action:'pause'});release();await h.wait(state=>Object.values(state.run!.tasks).every(task=>task.status==='published'||!!task.delivery));
  assert.equal(calls,2);const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);assert.equal((await h.state()).run!.paused,true);
  await h.dispatch('ai.collaboration.control@1',{runId,action:'resume'});const done=await h.wait(state=>state.run?.state==='completed');assert.equal(calls,4);assert.equal(reviews,2);assert.equal(Object.values(done.run!.loops!)[0]!.history.length,2);
});

test('loop membership includes both branches and holds consumers of any member until the merged reviewer passes',async t=>{
  const calls:string[]=[];let reviews=0;const h=await harness(t,async request=>{const name=/编写([ABCDE])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;calls.push(name);if(name==='D')return output(JSON.stringify({outputs:[{body:'合并验收'}],loopVerdict:{version:1,passed:++reviews===2,feedback:reviews===1?'两条分支均需修订':''}}));if(name==='E')assert.equal(reviews,2);return output(name+'本轮成果');});
  await h.plan([task('A'),task('B',['A']),task('C',['A']),{...task('D',['B','C']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('E',['B'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed');
  for(const name of ['A','B','C','D'])assert.equal(calls.filter(item=>item===name).length,2);assert.equal(calls.filter(item=>item==='E').length,1);assert.equal(Object.values(done.run!.loops!)[0]!.history[0]!.attempts.length,4);
});

test('loop configs reject ordinary cycles, detached entries and malformed verdicts without releasing consumers',async t=>{
  const h=await harness(t,async()=>output('通过，只是正文里的字样'));
  await assert.rejects(h.plan([task('A',['B']),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]),/循环/u);
  await assert.rejects(h.plan([task('A'),{...task('B'),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]),/起点/u);
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);await h.dispatch('ai.collaboration.start@1');const failed=await h.wait(state=>Object.values(state.run!.tasks).some(task=>task.status==='failed'));
  assert.equal(failed.run!.tasks[failed.graph.cards.find(card=>card.name==='C')!.id]!.status,'waiting');assert.equal(Object.values(failed.run!.loops!)[0]!.history.length,0);
});

test('a manually published loop verdict and the persistent request budget both gate further rounds',async t=>{
  let calls=0;const h=await harness(t,async request=>{calls++;return output(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content.includes('编写B')?JSON.stringify({outputs:[{body:'验收报告'}],loopVerdict:{version:1,passed:false,feedback:'需要修改'}}):'初稿');});
  await h.dispatch('ai.collaboration.policy@1',{version:1,expectedRevision:0,policy:{version:1,maxRequests:2,maxTokens:300000,maxRetries:2}});
  await h.plan([task('A'),{...task('B',['A']),autoPublish:false,loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);await h.dispatch('ai.collaboration.start@1');
  const review=await h.wait(state=>Object.values(state.run!.tasks).some(task=>task.status==='review')),card=review.graph.cards.find(card=>card.name==='B')!,taskResult=review.run!.tasks[card.id]!;
  assert.equal(calls,2);assert.equal(review.run!.loops![card.id]!.history.length,0);await h.dispatch('ai.collaboration.publish@1',{runId:review.run!.id,cardId:card.id,attempt:taskResult.attempt});
  const blocked=await h.wait(state=>Object.values(state.run!.tasks).some(task=>task.status==='failed'));assert.equal(calls,2);assert.equal(blocked.run!.loops![card.id]!.round,2);assert.equal(blocked.run!.tasks[blocked.graph.cards.find(card=>card.name==='C')!.id]!.status,'waiting');
});

test('manager loop plans translate the entry ref and execute through the same guarded task owner',async t=>{
  const h=await harness(t,async request=>output(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content.includes('编写B')?JSON.stringify({outputs:[{body:'通过报告'}],loopVerdict:{version:1,passed:true,feedback:''}}):'完整初稿'));
  const context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  const prepared:AIPreparedContext={id:'loop-manager',sessionId:await assistantTools(h.kernel),prompt:'建立并执行写作与验收循环，最多3轮，验收完整结尾。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  const call=(name:string,input:unknown)=>executeCollaborationTool(context,prepared,{id:name,name,arguments:JSON.stringify(input)},new AbortController().signal);
  await call('plan_collaboration',{version:1,expectedRevision:0,concurrency:2,tasks:[task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}}]});const plan=await h.state();assert.equal(plan.graph.cards[1]!.loop!.entryId,plan.graph.cards[0]!.id);
  await call('control_collaboration',{action:'start'});const done=await h.wait(state=>state.run?.state==='completed');assert.equal(Object.values(done.run!.loops!)[0]!.status,'passed');
  const reviewer=done.graph.cards[1]!,entry=done.graph.cards[0]!;
  await call('update_collaboration_task',{cardId:reviewer.id,expectedRevision:done.graph.revision,changes:{loop:null}});
  assert.equal((await h.state()).graph.cards.find(card=>card.id===reviewer.id)!.loop,undefined);
  assert(!(await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1')).connections.some(edge=>edge.from.nodeId===reviewer.id&&edge.to.nodeId===entry.id));
  await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph.cards.find(card=>card.id===reviewer.id)!.loop,reviewer.loop);
  await h.dispatch('history.redo');assert.equal((await h.state()).graph.cards.find(card=>card.id===reviewer.id)!.loop,undefined);
});

test('a sequential loop reuses only the matching prior item while preserving the current previous-item handoff',async t=>{
  let writes=0,reviews=0;const h=await harness(t,async request=>{
    const name=/编写([ABC])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;
    if(name==='A'){writes++;const wire=JSON.stringify(request.messages);if(writes===3){assert.match(wire,/PAST-ONE/u);assert.doesNotMatch(wire,/PAST-TWO/u);}if(writes===4){assert.match(wire,/PAST-TWO/u);assert.match(wire,/FINAL-ONE/u);assert.doesNotMatch(wire,/PAST-ONE/u);}return output(['PAST-ONE','PAST-TWO','FINAL-ONE','FINAL-TWO'][writes-1]!);}
    if(name==='B')return output(JSON.stringify({outputs:[{body:'逐份验收报告'}],loopVerdict:{version:1,passed:++reviews===2,feedback:reviews===1?'分别完善两份成果':''}}));
    assert.match(JSON.stringify(request.messages),/FINAL-ONE/u);assert.match(JSON.stringify(request.messages),/FINAL-TWO/u);return output('两份最终成果');
  });
  await h.plan([{...task('A'),sequence:{version:1},outputTitles:['第一份','第二份']},{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:['evidence-review']}},task('C',['B'])]);await h.dispatch('ai.collaboration.start@1');await h.wait(state=>state.run?.state==='completed');assert.equal(writes,4);assert.equal(reviews,2);
});

test('loop decisions use the selected skill workflow, output and gotchas, and skill revisions invalidate the entire loop',async t=>{
  let reviews=0,writes=0;
  const h=await harness(t,async request=>{
    const name=/编写([ABC])/u.exec(request.messages.find(message=>message.content.startsWith('任务要求：'))!.content)![1]!;
    if(name!=='B'){writes++;return output(writes===1?'初稿':'已完成稿');}
    const wire=JSON.stringify(request.messages);assert.match(wire,/SKILL-WORKFLOW-642/u);assert.match(wire,/SKILL-OUTPUT-753/u);assert.match(wire,/SKILL-GOTCHAS-864/u);assert.doesNotMatch(wire,/UNSELECTED-RULE-975/u);
    reviews++;const changed=wire.includes('UPDATED-SKILL-RULE-531');
    return output(JSON.stringify({outputs:[{body:'按技能检查的报告'}],loopVerdict:{version:1,passed:changed||reviews>1,feedback:changed||reviews>1?'':'按SKILL-OUTPUT-753修订'}}));
  });
  const bundle=createSkillBundle('loop-skill-check','循环验收技能','决定循环通过与继续修改');
  bundle.files.find(file=>file.path==='references/workflow.md')!.text='SKILL-WORKFLOW-642：逐项核对当前真实输入。';
  bundle.files.find(file=>file.path==='references/output.md')!.text='SKILL-OUTPUT-753：结尾完整才通过，否则返回修改意见。';
  bundle.files.find(file=>file.path==='references/gotchas.md')!.text='SKILL-GOTCHAS-864：证据不足时不得判定通过。';
  const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
  await h.dispatch('ai.skills.create@3',{version:3,name:'无关技能',description:'没有选择',instructions:'UNSELECTED-RULE-975',automation:{version:3,capabilities:[]}});
  await h.plan([task('A'),{...task('B',['A']),loop:{version:2,entryId:'A',criteriaSource:'skills',maxRounds:3},agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}},task('C',['B'])]);
  await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed');assert.equal(reviews,2);
  bundle.files.find(file=>file.path==='references/output.md')!.text+=' UPDATED-SKILL-RULE-531：按修订后的技能完成判断。';
  await h.dispatch('ai.skills.saveBundle@1',{version:1,id:skill.id,expectedRevision:skill.revision,...bundle});
  const stale=await h.wait(state=>Object.values(state.run!.tasks).every(task=>!!task.stale));assert.equal(stale.run!.paused,true);
  await h.dispatch('ai.collaboration.rerunAffected@1',{runId:done.run!.id});const rerun=await h.wait(state=>state.run?.state==='completed');assert.equal(reviews,3);assert.equal(Object.values(rerun.run!.loops!)[0]!.round,1);
});

test('a skill-driven loop cannot start without a selected available skill or silently accept a manual condition',async t=>{
  let calls=0;const h=await harness(t,async()=>{calls++;return output('不可调用');});
  const reviewer={...task('B',['A']),agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[]},loop:{version:2 as const,entryId:'A',criteriaSource:'skills' as const,maxRounds:3}};
  await h.plan([task('A'),reviewer]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/选择技能/u);assert.equal(calls,0);
  await h.plan([task('A'),{...reviewer,agentOptions:{version:1,mode:'auto',skillIds:['missing-loop-skill']}}]);await assert.rejects(h.dispatch('ai.collaboration.start@1'),/技能已不可用/u);assert.equal(calls,0);
  await assert.rejects(h.plan([task('A'),{...reviewer,loop:{...reviewer.loop,criteria:'不能继续使用旧手填条件'}} as unknown as CollaborationPlan['tasks'][number]]),/Invalid command payload/u);
});

test('card-run follows descendants and required parents, excluding unrelated incomplete cards', async t => {
  let calls=0;const h=await harness(t,async()=>output('成果'+ ++calls));
  await h.plan([task('A'),task('B',['A','E']),task('C',['B']),{...task('D'),instruction:''},task('E')]);
  const cards=(await h.state()).graph.cards;
  await h.dispatch('ai.collaboration.startFrom@1',{cardId:cards[1]!.id});
  const done=await h.wait(state=>state.run?.state==='completed');
  assert.equal(calls,4);assert.equal(done.graph.cards.length,5);assert.equal(done.run!.graph.cards.length,4);
  assert.equal(done.run!.tasks[cards[3]!.id],undefined);
  assert.deepEqual(done.run!.tasks[cards[1]!.id]!.inputs.map(source=>source.id),[...done.run!.tasks[cards[0]!.id]!.outputs,...done.run!.tasks[cards[4]!.id]!.outputs].map(source=>source.id));
});

test('assistant labels are ordinary connection records and editing them never changes execution bindings', async t=>{
  let release!:()=>void;const h=await harness(t,async()=>{await new Promise<void>(resolve=>{release=resolve;});return output('正文');});
  await h.plan([task('上游'),task('下游',['上游'])]);const before=await h.state();
  const read=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),edge=(await read()).connections[0]!;
  await h.dispatch('connection.setLabel',{id:edge.id,expectedRevision:edge.revision,label:'下一阶段'});assert.equal((await read()).connections[0]!.label,'下一阶段');assert.deepEqual((await h.state()).graph,before.graph);
  await assert.rejects(h.dispatch('connection.setLabel',{id:edge.id,expectedRevision:edge.revision,label:'过期'}),/已变化/u);
  await h.dispatch('history.undo');assert.equal((await read()).connections[0]!.label,undefined);await h.dispatch('history.redo');
  await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);await h.dispatch('connection.setLabel',{id:edge.id,expectedRevision:2,label:''});assert.equal((await h.state()).run!.state,'running');
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));assert.equal((saved.document.namespaces.connections![edge.id] as {label?:string}).label,undefined);
  await h.dispatch('ai.collaboration.control@1',{runId:(await h.state()).run!.id,action:'cancel'});release();
});

test('unknown label schema is preserved and rejects mutation instead of resetting saved text', async t => {
  const h=await harness(t);await h.plan([task('上游'),task('下游',['上游'])]);
  const source=await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
  const saved=await parseProject(await serializeProject(source));saved.document.namespaces.aiCollaboration!.linkLabels={version:999,revision:12,values:{future:'保留'}};
  await h.dispatch('system.document.replace',saved);
  assert.match((await h.state()).error!,/版本/u);
  assert.deepEqual(h.kernel.store.snapshot().document.namespaces.aiCollaboration!.linkLabels,{version:999,revision:12,values:{future:'保留'}});
});

test('an authentication failure cannot publish text or expose the provider key hint', async t => {
  const h=await harness(t,async()=>{throw new Error('模型服务返回 HTTP 401: Authentication Fails, Your api key: rejected-key-hint is invalid');});
  await h.plan([task('上游'),task('下游',['上游'])]);await h.dispatch('ai.collaboration.start@1');
  const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(task=>task.status==='failed'));
  const result=failed.run!.tasks[failed.graph.cards[0]!.id]!;assert.match(result.error!,/HTTP 401/u);assert.doesNotMatch(result.error!,/rejected-key-hint/u);
  assert.equal(result.outputs.length,0);assert.equal(failed.run!.tasks[failed.graph.cards[1]!.id]!.status,'waiting');
});

test('manual checkpoint withholds downstream until the edited ordinary text node is explicitly published', async t => {
  let calls = 0; const h = await harness(t, async () => output('成果' + ++calls));
  await h.plan([{ ...task('大纲'), autoPublish: false }, task('卷纲', ['大纲'])]); await h.dispatch('ai.collaboration.start@1');
  const review = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'review'));
  const first = review.run!.tasks[review.graph.cards[0]!.id]!; assert.equal(calls, 1);
  await h.dispatch('content.applyDelta', { nodeId: first.outputs[0]!.id, start: 0, deleteCount: first.outputs[0]!.length, insert: '用户修改后的成果', expectedRevision: first.outputs[0]!.revision });
  await h.dispatch('ai.collaboration.publish@1', { runId: review.run!.id, cardId: first.cardId, attempt: first.attempt });
  const done = await h.wait(s => s.run?.state === 'completed'); assert.equal(calls, 2);
  assert.ok(done.run!.tasks[done.graph.cards[1]!.id]!.inputs[0]!.revision > first.outputs[0]!.revision);
});

test('a changed source rejects late generation and a retry gets a new attempt and current revision', async t => {
  let release!: () => void, calls = 0;
  const h = await harness(t, async () => { calls++; if (calls === 1) await new Promise<void>(r => { release = r; }); return output('基于输入的成果'); });
  const node = await h.dispatch<{ id: string }>('node.create', { title: '输入', body: '原要求' });
  await h.plan([{ ...task('写作'), inputNodeIds: [node.id] }]); await h.dispatch('ai.collaboration.start@1'); await h.wait(() => !!release);
  await h.dispatch('content.applyDelta', { nodeId: node.id, start: 0, deleteCount: 3, insert: '新要求', expectedRevision: 1 }); release();
  const failed = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'failed')); const first = Object.values(failed.run!.tasks)[0]!;
  assert.match(first.error!, /修订已变化|成果已过期/u); assert.equal(first.outputs.length, 0);
  await h.dispatch('ai.collaboration.retry@1', { runId: failed.run!.id, cardId: first.cardId });
  const done = await h.wait(s => s.run?.state === 'completed'); assert.notEqual(Object.values(done.run!.tasks)[0]!.attempt, first.attempt); assert.equal(calls, 2);
});

test('cancel aborts admission and ignores a provider result even if the provider ignores cancellation', async t => {
  let release!: () => void; let signal: AbortSignal | undefined, calls = 0;
  const h = await harness(t, async (_input, s) => { signal = s; calls++; await new Promise<void>(r => { release = r; }); return output('迟到结果'); });
  await h.plan([task('大纲'), task('正文', ['大纲'])]); await h.dispatch('ai.collaboration.start@1'); await h.wait(() => !!release);
  await h.dispatch('ai.collaboration.control@1', { runId: (await h.state()).run!.id, action: 'cancel' }); assert.ok(signal?.aborted); release();
  await new Promise(r => setTimeout(r, 30)); assert.equal(calls, 1); assert.equal((await h.state()).run!.state, 'cancelled');
  assert.ok(Object.values((await h.state()).run!.tasks).every(t => !t.outputs.length));
});

test('pause stages the current candidate without publishing; resume publishes and admits downstream exactly once', async t => {
  let release!: () => void, calls = 0;
  const h = await harness(t, async () => { if (++calls === 1) await new Promise<void>(r => { release = r; }); return output('成果'); });
  await h.plan([task('上游'), task('下游', ['上游'])]); await h.dispatch('ai.collaboration.start@1'); await h.wait(() => !!release);
  const runId = (await h.state()).run!.id; await h.dispatch('ai.collaboration.control@1', { runId, action: 'pause' }); release();
  await h.wait(s => Object.values(s.run!.tasks).some(t => !!t.delivery)); assert.equal(calls, 1);
  await h.dispatch('ai.collaboration.control@1', { runId, action: 'resume' }); await h.wait(s => s.run?.state === 'completed'); assert.equal(calls, 2);
});

test('cycles, missing inputs and oversized input cannot dispatch generation', async t => {
  let calls = 0; const h = await harness(t, async () => { calls++; return output('错误'); });
  await assert.rejects(h.plan([task('A',['B']), task('B',['A'])]), /循环/u);
  await assert.rejects(h.plan([{ ...task('A'), inputNodeIds: ['missing'] }]), /输入文字节点/u);
  const node = await h.dispatch<{ id: string }>('node.create', { title: '超长输入', body: '甲'.repeat(50000) });
  await h.plan([{ ...task('A'), inputNodeIds: [node.id] }]); await h.dispatch('ai.collaboration.start@1');
  const failed = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'failed')); assert.match(Object.values(failed.run!.tasks)[0]!.error!, /预算/u); assert.equal(calls, 0);
});

test('truncated results never publish to a downstream task', async t => {
  const h = await harness(t, async () => ({ ...output('未完整返回'), finishReason: 'length' }));
  await h.plan([task('上游'), task('下游',['上游'])]); await h.dispatch('ai.collaboration.start@1');
  const failed = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'failed')); assert.match(Object.values(failed.run!.tasks)[0]!.error!, /未完整结束/u);
  assert.equal(Object.values(failed.run!.tasks)[1]!.status, 'waiting');
});

test('reported input tokens permit one larger output retry for the exact unchanged request',async t=>{
  for(const estimated of [false,true]){
    const requests:AIGenerateRequest[]=[];
    const h=await harness(t,async request=>{requests.push(request);return requests.length===1?{...output('尚未完整'),finishReason:'length',usage:{inputTokens:4000,inputEstimated:estimated,outputTokens:1000}}:output('完整成果');},false,11000);
    const node=await h.dispatch<{id:string}>('node.create',{title:'完整资料',body:'资料'.repeat(3400)});await h.plan([{...task('写作'),inputNodeIds:[node.id]}]);await h.dispatch('ai.collaboration.start@1');
    const end=await h.wait(state=>Object.values(state.run?.tasks??{}).some(task=>['failed','published'].includes(task.status)));
    const taskState=Object.values(end.run!.tasks)[0]!;
    if(estimated){assert.equal(requests.length,1);assert.equal(taskState.status,'failed');assert.match(taskState.error!,/length/u);}
    else{assert.equal(requests.length,2,taskState.error);assert.equal(taskState.status,'published');assert.deepEqual(requests[0]!.messages,requests[1]!.messages);assert(requests[1]!.maxOutputTokens>requests[0]!.maxOutputTokens);assert(4000+requests[1]!.maxOutputTokens+512<=11000);}
  }
});

test('malformed multi-output replies fail without creating nodes, and a new scheme starts without the previous completed badge', async t => {
  let malformed = true;
  const h = await harness(t, async () => output(malformed ? '{"outputs":[{"body":"只有一份"}]}' : '正确成果'));
  const card = task('多成果'); card.outputTitles = ['一','二'];
  await h.plan([card,task('后续',['多成果'])]); const before = (await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length;
  await h.dispatch('ai.collaboration.start@1'); const failed = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'failed'));
  assert.match(Object.values(failed.run!.tasks)[0]!.error!, /多成果数量/u); assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length,before);
  await h.dispatch('ai.collaboration.control@1',{runId:failed.run!.id,action:'cancel'}); malformed = false;
  await h.plan([task('单成果')]); await h.dispatch('ai.collaboration.start@1'); await h.wait(s=>s.run?.state==='completed');
  await h.plan([task('新方案')]); assert.equal((await h.state()).run,undefined);
});

test('plugin hot disable cancels work; re-enable recovers paused and never silently sends another model call', async t => {
  let release!: () => void, calls = 0;
  const h = await harness(t, async () => { calls++; await new Promise<void>(r => { release = r; }); return output('已中断'); });
  await h.plan([task('A')]); await h.dispatch('ai.collaboration.start@1'); await h.wait(() => !!release);
  await h.kernel.plugins.stop('ai-assistant'); assert.equal(h.kernel.resources.count('ai-assistant'), 0); release();
  await h.kernel.plugins.start('ai-assistant'); const recovered = await h.wait(s => s.run?.paused === true);
  assert.equal(Object.values(recovered.run!.tasks)[0]!.status, 'failed'); assert.equal(calls, 1);
});

test('a persistence admission failure rolls back every output and records failure without repeating generation', async t => {
  let calls = 0; const h = await harness(t, async () => { calls++; return output('完整成果'); });
  await h.plan([task('A'), task('B',['A'])]);
  let rejected = false; const before = (await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length;
  h.kernel.transactions.setPersistenceSink(record => { if (!rejected && record.label === '生成并登记协作文字成果') { rejected = true; throw new Error('模拟持久化拒绝'); } });
  await h.dispatch('ai.collaboration.start@1'); const failed = await h.wait(s => Object.values(s.run?.tasks ?? {}).some(t => t.status === 'failed'));
  assert.equal(rejected, true); assert.equal(calls, 1); assert.match(Object.values(failed.run!.tasks)[0]!.error!, /持久化拒绝/u);
  assert.equal((await h.kernel.capabilities.request<unknown[]>('content.summaries@1')).length, before);
});

test('card and floating assistant share session skills, and a collaboration task excludes simultaneous chat', async t => {
  let release!: () => void; const h = await harness(t, async request => { assert.match(JSON.stringify(request.messages), /明确用户问的对象/u); await new Promise<void>(r => { release = r; }); return output('查证成果'); });
  await h.plan([{ ...task('查证员'), agentOptions: { version: 1, mode: 'fast', skillIds: ['evidence-review'] } }]);
  let card = (await h.state()).graph.cards[0]!;
  await h.dispatch('ai.assistant.openSession', { sessionId: card.sessionId });
  const ai = await h.kernel.router.ask<{ assistants: Array<{ id: string; sessionId: string; agentOptions: unknown }> }>('ai.state', undefined, 'core.test');
  const assistant = ai.assistants.find(a => a.sessionId === card.sessionId)!; assert.deepEqual(assistant.agentOptions, card.agentOptions);
  await h.dispatch('ai.agent.options.update@1', { assistantId: assistant.id, version: 1, mode: 'deep', skillIds: ['evidence-review'] });
  await h.wait(s => s.graph.cards[0]?.agentOptions.mode === 'deep'); card = (await h.state()).graph.cards[0]!;
  await h.dispatch('ai.collaboration.start@1'); await h.wait(() => !!release);
  try { await assert.rejects(h.dispatch('ai.context.prepare', { sessionId: card.sessionId, assistantId: assistant.id, prompt: '你好', operation: 'general' }), /正在执行协作任务/u); }
  finally { release(); }
  await h.wait(s => s.run?.state === 'completed');
});

test('an explicitly selected existing memory card is read by range; unrelated memory stays outside the task', async t => {
  const requests: AIGenerateRequest[] = []; const h = await harness(t, async request => { requests.push(request); return output('成果'); });
  const first = { ...task('历史项目'), instruction: '明确约束：主角不能使用魔法。' };
  await h.plan([first]); await h.dispatch('ai.collaboration.start@1'); const done = await h.wait(s => s.run?.state === 'completed');
  await h.dispatch('ai.session.save', { sessionId: done.graph.cards[0]!.sessionId });
  let sourceId: string | undefined;
  for (let i = 0; i < 500; i++) { const memory = await h.kernel.router.ask<AIMemoryCatalogSnapshot>('ai.memoryCatalog', undefined, 'core.test'); sourceId = memory.entries.find(e => e.memory.sessionId === done.graph.cards[0]!.sessionId)?.memory.sourceId; if (sourceId) break; await new Promise(r => setTimeout(r,10)); }
  assert.ok(sourceId, '保存后的现有记忆卡必须存在');
  await h.plan([{ ...task('无参考') }]); await h.dispatch('ai.collaboration.start@1'); await h.wait(s => s.run?.state === 'completed');
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /主角不能使用魔法/u);
  await h.plan([{ ...task('章纲'), memorySourceIds: [sourceId] }]); await h.dispatch('ai.collaboration.start@1'); await h.wait(s => s.run?.state === 'completed');
  assert.match(JSON.stringify(requests.at(-1)), /主角不能使用魔法/u);
});

test('manager tools require the selected manager skill, honor discussion scope and commit an executable scheme', async t => {
  const h = await harness(t);
  const context = { capabilities: h.kernel.capabilities, store: { readNamespace: () => ({}) },
    commands: { dispatch: h.dispatch }, queries: { ask: (type: string,payload:unknown) => h.kernel.router.ask(type, payload, 'core.test') }, signals: { emit() {} } } as unknown as PluginContext;
  const p: AIPreparedContext = { id: 'manager', sessionId: 'manager', prompt: '在画布上建立助手协作方案，先不运行', operation: 'canvas-control', sources: [], totalCharacters: 0, estimatedTokens: 0, createdAt: 1, expiresAt: Date.now()+60000 };
  const call = { id: 'manager:1', name: 'plan_collaboration', arguments: JSON.stringify({ version: 1, expectedRevision: 0, concurrency: 2, tasks: [task('大纲'),task('卷纲',['大纲'])] }) };
  await assert.rejects(executeCollaborationTool(context,p,call,new AbortController().signal), /未启用/u);
  p.agentOptions = { version: 1, mode: 'auto', skillIds: ['collaboration-manager'] };
  p.sessionId=await assistantTools(h.kernel);
  await assert.rejects(executeCollaborationTool(context,{ ...p, prompt: '只讨论协作方案，不要修改画布', operation: 'general' },call,new AbortController().signal), /讨论/u);
  const result = await executeCollaborationTool(context,p,call,new AbortController().signal); assert.match(result.content, /大纲/u);
  assert.equal((await h.state()).graph.cards.length, 2); assert.equal((await h.state()).run, undefined);
  const request = await prepareAgentSkills(context,p,{ messages: [{role:'user',content:p.prompt}],temperature:0,maxOutputTokens:1000 },false,new AbortController().signal);
  const finished = await runReadOnlyAgent(context,p,request,undefined,async () => output('经理计划说明'),async () => ({messages:[],executed:0}),new AbortController().signal);
  assert.equal(finished.result.text,'经理计划说明');
});

test('manager creates ordinary input text, configures reusable roles and edits one role without replacing sessions', async t => {
  const h=await harness(t),context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  const p:AIPreparedContext={id:'manager-edit',sessionId:'manager',prompt:'把我的写作要求建成输入节点，配置大纲和正文角色，先配置，不运行。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  p.sessionId=await assistantTools(h.kernel);
  const call=async(name:string,input:unknown,prepared=p)=>JSON.parse((await executeCollaborationTool(context,prepared,{id:'call:'+name,name,arguments:JSON.stringify(input)},new AbortController().signal)).content).result;
  const created=await call('create_collaboration_inputs',{nodes:[{title:'创作要求',body:'两卷，每卷两章，每篇正文至少2100汉字。'}]});
  const repeated=await call('create_collaboration_inputs',{nodes:[{title:'创作要求',body:'两卷，每卷两章，每篇正文至少2100汉字。'}]});assert.deepEqual(repeated,created);
  await call('plan_collaboration',{version:1,expectedRevision:0,concurrency:2,tasks:[{...task('大纲'),inputNodeIds:[created.sources[0].id]},{...task('正文',['大纲']),sequence:{version:1},outputTitles:['第一章','第二章'],inputNodeIds:[created.sources[0].id]}]});
  const before=await h.state(),card=before.graph.cards[1]!;
  await call('update_collaboration_task',{expectedRevision:before.graph.revision,cardId:card.id,changes:{name:'正文作者',instruction:'只展开当前章，至少2100汉字。'}});
  const after=await h.state();assert.equal(after.graph.cards[1]!.sessionId,card.sessionId);assert.equal(after.graph.cards[1]!.id,card.id);assert.equal(after.graph.cards[1]!.name,'正文作者');
  await assert.rejects(call('update_collaboration_task',{expectedRevision:before.graph.revision,cardId:card.id,changes:{name:'过期'}}),/已变化/u);
  await assert.rejects(call('control_collaboration',{action:'start'}),/不运行/u);assert.equal((await h.state()).run,undefined);
  const source=created.sources[0],read=await call('read_collaboration_content',{sourceId:source.id,expectedRevision:source.revision,start:0,length:12});assert.equal(read.text,'两卷，每卷两章，每篇正文');
  await assert.rejects(call('read_collaboration_content',{sourceId:source.id,expectedRevision:999,start:0,length:12}),/修订已变化/u);
  const unrelated=await h.dispatch<{id:string}>('node.create',{title:'无关资料',body:'不应读取'});
  await assert.rejects(call('read_collaboration_content',{sourceId:unrelated.id,expectedRevision:1,start:0,length:6}),/明确绑定/u);
  for(const prompt of ['先不写入，只讨论完整协作方案。','为什么需要经理角色？'])await assert.rejects(call('create_collaboration_inputs',{nodes:[{title:'不应出现',body:'测试'}]},{...p,id:'read-only',prompt}),/讨论|只读/u);
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);
  assert.equal((await h.state()).graph.cards[1]!.name,'正文作者');assert.equal((await h.state()).graph.cards[1]!.sessionId,card.sessionId);
});

test('manager receives actionable per-item mapping errors and can correct arguments without creating partial roles', async t=>{
  const h=await harness(t),context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  const p:AIPreparedContext={id:'manager-mapping',sessionId:'manager',prompt:'建立卷纲和章纲两个复用角色。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  p.sessionId=await assistantTools(h.kernel);
  const tasks=[{...task('volumes'),sequence:{version:1 as const},outputTitles:['一卷','二卷']},{...task('chapters',['volumes']),outputTitles:['一章','二章','三章','四章'],sequence:{version:1 as const,inputs:[{upstreamId:'volumes',outputIndexes:[[0]]},{upstreamId:'volumes',outputIndexes:[[0]]},{upstreamId:'volumes',outputIndexes:[[1]]},{upstreamId:'volumes',outputIndexes:[[1]]}]}}];
  const call=()=>executeCollaborationTool(context,p,{id:'plan',name:'plan_collaboration',arguments:JSON.stringify({version:1,expectedRevision:0,concurrency:2,tasks})},new AbortController().signal);
  await assert.rejects(call(),/重复了upstreamId[\s\S]*需要4个数组/u);assert.equal((await h.state()).graph.cards.length,0);
  tasks[1]!.sequence.inputs=[{upstreamId:'volumes',outputIndexes:[[0],[0],[1],[1]]}];await call();assert.equal((await h.state()).graph.cards.length,2);
});

test('manager pages execution receipts with their roles while retaining a complete status summary',async t=>{
  const h=await harness(t),context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  await h.plan(Array.from({length:6},(_,index)=>task('角色'+index)));await h.dispatch('ai.collaboration.start@1');await h.wait(state=>state.run?.state==='completed');
  const p:AIPreparedContext={id:'manager-page',sessionId:'manager',prompt:'查看完整流程进度',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  p.sessionId=await assistantTools(h.kernel);
  const seen:string[]=[];let cursor:number|undefined=0;
  while(cursor!==undefined){const result:{graph:{cards:Array<{id:string}>};run:{tasksScope:string;summary:{published:number};tasks:Record<string,unknown>};nextCursor?:number}=JSON.parse((await executeCollaborationTool(context,p,{id:'page',name:'read_collaboration',arguments:JSON.stringify({cursor})},new AbortController().signal)).content).result;
    assert.equal(result.run.tasksScope,'page');assert.equal(result.run.summary.published,6);assert.equal(Object.keys(result.run.tasks).length,2);assert.deepEqual(Object.keys(result.run.tasks),result.graph.cards.map((card:{id:string})=>card.id));seen.push(...Object.keys(result.run.tasks));cursor=result.nextCursor;
  }
  assert.equal(new Set(seen).size,6);
});

test('manager can diagnose and revise a failed item, retaining finished sequence results and bounded retries', async t=>{
  let calls=0;
  const h=await harness(t,async request=>{calls++;if(calls===2)throw new Error('候选任务不明确');assert(!JSON.stringify(request).includes('降低检查'));return output('正式成果'+calls);});
  const context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities} as unknown as PluginContext;
  const p:AIPreparedContext={id:'manager-retry',sessionId:'manager',prompt:'处理失败任务，保留已完成文字，修订任务要求后继续执行。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  p.sessionId=await assistantTools(h.kernel);
  const call=async(name:string,input:unknown)=>JSON.parse((await executeCollaborationTool(context,p,{id:'call:'+name,name,arguments:JSON.stringify(input)},new AbortController().signal)).content).result;
  await h.plan([{...task('正文'),sequence:{version:1},outputTitles:['甲','乙']}]);await call('control_collaboration',{action:'start'});
  const failed=await h.wait(state=>Object.values(state.run!.tasks).some(task=>task.status==='failed')),card=failed.graph.cards[0]!,prior=failed.run!.tasks[card.id]!;
  const read=await call('read_collaboration',{});assert.match(read.run.tasks[card.id].error,/不明确/u);
  await assert.rejects(call('control_collaboration',{action:'retry',cardId:card.id,attempt:prior.attempt,instruction:'明确当前项要求'}),/缺少 runId/u);
  assert.equal((await h.state()).run!.tasks[card.id]!.attempt,prior.attempt);
  await assert.rejects(call('control_collaboration',{action:'retry',runId:failed.run!.id,cardId:card.id,attempt:'old',instruction:'明确当前项要求'}),/尝试已失效/u);
  await call('control_collaboration',{action:'retry',runId:failed.run!.id,cardId:card.id,attempt:prior.attempt,instruction:'明确当前项要求，保持上一项正式成果。'});
  const done=await h.wait(state=>state.run?.state==='completed');assert.equal(calls,3);assert.deepEqual(done.run!.tasks[card.id]!.outputs[0],prior.outputs[0]);assert.equal(done.graph.cards[0]!.instruction,'明确当前项要求，保持上一项正式成果。');
  assert.equal(Object.hasOwn(done.run!.tasks[card.id]!,'retryContext'),false);
  const restored=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',restored);assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
  await assert.rejects(call('control_collaboration',{action:'retry',runId:failed.run!.id,cardId:card.id}),/已重试两次/u);
});

test('manager returns the actual background submission receipt without polling or another model call', async t=>{
  const h=await harness(t),context={commands:{dispatch:h.dispatch},queries:{ask:(type:string,payload:unknown)=>h.kernel.router.ask(type,payload,'core.test')},capabilities:h.kernel.capabilities,signals:{emit(){}}} as unknown as PluginContext;
  await h.plan([task('大纲'),task('卷纲',['大纲'])]);
  const p:AIPreparedContext={id:'manager-submit',sessionId:'manager',prompt:'启动完整协作流程，交给后台执行。',operation:'general',agentOptions:{version:1,mode:'auto',skillIds:['collaboration-manager']},sources:[],totalCharacters:0,estimatedTokens:0,createdAt:Date.now(),expiresAt:Date.now()+60000};
  p.sessionId=await assistantTools(h.kernel);
  const request=await prepareAgentSkills(context,p,{messages:[{role:'user',content:p.prompt}],temperature:0,maxOutputTokens:1000},true,new AbortController().signal);
  const first={...output(''),toolCalls:[{id:'start',name:'control_collaboration',arguments:'{"action":"start"}'}]};
  const done=await runReadOnlyAgent(context,p,request,first,async()=>{assert.fail('启动成功后不应继续付费轮询');},async()=>{assert.fail('不应读取记忆');},new AbortController().signal);
  assert.match(done.result.text,/已提交后台协作执行/u);assert.match(done.result.text,new RegExp((await h.state()).run!.id));assert.equal(done.result.toolCalls,undefined);
  await h.wait(state=>state.run?.state==='completed');
});

test('ordinary connection gestures bind text inputs and existing output nodes; stale destinations never overwrite edits',async t=>{
  let release!:()=>void;const h=await harness(t,async request=>{assert.match(JSON.stringify(request.messages),/输入事实/u);await new Promise<void>(r=>{release=r;});return output('写入结果');});
  const source=await h.dispatch<{id:string}>('node.create',{title:'资料',body:'输入事实'}),dest=await h.dispatch<{id:string}>('node.create',{title:'正文',body:'保留的旧稿'});
  await h.plan([task('写作')]);const card=(await h.state()).graph.cards[0]!;
  await h.dispatch('connection.create',{from:{nodeId:source.id,side:'right'},to:{nodeId:card.id,kind:'assistant',side:'left'}});
  await h.dispatch('connection.create',{from:{nodeId:card.id,kind:'assistant',side:'right'},to:{nodeId:dest.id,side:'left'}});
  const bound=(await h.state()).graph.cards[0]!;assert.deepEqual(bound.inputNodeIds,[source.id]);assert.deepEqual(bound.outputNodeIds,[dest.id]);
  await h.dispatch('ai.collaboration.start@1');await h.wait(()=>!!release);
  await h.dispatch('content.applyDelta',{nodeId:dest.id,start:0,deleteCount:0,insert:'用户修改',expectedRevision:1});release();
  const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));assert.match(Object.values(failed.run!.tasks)[0]!.error!,/修订已变化|成果已过期/u);
  const text=await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:dest.id,start:0,length:100});assert.equal(text.text,'用户修改保留的旧稿');
});

test('selection delete removes an assistant and its binding in one undo, keeping its session and text nodes',async t=>{
  const h=await harness(t);await h.plan([task('上游'),task('下游',['上游'])]);const before=await h.state(),card=before.graph.cards[0]!;
  await h.dispatch('selection.set',{ids:[card.id]});await h.dispatch('selection.delete');
  assert.equal((await h.state()).graph.cards.length,1);assert.deepEqual((await h.state()).graph.cards[0]!.upstreamIds,[]);
  assert.ok(h.kernel.store.snapshot().document.namespaces.aiSessions?.[card.sessionId]);
  await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph.cards,before.graph.cards);
  await h.dispatch('ai.assistant.openSession',{sessionId:card.sessionId});
  const ai=await h.kernel.router.ask<{assistants:Array<{id:string;sessionId:string}>}>('ai.state',undefined,'core.test');
  await h.dispatch('ai.assistant.rename@1',{assistantId:ai.assistants.find(a=>a.sessionId===card.sessionId)!.id,name:'新的共享名称'});
  assert.equal((await h.state()).graph.cards[0]!.name,'新的共享名称');assert.equal((h.kernel.store.snapshot().document.namespaces.aiSessions![card.sessionId] as {title:string}).title,'新的共享名称');
});

test('explicit output binding writes into the same text node, publishes it and undoes as one result',async t=>{
  const h=await harness(t,async()=>output('新成果'));const text=await h.dispatch<{id:string}>('node.create',{title:'稿件',body:'原稿'});
  await h.plan([{...task('编辑'),autoPublish:false,inputNodeIds:[text.id]}]);const card=(await h.state()).graph.cards[0]!;
  await h.dispatch('connection.create',{from:{nodeId:card.id,kind:'assistant',side:'right'},to:{nodeId:text.id,side:'left'}});
  await h.dispatch('ai.collaboration.start@1');const review=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='review'));
  const result=review.run!.tasks[card.id]!;assert.equal(result.outputs[0]!.id,text.id);
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:text.id,start:0,length:100})).text,'新成果');
  await h.dispatch('ai.collaboration.publish@1',{runId:review.run!.id,cardId:card.id,attempt:result.attempt});assert.equal((await h.state()).run!.state,'completed');
  await h.dispatch('history.undo');await h.dispatch('history.undo');assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:text.id,start:0,length:100})).text,'原稿');
});

test('old role templates appear in the single skills library and migrated and custom skills survive personal serialization',async t=>{
  const h=await harness(t);const assistant=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');
  const legacy=await h.dispatch<{id:string}>('ai.promptTemplate.save',{name:'小说润色角色',systemInstruction:'保留人物性格。',userInstruction:'修正语病。'});
  await h.dispatch('ai.assistant.setPromptTemplate',{assistantId:assistant.assistantId,resourceId:legacy.id});await h.dispatch('ai.skills.mergePrompts@1');
  const catalog=await h.kernel.capabilities.request<{skills:Array<{id:string;name:string;revision:number}>}>('ai.skills.catalog@1');
  const migrated=catalog.skills.find(s=>s.name==='小说润色角色');assert.ok(migrated);
  const read=await readAISkillDetails({capabilities:h.kernel.capabilities} as unknown as PluginContext,{...catalog.skills.find(s=>s.id===migrated.id)!,version:1,provider:'ai-assistant',description:'迁移规则'},new AbortController().signal);assert.match(read.instructions!,/保留人物性格/u);
  const custom=await h.dispatch<{id:string}>('ai.skills.create@1',{name:'新闻稿角色',instructions:'先核对事实，再撰写新闻稿。'});
  const records=h.kernel.store.snapshot().workspace.namespaces.aiSkillPackages!;
  const restored=parsePersonalSkillPackages(JSON.stringify({version:1,records}));assert.equal((restored[custom.id] as {name:string}).name,'新闻稿角色');
  assert((restored[migrated.id] as {files:Array<{text:string}>}).files.some(file=>file.text.includes('保留人物性格')));
});

test('generated results enter the canvas command and produce normal editable junction-bearing connections',async t=>{
  const h=await harness(t);await h.plan([task('大纲'),task('卷纲',['大纲'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed');
  const raw=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1'),before=await raw();
  assert(before.connections.length>3);assert.deepEqual(await h.kernel.capabilities.request('connections.displayGraph@1'),before);
  assert.deepEqual(await h.kernel.capabilities.requestAll('connections.projection@1'),[]);
  const log=await h.kernel.router.ask<import('../src/protocols/operation-log.ts').OperationLogSnapshot>('system.operationLog@1',undefined,'core.test');
  assert(log.entries.some(entry=>entry.owner==='canvas-control'&&entry.code==='canvasControl.execute@1'&&entry.kind==='transaction'&&entry.status==='applied'));
  const edge=before.connections.find(edge=>edge.from.nodeId===done.graph.cards[0]!.id&&edge.to.nodeId===done.run!.tasks[done.graph.cards[0]!.id]!.outputs[0]!.id)!;
  const point=await h.dispatch<{id:string}>('connection.addJunction',{x:460,y:330,connections:[{id:edge.id,revision:edge.revision}]});
  let graph=await raw();assert.equal(graph.junctions.length,1);assert.equal(graph.connections.length,before.connections.length+1);assert.deepEqual((await h.state()).graph,done.graph);
  await h.dispatch('connection.moveJunction',{id:point.id,x:500,y:410,expectedRevision:1});assert.equal((await raw()).junctions[0]!.x,500);
  const branch=(await raw()).connections.find(item=>item.id===edge.id)!;await h.dispatch('connection.setLabel',{id:branch.id,expectedRevision:branch.revision,label:'整理后的大纲'});
  graph=await raw();await h.dispatch('connection.resizeLabel',{id:branch.id,expectedRevision:graph.connections.find(item=>item.id===edge.id)!.revision,width:250,height:85});
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')));await h.dispatch('system.document.replace',saved);
  assert.equal((await raw()).connections.find(item=>item.id===edge.id)!.labelWidth,250);assert.equal((await raw()).junctions[0]!.x,500);
  await h.dispatch('selection.set',{ids:[point.id]});await h.dispatch('selection.delete');assert.equal((await raw()).junctions.length,0);assert.equal((await raw()).connections.length,before.connections.length);
  await h.dispatch('history.undo');assert.equal((await raw()).junctions.length,1);await h.dispatch('history.redo');assert.equal((await raw()).junctions.length,0);
});

test('solid assistant tasks carry upstream results while their visible text source links are dashed',async t=>{
  const requests:AIGenerateRequest[]=[];const h=await harness(t,async request=>{requests.push(request);return output(requests.length===1?JSON.stringify({outputs:[{body:'主要故事大纲'},{body:'背景事实'},{body:'武器限制'}]}):'卷纲内容');});
  await h.plan([{...task('设计'),outputTitles:['大纲','背景','武器']},{...task('卷纲',['设计']),insertion:{version:1,nodeIds:[],upstreamIds:[],outputs:[{upstreamId:'设计',indexes:[1,2]}]}}]);
  await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed'),parent=done.run!.tasks[done.graph.cards[0]!.id]!,child=done.run!.tasks[done.graph.cards[1]!.id]!;
  assert.deepEqual(child.inputs.map(source=>source.relation),['flow','flow','flow']);
  const wire=JSON.parse(requests[1]!.messages.find(message=>message.content.startsWith('输入文字及可选记忆参考'))!.content.split('\n').slice(1).join('\n'));assert.deepEqual(wire.map((item:{source:{relation:string}})=>item.source.relation),['flow','flow','flow']);
  const graph=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
  for(const source of parent.outputs){const input=graph.connections.find(edge=>edge.from.nodeId===source.id&&edge.to.nodeId===child.cardId)!;assert.equal(input.titleRoute,true);}
  assert.equal(graph.connections.find(edge=>edge.from.nodeId===parent.cardId&&edge.to.nodeId===child.cardId)!.titleRoute,false);
});

test('ordinary dashed connection creation and style edits update the assistant binding in the same undoable action',async t=>{
  const h=await harness(t),node=await h.dispatch<{id:string}>('node.create',{title:'人物设定',body:'人物资料'});await h.plan([task('卷纲')]);const card=(await h.state()).graph.cards[0]!;
  const edge=await h.dispatch<{id:string}>('connection.create',{from:{nodeId:node.id,side:'title'},to:{nodeId:card.id,kind:'assistant',side:'title'},titleRoute:true});
  assert.deepEqual((await h.state()).graph.cards[0]!.insertion!.nodeIds,[node.id]);
  const raw=()=>h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');let record=(await raw()).connections.find(item=>item.id===edge.id)!;
  await h.dispatch('connection.reconnect',{id:record.id,expectedRevision:record.revision,from:{nodeId:node.id,side:'right'},to:{nodeId:card.id,kind:'assistant',side:'left'}});
  assert.deepEqual((await h.state()).graph.cards[0]!.insertion!.nodeIds,[node.id]);assert.equal((await raw()).connections.find(item=>item.id===edge.id)!.titleRoute,true);
  await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph.cards[0]!.insertion!.nodeIds,[node.id]);
  record=(await raw()).connections.find(item=>item.id===edge.id)!;const point=await h.dispatch<{id:string}>('connection.addJunction',{x:400,y:300,connections:[{id:record.id,revision:record.revision}]});assert.equal((await raw()).junctions[0]!.id,point.id);
  await h.dispatch('selection.set',{ids:[edge.id]});await h.dispatch('selection.delete');assert.deepEqual((await h.state()).graph.cards[0]!.inputNodeIds,[]);await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph.cards[0]!.inputNodeIds,[node.id]);
});

test('old projected links are rejected without replacing current sources or published results',async t=>{
  const h=await harness(t);await h.plan([task('上游'),task('下游',['上游'])]);await h.dispatch('ai.collaboration.start@1');const done=await h.wait(state=>state.run?.state==='completed');
  const saved=await parseProject(await serializeProject(await h.kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))),links=collaborationLinks(done.graph,done.run);
  delete saved.document.namespaces.aiCollaboration!.canvasBindings;saved.document.namespaces.connections={};saved.document.namespaces.aiCollaboration!.linkLabels={version:1,revision:2,values:{[links[0]!.id]:'原有文字'},sizes:{[links[0]!.id]:{width:310,height:100}}};
  saved.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion=3;saved.manifest.plugins.find(plugin=>plugin.id==='connections')!.dataVersion=14;
  await assert.rejects(h.dispatch('system.document.replace',saved),/数据迁移/u);
  const raw=await h.kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert.equal(raw.connections.length,links.length);assert.deepEqual((await h.state()).run!.tasks,done.run!.tasks);
});

test('assistant header and body gestures both use ordinary flow endpoints',()=>{
  const card={id:'assistant',kind:'assistant' as const,x:100,y:100,width:300,height:184};
  assert.equal(connectionTargetSide(card,{x:110,y:120}),'left');assert.equal(connectionTargetSide(card,{x:110,y:200}),'left');assert.equal(connectionTargetSide(card,{x:390,y:200}),'right');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {defineManifest} from '../src/plugins/manifest.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {createSkillBundle,createStandardSkillBundle,ensureSkillLayout,updateSkillHeader,updateSkillBody,readSkillHeaderFields,validateSkillLayout,renameSkillResource} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {protectedSkillFiles,skillFileTree} from '../src/plugins/ai-assistant/skill-file-tree.ts';
import {requiredSkillResources} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {readSkillImport,skillExportArtifact} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {validateSkillFiles} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {parseStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {parsePersonalSkillPackages} from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import {parseToolsAccess} from '../src/plugins/ai-assistant/tools-access.ts';
import {assistantTools} from './fixtures/assistant-tools.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../src/protocols/ai.ts';
import type {AISkillDescriptor,AISkillExport} from '../src/protocols/ai-skills.ts';
import type {CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {AIExecutionView} from '../src/protocols/ai-execution.ts';
import type {ProjectSource} from '../src/protocols/files.ts';

async function harness(t:{after(fn:()=>Promise<void>):void},generate:(request:AIGenerateRequest)=>Promise<AIGenerateResult>=async()=>({text:'# 真实成果\n完成当前任务。',provider:'fixture',model:'fixture',finishReason:'stop'})){
 const fixture={manifest:defineManifest('v2-fixture','fixture',{providesCapabilities:['ai.generate@1']}),start(c:import('../src/core/contracts.ts').PluginContext){c.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:generate});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),fixture,createAIAssistantPlugin()]);await kernel.start();
 t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const dispatch=<T=unknown>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
 const ask=<T=unknown>(type:string,payload?:unknown)=>kernel.router.ask<T>(type,payload,'core.test');
 const state=()=>ask<CollaborationState>('ai.collaboration.state@1');
 const wait=async(predicate:(s:CollaborationState)=>boolean)=>{for(let i=0;i<300;i++){const s=await state();if(predicate(s))return s;await new Promise(r=>setTimeout(r,10));}assert.fail(JSON.stringify(await state()));};
 return {kernel,dispatch,ask,state,wait};
}

test('one bundle revision saves all five files atomically and rejects stale, missing and broken local references',async t=>{
 const h=await harness(t),bundle=createSkillBundle('shared-template','通用角色','按任务处理资料。');
 bundle.files.push({path:'assets/icon.bin',text:'AAEC',encoding:'base64'});
 bundle.markdown=bundle.markdown.replace('description:','vendor-extension: [one, two]\ndescription:');
 bundle.markdown=updateSkillHeader(bundle.markdown,{name:'中文名',description:'更新后的用途'});
 assert.deepEqual(parseStandardSkill(bundle.markdown).frontmatter['vendor-extension'],['one','two']);
 const first=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 const exported=()=>h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:first.id,expectedRevision:first.revision});
 const before=await exported();assert.deepEqual(before.files,bundle.files);assert.equal(first.name,'中文名');
 const invalid={...bundle,files:bundle.files.filter(f=>f.path!=='references/output.md')};
 await assert.rejects(h.dispatch('ai.skills.saveBundle@1',{version:1,id:first.id,expectedRevision:first.revision,...invalid}),/输出要求/);
 assert.deepEqual(await exported(),before);
 assert.throws(()=>validateSkillLayout({...bundle,markdown:bundle.markdown+'\n[缺失](assets/missing.txt)'}),/不存在/);
 await h.dispatch('ai.skills.saveBundle@1',{version:1,id:first.id,expectedRevision:first.revision,...bundle});
 await assert.rejects(h.dispatch('ai.skills.saveBundle@1',{version:1,id:first.id,expectedRevision:first.revision,...bundle}),/修订/);
 await h.dispatch('ai.skills.draft.save@1',{key:first.id,draft:{...bundle,markdown:'---\n未完成的元数据'}});
 assert.equal((await h.ask<{markdown:string}>('ai.skills.draft@1',{key:first.id})).markdown,'---\n未完成的元数据');
});

test('legacy prose is retained verbatim as mandatory text and unknown personal formats remain untouched',()=>{
 const legacy='# 原始规则\n必须保留 SENTINEL-482。\n[原附录](references/guide.md)';
 const bundle=ensureSkillLayout({markdown:'---\nname: legacy-test\ndescription: 老技能\ncustom: true\n---\n'+legacy,files:[{path:'references/guide.md',text:'原附录'}]});
 const parsed=parseStandardSkill(bundle.markdown),path=parsed.metadata!['echo8-legacy'];
 assert.equal(bundle.files.find(f=>f.path===path)!.text,legacy);assert.equal(parsed.frontmatter.custom,true);
 assert.deepEqual(ensureSkillLayout(bundle),bundle);
 const moved=renameSkillResource(bundle,'references/guide.md','assets/guide.md');validateSkillLayout(moved);
 assert(moved.files.find(f=>f.path===path)!.text.includes('(assets/guide.md)'));
 assert.throws(()=>parsePersonalSkillPackages('{"version":99,"records":{}}'),/未知/);
 assert.throws(()=>parseToolsAccess('{"version":99,"records":{}}'),/未知/);
 assert.throws(()=>validateSkillLayout({...bundle,files:bundle.files.filter(f=>f.path!==path)}),/必读/);
});

test('standard single-file skills save, execute their complete rules and export without generated method files',async t=>{
 const h=await harness(t),bundle=createStandardSkillBundle('single-standard','单文件技能','按本次任务整理资料');
 bundle.markdown=updateSkillBody(bundle.markdown,'# 规则\n必须保留 SINGLE_FILE_541。');
 assert.deepEqual(bundle.files,[]);validateSkillLayout(bundle);
 const saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 const details=await h.kernel.capabilities.request<import('../src/protocols/ai-skills.ts').AISkillReadContribution>('ai.skills.read@1',{version:1,id:saved.id,expectedRevision:saved.revision});
 assert.deepEqual(requiredSkillResources(details.metadata),[]);assert(details.instructions!.includes('SINGLE_FILE_541'));
 const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:saved.id,expectedRevision:saved.revision});
 assert.deepEqual(exported.files,[]);const artifact=skillExportArtifact([exported]);assert.equal(artifact.filename,'SKILL.md');
 assert.equal(parseStandardSkill(await artifact.blob.text()).instructions,parseStandardSkill(bundle.markdown).instructions);
});

test('standard body and form edits retain vendor metadata and resolve renamed relative references',()=>{
 const bundle=createStandardSkillBundle('relative-skill','参考技能','核对资料');
 bundle.markdown=updateSkillBody(bundle.markdown,'# Rules\nRead [guide](references/deep/guide.md).');
 bundle.markdown=bundle.markdown.replace('description:','vendor-extra: {nested: [one, two]}\ndescription:');
 bundle.files=[{path:'references/deep/guide.md',text:'See [data](../../assets/table.json).\nGuide text.'},{path:'assets/table.json',text:'{"value":1}'},{path:'scripts/check.py',text:'print("kept")'}];
 const renamed=renameSkillResource(bundle,'references/deep/guide.md','references/guide.md');validateSkillLayout(renamed);
 assert(renamed.markdown.includes('(references/guide.md)'));assert(renamed.files.find(f=>f.path==='references/guide.md')!.text.includes('(../assets/table.json)'));
 const edited=updateSkillHeader(renamed.markdown,{name:'新显示名',description:'新用途'}),fields=readSkillHeaderFields(edited)!;
 assert.equal(fields.name,'新显示名');assert.equal(fields.id,'relative-skill');assert(fields.body.includes('Read [guide]'));
 assert.equal(parseStandardSkill(edited).instructions,parseStandardSkill(renamed.markdown).instructions);
 assert.deepEqual(parseStandardSkill(edited).frontmatter['vendor-extra'],{nested:['one','two']});
 assert.deepEqual(skillFileTree(renamed.files).map(n=>n.name),['references','scripts','assets']);
 assert(protectedSkillFiles(bundle).has('SKILL.md'));assert(!protectedSkillFiles(bundle).has('references/deep/guide.md'));
 assert.throws(()=>validateSkillFiles([{path:'assets',text:'file'},{path:'assets/data.json',text:'{}'}]),/文件和目录/);
 assert.throws(()=>validateSkillFiles([{path:'assets/data.json',text:'{}'},{path:'ASSETS',text:'file'}]),/文件和目录/);
});

test('the unified skill template always shows empty standard folders without changing package files',()=>{
 const files:import('../src/protocols/ai-skills.ts').AISkillFile[]=[];
 const tree=skillFileTree(files);assert.deepEqual(tree.map(node=>node.path),['references','scripts','assets']);
 assert(tree.every(node=>!node.file&&node.children.length===0));assert.deepEqual(files,[]);
 const source=[{path:'scripts/check.js',text:'retained'},{path:'assets',text:'an existing root file'}];
 const projected=skillFileTree(source);
 assert.equal(projected.find(node=>node.path==='scripts'&&!node.file)!.children[0]!.file!.text,'retained');
 assert(projected.some(node=>node.path==='assets'&&!node.file));
 assert.equal(projected.find(node=>node.path==='assets'&&node.file)!.file!.text,'an existing root file');
 assert.deepEqual(source,[{path:'scripts/check.js',text:'retained'},{path:'assets',text:'an existing root file'}]);
});

test('personal payload 9 restores standard skills, reads legacy payloads and rejects downgrade or unknown layouts',async t=>{
 const h=await harness(t),bundle=createStandardSkillBundle('persist-standard','标准恢复','保存与恢复');
 const saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 const records=h.kernel.store.snapshot().workspace.namespaces.aiSkillPackages!;
 const restored=parsePersonalSkillPackages(JSON.stringify({version:9,records}));
 assert.deepEqual((restored[saved.id] as {files:unknown}).files,[]);
 assert.throws(()=>parsePersonalSkillPackages(JSON.stringify({version:8,records})),/版本 9/);
 assert.deepEqual(Object.keys(parsePersonalSkillPackages('{"version":8,"records":{}}')),[]);
 assert.throws(()=>ensureSkillLayout({...bundle,markdown:bundle.markdown.replace('echo8-layout: "2"','echo8-layout: "99"')}),/未知/);
});

test('standard import preserves direct instructions, source bytes, nested files and binary assets',async t=>{
 const h=await harness(t),raw='---\nname: plain-standard\ndescription: Read a supplied guide.\nmetadata: {vendor: {nested: true}}\n---\n# Original\nRead [guide](references/guide.md).';
 const source={markdown:raw,files:[{path:'references/guide.md',text:'Full original guide.'},{path:'assets/icon.bin',text:'AAEC',encoding:'base64' as const},{path:'scripts/check.py',text:'print("not executed")'}]};
 const artifact=skillExportArtifact([{filename:'plain-standard',...source}]);
 const imported=await readSkillImport([new File([artifact.blob],artifact.filename)],false);
 const parsed=parseStandardSkill(imported.markdown);assert.equal(parsed.metadata!['echo8-layout'],'2');assert.equal(parsed.instructions,parseStandardSkill(raw).instructions);
 assert(!imported.files.some(file=>file.path==='references/workflow.md'));assert.equal(imported.files.find(file=>file.path===parsed.metadata!['echo8-original'])!.text,raw);
 const saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...imported});
 const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:saved.id,expectedRevision:saved.revision});
 for(const file of source.files)assert.deepEqual(exported.files.find(item=>item.path===file.path),file);
 assert.deepEqual((parseStandardSkill(exported.markdown).frontmatter.metadata as Record<string,unknown>).vendor,{nested:true});
});

test('source-mode standard YAML without Echo-8 fields saves as the versioned standard layout',async t=>{
 const h=await harness(t),saved=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,markdown:'---\nname: no-vendor-layout\ndescription: A standard skill.\n---\nFollow the current task.',files:[]});
 const exported=await h.dispatch<AISkillExport>('ai.skills.export@1',{version:1,id:saved.id,expectedRevision:saved.revision});
 assert.equal(parseStandardSkill(exported.markdown).metadata!['echo8-layout'],'2');assert.deepEqual(exported.files,[]);
});

test('canvas permission is local, per assistant and independent from the skill and exported document',async t=>{
 const h=await harness(t),sessionId=await assistantTools(h.kernel),other=await h.dispatch<{sessionId:string}>('ai.assistant.openNew');
 assert.equal((await h.ask<{enabled:boolean}>('ai.agent.toolsAccess@1',{sessionId})).enabled,true);
 assert.equal((await h.ask<{enabled:boolean}>('ai.agent.toolsAccess@1',{sessionId:other.sessionId})).enabled,false);
 await assert.rejects(h.dispatch('ai.agent.toolsAccess.update@1',{sessionId,enabled:false,expectedRevision:0}),/变化/);
 const source=await h.ask<ProjectSource>('system.project.source');assert(!Object.hasOwn(source.document.namespaces,'aiToolsAccess'));
 assert(!JSON.stringify(source.document.namespaces.aiCollaboration).includes('"enabled"'));
 await assistantTools(h.kernel,sessionId,false);
 await h.kernel.plugins.stop('ai-assistant');await h.kernel.plugins.start('ai-assistant');
 assert.equal((await h.ask<{enabled:boolean}>('ai.agent.toolsAccess@1',{sessionId})).enabled,false);
});

test('real step receipts and native saved outputs distinguish review from completed with tools disabled',async t=>{
 const calls:AIGenerateRequest[]=[];const h=await harness(t,async r=>{calls.push(r);return {text:'# 大纲成果\nCORE-OUTPUT-482 保持输入事实。',provider:'fixture',model:'fixture',finishReason:'stop'};});
 const bundle=createSkillBundle('writer-v2','写作助手','整理大纲');bundle.files.find(f=>f.path==='references/output.md')!.text='必须包含 CORE-OUTPUT-482。';
 bundle.files.find(f=>f.path==='references/examples.md')!.text='UNLOADED-EXAMPLE-592';
 const skill=await h.dispatch<AISkillDescriptor>('ai.skills.saveBundle@1',{version:1,...bundle});
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'writer',name:'写作助手',instruction:'按要求输出大纲',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['任务成果'],autoPublish:false,agentOptions:{version:1,mode:'auto',skillIds:[skill.id]}}]});
 const card=(await h.state()).graph.cards[0]!;await h.dispatch('ai.collaboration.start@1');
 const saved=await h.wait(s=>s.run?.tasks[card.id]?.status==='review'),task=saved.run!.tasks[card.id]!;
 const view=await h.ask<AIExecutionView>('ai.execution.state@1',{sessionId:card.sessionId});
 assert.equal(view.status,'review');assert.equal(view.label,'待交接 · 请点击卡片交接成果');assert(view.steps.some(s=>s.kind==='save'&&s.status==='completed'));
 assert.equal(calls.length,1);assert(JSON.stringify(calls[0]).includes('CORE-OUTPUT-482'));assert(!JSON.stringify(calls[0]).includes('UNLOADED-EXAMPLE-592'));
 assert(view.outputs[0]?.id);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:view.outputs[0]!.id,start:0,length:100})).text,'# 大纲成果\nCORE-OUTPUT-482 保持输入事实。');
 const sequence=view.sequence;
 await h.dispatch('ai.collaboration.step@1',{version:1,runId:saved.run!.id,cardId:card.id,attempt:'wrong-attempt',leaseId:task.lease!.id,sequence:999,kind:'deliver',status:'completed'});
 assert.equal((await h.ask<AIExecutionView>('ai.execution.state@1',{sessionId:card.sessionId})).sequence,sequence);
 await h.dispatch('ai.collaboration.publish@1',{runId:saved.run!.id,cardId:card.id,attempt:task.attempt});
 const done=await h.ask<AIExecutionView>('ai.execution.state@1',{sessionId:card.sessionId});assert.equal(done.label,'已完成 · 成果已交付');assert(done.sequence>sequence);assert.equal(calls.length,1);
});

test('a retry retains old attempt steps and rejects late receipts from that attempt',async t=>{
 let calls=0;const h=await harness(t,async()=>{if(++calls===1)throw new Error('临时连接失败');return {text:'重试后的真实成果',provider:'fixture',model:'fixture',finishReason:'stop'};});
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:[{ref:'retry',name:'普通助手',instruction:'整理当前任务',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}]});
 await h.dispatch('ai.collaboration.start@1');const failed=await h.wait(s=>Object.values(s.run?.tasks??{}).some(t=>t.status==='failed'));
 const card=failed.graph.cards[0]!,old=failed.run!.tasks[card.id]!,key={runId:failed.run!.id,cardId:card.id,attempt:old.attempt};
 const trace=await h.ask<import('../src/protocols/ai-collaboration-execution.ts').CollaborationTracePage>('ai.collaboration.trace@1',key);
 assert(trace.task!.execution!.steps.some(s=>s.kind==='generate'));
 await h.dispatch('ai.collaboration.retry@1',{runId:failed.run!.id,cardId:card.id});await h.wait(s=>s.run?.state==='completed');
 const now=await h.ask<AIExecutionView>('ai.execution.state@1',{sessionId:card.sessionId});
 await h.dispatch('ai.collaboration.step@1',{version:1,...key,leaseId:old.lease!.id,sequence:999,kind:'generate',status:'completed'});
 assert.deepEqual(await h.ask('ai.execution.state@1',{sessionId:card.sessionId}),now);
 const history=await h.ask<import('../src/protocols/ai-collaboration-execution.ts').CollaborationTracePage>('ai.collaboration.trace@1',key);
 assert.deepEqual(history.task!.execution,trace.task!.execution);assert.equal(calls,2);
});

test('assistant link rules auto-select solid task edges and dashed material/display edges without changing ordinary lines',async t=>{
 const h=await harness(t);for(const title of ['输入甲','参考乙','成果一','成果二'])await h.dispatch('node.create',{title,body:'正文'});
 const nodes=await h.kernel.capabilities.request<Array<{id:string;title:string}>>('content.summaries@1'),id=(title:string)=>nodes.find(n=>n.title===title)!.id;
 await h.dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:1,tasks:['one','parent','other'].map(ref=>({ref,name:ref,instruction:'整理资料',upstreamRefs:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[]}}))});
 const [card,parent,other]=(await h.state()).graph.cards,connect=(source:string,reference=false)=>h.dispatch('connection.create',{from:{nodeId:id(source),side:'right'},to:{nodeId:card!.id,kind:'assistant',side:'left'},titleRoute:reference});
 await connect('输入甲');await connect('参考乙',true);for(const title of ['成果一','成果二'])await h.dispatch('connection.create',{from:{nodeId:card!.id,kind:'assistant',side:'right'},to:{nodeId:id(title),side:'left'},titleRoute:false});
 await h.dispatch('connection.create',{from:{nodeId:parent!.id,kind:'assistant',side:'right'},to:{nodeId:card!.id,kind:'assistant',side:'left'},titleRoute:true});
 const history=h.kernel.history.getState().undoCount,revision=(await h.state()).graph.revision;
 await h.dispatch('connection.create',{from:{nodeId:other!.id,kind:'assistant',side:'right'},to:{nodeId:card!.id,kind:'assistant',side:'left'}});assert.equal(h.kernel.history.getState().undoCount,history+1);assert.equal((await h.state()).graph.revision,revision+1);
 assert.deepEqual((await h.state()).graph.cards.find(c=>c.id===card!.id)!.upstreamIds,[parent!.id,other!.id]);
 await h.dispatch('history.undo');assert.deepEqual((await h.state()).graph.cards.find(c=>c.id===card!.id)!.upstreamIds,[parent!.id]);
 await h.dispatch('history.redo');assert.deepEqual((await h.state()).graph.cards.find(c=>c.id===card!.id)!.upstreamIds,[parent!.id,other!.id]);
 const graph=await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionGraphSnapshot>('connections.graph@1');assert.equal(graph.connections.filter(edge=>edge.titleRoute===true).length,4);assert.equal(graph.connections.filter(edge=>edge.titleRoute===false).length,2);
 let taskEdge=graph.connections.find(edge=>edge.from.nodeId===parent!.id&&edge.to.nodeId===card!.id)!;const taskId=taskEdge.id;
 await h.dispatch('connection.reconnect',{id:taskId,expectedRevision:taskEdge.revision,from:taskEdge.from,to:{nodeId:id('成果一'),side:'left'}});
 taskEdge=(await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionGraphSnapshot>('connections.graph@1')).connections.find(edge=>edge.id===taskId)!;assert.equal(taskEdge.titleRoute,true);assert.deepEqual((await h.state()).graph.cards.find(c=>c.id===card!.id)!.upstreamIds,[other!.id]);
 await h.dispatch('connection.reconnect',{id:taskId,expectedRevision:taskEdge.revision,from:taskEdge.from,to:{nodeId:card!.id,kind:'assistant',side:'left'}});
 assert.equal((await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionGraphSnapshot>('connections.graph@1')).connections.find(edge=>edge.id===taskId)!.titleRoute,false);
 await h.dispatch('connection.create',{from:{nodeId:id('输入甲'),side:'right'},to:{nodeId:id('参考乙'),side:'left'},titleRoute:false});const ordinary=(await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionGraphSnapshot>('connections.graph@1')).connections.find(edge=>edge.from.nodeId===id('输入甲')&&edge.to.nodeId===id('参考乙'))!;assert.equal(ordinary.titleRoute,false);assert.equal(ordinary.from.side,'right');
 const assistant=await h.dispatch<{assistantId:string}>('ai.assistant.openSession',{sessionId:card!.sessionId});
 const view=await h.ask<import('../src/protocols/ai-agent.ts').AIAssistantConnections>('ai.agent.connections@1',{assistantId:assistant.assistantId});assert.equal(view.primaryTotal,2);assert.equal(view.referenceTotal,2);assert.equal(view.displayTotal,2);assert.equal(view.outputs.total,2);
 const beforePlan=h.kernel.history.getState().undoCount,proposal=await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionMutationPlan>('connections.createPlan@1',{fromNodeId:id('成果一'),toNodeId:other!.id});
 assert.equal((proposal.patches.find(p=>p.namespace==='connections')!.value as {titleRoute:boolean}).titleRoute,true);assert(proposal.patches.some(p=>p.namespace==='aiCollaboration'));assert.equal(h.kernel.history.getState().undoCount,beforePlan);assert.deepEqual((await h.state()).graph.cards.find(c=>c.id===other!.id)!.inputNodeIds,[]);
 assert.equal((await h.kernel.capabilities.request<import('../src/protocols/connections.ts').ConnectionMutationPlan>('connections.createPlan@1',{fromNodeId:id('输入甲'),toNodeId:card!.id})).patches.length,0);
});

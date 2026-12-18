import { updateCurrentSkill } from './helpers/current-skill-writes.ts';
import { testCapabilities } from './helpers/test-capabilities.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CapabilityRegistry } from '../src/core/capability-registry.ts';
import { type PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { runContentWorkflowTool,runTextWorkflowTool } from '../src/plugins/ai-assistant/agent-content-tools.ts';
import { AIAgentContext,switchAgentToJSON } from '../src/plugins/ai-assistant/agent-context.ts';
import { agentBudget } from '../src/plugins/ai-assistant/agent-mode.ts';
import { runAIAgent } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { LOAD_SKILL_TOOL,prepareAgentSkills } from '../src/plugins/ai-assistant/agent-skills.ts';
import { runReadOnlyAgent } from '../src/plugins/ai-assistant/agent-utility-tools.ts';
import { runLocalAgentTool,runWorkflowTool,workflowTool } from '../src/plugins/ai-assistant/agent-workflow-tools.ts';
import { CANVAS_AGENT_TOOLS,runCanvasAgentLoop } from '../src/plugins/ai-assistant/canvas-agent-tools.ts';
import { collaborationManagerRoute } from '../src/plugins/ai-assistant/collaboration-manager.ts';
import { buildGenerateRequest } from '../src/plugins/ai-assistant/generation-request.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { parsePersonalSkillPackages } from '../src/plugins/ai-assistant/skill-package-persistence.ts';
import { readAISkill,readAISkillCatalog,registerAISkills } from '../src/plugins/ai-assistant/skills-runtime.ts';
import { turnAssembly } from '../src/plugins/ai-assistant/turn-route.ts';
import { buildProviderRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { isAIAgentOptions } from '../src/protocols/ai-agent.ts';
import type { AIAssistantState } from '../src/protocols/ai-assistant-requests.ts';
import type { AISkillDescriptor } from '../src/protocols/ai-skills.ts';
import type { AIGenerateRequest,AIGenerateResult,AIPreparedContext } from '../src/protocols/ai.ts';
import type { CanvasControlState } from '../src/protocols/canvas-control.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { assistantTools } from './fixtures/assistant-tools.ts';

const request: AIGenerateRequest = { messages: [{ role: 'system', content: '应用规则保留' }, { role: 'user', content: '原始要求保留' }],
  tools: [LOAD_SKILL_TOOL], maxOutputTokens: 1000, temperature: 0 };
const prepared = (prompt: string): AIPreparedContext => ({ id: 'main:test', sessionId: 's', prompt, operation: 'general', sources: [],
  totalCharacters: 0, estimatedTokens: 0, createdAt: Date.now(), expiresAt: Date.now() + 60_000 });
const result = (text: string): AIGenerateResult => ({ text, provider: 'fixture', model: 'fixture' });
const tool = (name: string, args: unknown): AIGenerateResult => ({ ...result(''), toolCalls: [{ id: 'call:' + name, name, arguments: JSON.stringify(args) }] });

async function harness(t: { after(fn: () => Promise<void>): void }) {
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createGroupsPlugin(), createConnectionsPlugin(),
    createCanvasControlPlugin(), createAIAssistantPlugin()]);
  await kernel.start();
  t.after(async () => { for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id); });
  const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
  const context = { capabilities: testCapabilities(kernel.capabilities), signals: { emit() {} }, diagnostics: { warn() {} }, commands: { dispatch },
    queries: { ask: (type: string, input: unknown) => kernel.router.ask(type, input, 'core.test') } } as unknown as PluginContext;
  return { kernel, context, dispatch };
}

test('a real skill is discovered as metadata, loaded only when chosen and fed into the next native or JSON model context', async t => {
  const h = await harness(t);
  for (const native of [true, false]) {
    const p = prepared('核对以前确认过的约束，暂不修改画布');
    const initial = await prepareAgentSkills(h.context, p, request, native, new AbortController().signal);
    assert.match(JSON.stringify(initial.messages), /evidence-review/u);
    assert.doesNotMatch(JSON.stringify(initial.messages), /明确用户问的对象、主题、时间和范围/u);
    let calls = 0;
    const first = native ? tool('load_skill', { id: 'evidence-review' }) : result(JSON.stringify({ agent_tool: { name: 'load_skill', arguments: { id: 'evidence-review' } } }));
    const completed = await runReadOnlyAgent(h.context, p, initial, first, async next => {
      calls++;
      assert.ok(next.messages[0]!.content.startsWith('应用规则保留'));
      assert.ok(next.messages.some(message => message.content.includes('明确用户问的对象、主题、时间和范围')));
      assert.equal(next.messages.at(-1)?.role, native ? 'tool' : 'user');
      return result('已按原文确认；未执行任何画布修改。');
    }, async () => { throw new Error('本轮不应检索未选记忆'); }, new AbortController().signal);
    assert.equal(calls, 1); assert.match(completed.result.text, /未执行任何画布修改/u);
    assert.equal(turnAssembly(p).skills?.loaded.size, 1);
    assert.equal((await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.length, 0);
  }
});

test('production request assembly includes skill metadata while keeping the original user request last', async t => {
  const h = await harness(t);
  const p = { ...prepared('项目验收通常检查哪些事项？只讨论一般方法。'), contextIntent: 'conversation' as const };
  const built = await buildGenerateRequest(h.context, p, { templates: [] }, new AbortController().signal);
  assert.match(JSON.stringify(built.messages), /可用技能目录/u);
  assert.doesNotMatch(JSON.stringify(built.messages), /明确用户问的对象、主题、时间和范围/u);
  assert.equal(built.messages.at(-1)?.content, '用户要求（原文）：\n' + p.prompt);
});

test('loaded skill, real canvas lookup and range read share one loop and the proposed edit stays one undoable owner transaction', async t => {
  const h = await harness(t);
  const node = await h.dispatch<{ id: string }>('node.create', { title: '资料卡', body: '确认年份为2025。' });
  const p = prepared('让资料卡的年份改为2026，并保留其他文字');
  let active = await prepareAgentSkills(h.context, p, { ...request, tools: [...CANVAS_AGENT_TOOLS, LOAD_SKILL_TOOL], canvasAgentTransport: 'native' }, true, new AbortController().signal);
  active = { ...active, tools: [...CANVAS_AGENT_TOOLS, LOAD_SKILL_TOOL] };
  let rounds = 0;
  const completed = await runCanvasAgentLoop(h.context, p, active, tool('load_skill', { id: 'canvas-workflow' }), async next => {
    rounds++;
    if (rounds === 1) { assert.match(next.messages.at(-1)!.content, /保留用户整句要求/u); return tool('query_canvas', { mode: 'search', query: '资料卡' }); }
    if (rounds === 2) { assert.match(next.messages.at(-1)!.content, /资料卡/u); return tool('read_canvas', { id: node.id, start: 0, length: 30 }); }
    assert.match(next.messages.at(-1)!.content, /确认年份为2025/u);
    return tool('propose_canvas_plan', { plan: { version: 2, actions: [{ type: 'update-node', id: node.id,
      edit: { start: 5, deleteCount: 4, insert: '2026', expectedRevision: 1 } }] } });
  }, async () => ({ messages: [], executed: 0 }), new AbortController().signal);
  assert.equal(rounds, 3); assert.equal(completed.canvasPlan, true);
  const read = () => h.kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: node.id, start: 0, length: 30 });
  assert.equal((await read()).text, '确认年份为2025。');
  await h.dispatch('canvasControl.offer@1', { preparationId: p.id, sessionId: p.sessionId, prompt: p.prompt, text: completed.result.text, complete: true });
  const review = (await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.at(-1)!;
  assert.equal(review.status, 'pending');
  await h.dispatch('canvasControl.apply@1', { id: review.id });
  assert.equal((await read()).text, '确认年份为2026。');
  const saved = await serializeProject({ document: h.kernel.store.snapshot().document, plugins: [] } satisfies ProjectSource);
  const reopened = await parseProject(new Blob([saved]));
  assert.match(JSON.stringify(reopened.document.namespaces), /2026/u);
  await h.dispatch('history.undo'); assert.equal((await read()).text, '确认年份为2025。');
});

test('skills remain bounded by source revision, cancellation and the current tool allow-list', async t => {
  const h = await harness(t);
  const catalog = await readAISkillCatalog(h.context);
  await assert.rejects(readAISkill(h.context, { ...catalog[0]!, revision: catalog[0]!.revision+1 }, new AbortController().signal), /修订/u);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(readAISkill(h.context, catalog[0]!, controller.signal), { name: 'AbortError' });
  const p = prepared('$evidence-review 核对约束');
  const initial = await prepareAgentSkills(h.context, p, request, true, new AbortController().signal);
  assert.match(JSON.stringify(initial.messages), /明确用户问的对象、主题、时间和范围/u);
  let attempts = 0;
  await runReadOnlyAgent(h.context, p, initial, tool('propose_canvas_plan', { plan: { version: 1, actions: [{ type: 'delete', ids: ['guessed'] }] } }),
    async next => { attempts++; assert.match(next.messages.at(-1)!.content, /未获授权/u); return result('未执行修改。'); },
    async () => { throw new Error('不应调用'); }, new AbortController().signal);
  assert.equal(attempts, 1);
  assert.equal((await h.kernel.router.ask<CanvasControlState>('canvasControl.state@1', undefined, 'core.test')).reviews.length, 0);
});

test('native rejection switches a general skill turn to JSON once and preserves actual results in subsequent rounds', async t => {
  const h = await harness(t);
  const p = prepared('核对用户要求，暂不修改画布');
  const initial = await prepareAgentSkills(h.context, p, request, true, new AbortController().signal);
  // Production buildGenerateRequest captures this admitted catalog before a transport fallback removes native schemas.
  turnAssembly(p).agentToolNames = initial.tools!.map(tool => tool.function.name);
  switchAgentToJSON(initial);
  assert.equal(initial.tools, undefined); assert.equal(initial.agentToolTransport, 'json');
  let calls = 0;
  const completed = await runReadOnlyAgent(h.context, p, initial,
    result(JSON.stringify({ agent_tool: { name: 'load_skill', arguments: { id: 'evidence-review' } } })), async next => {
      calls++; assert.equal(next.tools, undefined); assert.equal(next.agentToolTransport, 'json');
      assert.match(next.messages.at(-1)!.content, /明确用户问的对象、主题、时间和范围/u);
      return result('已核对要求。');
    }, async () => { throw new Error('不应读取记忆'); }, new AbortController().signal);
  assert.equal(calls, 1); assert.equal(completed.result.text, '已核对要求。');
  const paired = new AIAgentContext(request);
  const native = tool('load_skill', { id: 'evidence-review' });
  paired.recordTools(native, native.toolCalls!, [{ role: 'tool', toolCallId: native.toolCalls![0]!.id, content: '真实已加载结果' }]);
  const fallback = paired.assemble(new AbortController().signal);
  switchAgentToJSON(fallback);
  assert.equal(fallback.messages.some(message => message.role === 'tool' || message.toolCalls?.length), false);
  assert.match(JSON.stringify(fallback.messages), /真实已加载结果/u);
});

test('a context builder rejects orphaned tool results and preserves complete provider continuation for valid pairs', () => {
  const longHistory = new AIAgentContext({ ...request, messages: Array.from({ length: 90 }, (_, index) => ({ role: index % 2 ? 'assistant' as const : 'user' as const, content: '短句' + index })) });
  assert.throws(()=>longHistory.assemble(new AbortController().signal, 16_000),/消息数超过供应商/u);
  const builder = new AIAgentContext(request);
  const first = tool('load_skill', { id: 'evidence-review' });
  assert.throws(() => builder.recordTools(first, first.toolCalls!, [{ role: 'tool', toolCallId: 'foreign', content: '伪回执' }]), /逐项对应/u);
  builder.recordTools({ ...first, providerContinuation: { version: 1, reasoningContent: '平台完整续轮状态' } }, first.toolCalls!,
    [{ role: 'tool', toolCallId: first.toolCalls![0]!.id, content: '真实技能说明' }]);
  const assembled = builder.assemble(new AbortController().signal);
  assert.equal(assembled.messages.at(-2)?.providerContinuation?.reasoningContent, '平台完整续轮状态');
  assert.equal(assembled.messages.at(-1)?.content, '真实技能说明');
});

test('plain-answer correction after a native tool preserves exact provider continuation in the next wire request',async t=>{
  const h=await harness(t);const p=prepared('读取实际资料后核对，只回答');let round=0,corrected=false;
  const continuation={version:1 as const,reasoningContent:'\n完整服务商续轮状态：保留空白。\n'};
  const done=await runAIAgent(h.context,p,{...request,tools:[LOAD_SKILL_TOOL]},async current=>{
    round++;
    if(round===1)return {...tool('load_skill',{id:'evidence-review'}),providerContinuation:continuation};
    if(round===2)return {...result('我无法读取资料。'),providerContinuation:continuation};
    const wire=buildProviderRequest({id:'continuation-fixture',label:'fixture',platform:'DeepSeek',endpoint:'https://api.deepseek.com/chat/completions',model:'fixture',apiStyle:'openai',authentication:'none',reasoningMode:'enabled'},'',current,false);
    const body=JSON.parse(String(wire.init.body));const assistant=body.messages.filter((message:{role:string})=>message.role==='assistant');
    assert.equal(assistant.length,2);assert.ok(assistant.every((message:{reasoning_content:string})=>message.reasoning_content===continuation.reasoningContent));
    assert.match(JSON.stringify(body.messages),/真实回执/u);return result('已按真实回执核对。');
  },new AbortController().signal,{reportStatus:false,
    decide:async(response,calls)=>{
      if(calls)return {calls};
      if(!corrected){corrected=true;return {retry:[{role:'assistant',content:response.text},{role:'system',content:'已有真实回执，请按结果核对后回答。'}]};}
      return {terminal:response.text};
    },execute:async calls=>({progress:true,messages:[{role:'tool',toolCallId:calls[0]!.id,content:'真实回执：资料已按修订读取。'}]}),
  });
  assert.equal(done,'已按真实回执核对。');assert.equal(round,3);
});

test('agent options are per-assistant workspace settings and explicit skills preload without changing document history', async t => {
  const h = await harness(t);
  const first = await h.dispatch<{ assistantId: string }>('ai.assistant.openNew');
  const second = await h.dispatch<{ assistantId: string }>('ai.assistant.openNew');
  const before = await h.kernel.router.ask('system.document.revision', undefined, 'core.test');
  await h.dispatch('ai.agent.options.update@1', { version: 1, assistantId: first.assistantId, mode: 'deep', skillIds: ['evidence-review'] });
  const after = await h.kernel.router.ask('system.document.revision', undefined, 'core.test');
  assert.deepEqual(after, before);
  const state = await h.kernel.router.ask<AIAssistantState>('ai.state', undefined, 'core.test');
  assert.equal(state.assistants.find(item => item.id === first.assistantId)?.agentOptions?.mode, 'deep');
  assert.equal(state.assistants.find(item => item.id === second.assistantId)?.agentOptions, undefined);
  const p = { ...prepared('核对当前约束'), agentOptions: state.assistants.find(item => item.id === first.assistantId)!.agentOptions };
  const built = await prepareAgentSkills(h.context, p, request, true, new AbortController().signal);
  assert.match(JSON.stringify(built.messages), /明确用户问的对象、主题、时间和范围/u);
  await assert.rejects(h.dispatch('ai.agent.options.update@1', { version: 1, assistantId: first.assistantId, mode: 'deep', skillIds: ['unavailable'] }), /已不可用/u);
});

test('manager and writing roles use one catalog and preload only the selected per-assistant skill',async t=>{
  const h=await harness(t),first=await h.dispatch<{assistantId:string}>('ai.assistant.openNew'),second=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');
  const roles=[['collaboration-manager','协作经理'],['builtin/story-outline','大纲'],['builtin/volume-outline','卷纲'],['builtin/chapter-outline','章纲'],['builtin/prose-writing','正文'],['builtin/polish','润色'],['builtin/compare','对比'],['builtin/summarize','总结']] as const;
  const catalog=await readAISkillCatalog(h.context);
  assert.equal(new Set(catalog.map(skill=>skill.id)).size,catalog.length);
  for(const [id,name]of roles)assert.equal(catalog.find(skill=>skill.id===id)?.name,name);
  const authorizedSession=await assistantTools(h.kernel);
  const before=await h.kernel.router.ask('system.document.revision',undefined,'core.test');
  for(const [id]of roles){
    await h.dispatch('ai.agent.options.update@1',{assistantId:first.assistantId,version:1,mode:'auto',skillIds:[id]});
    const state=await h.kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test');
    const selected=state.assistants.find(assistant=>assistant.id===first.assistantId)!.agentOptions!;
    assert.deepEqual(selected.skillIds,[id]);assert.equal(state.assistants.find(assistant=>assistant.id===second.assistantId)!.agentOptions,undefined);
    const p={...prepared('按本次任务处理所选资料'),agentOptions:selected};
    p.sessionId=authorizedSession;
    const built=await prepareAgentSkills(h.context,p,request,true,new AbortController().signal);
    assert.deepEqual([...turnAssembly(p).skills!.loaded.keys()],[id]);
    assert.equal(built.messages.filter(message=>message.content.includes('<skill-instructions>')).length,1);
    assert.equal(built.tools?.some(tool=>tool.function.name==='plan_collaboration'),true);
    assert.equal(built.messages.at(-1)!.content,'原始要求保留');
  }
  await h.dispatch('ai.agent.options.update@1',{assistantId:first.assistantId,version:1,mode:'auto',skillIds:[]});
  assert.deepEqual(await h.kernel.router.ask('system.document.revision',undefined,'core.test'),before);
  const plain=prepared('你好');const built=await prepareAgentSkills(h.context,plain,request,true,new AbortController().signal);
  assert.equal(turnAssembly(plain).skills!.loaded.size,0);assert(!built.tools?.some(tool=>tool.function.name==='plan_collaboration'));
});

test('manager business rules come only from the editable skill in native and JSON requests',async t=>{
  const h=await harness(t),signal=new AbortController().signal;
  const original=(await readAISkillCatalog(h.context)).find(skill=>skill.id==='collaboration-manager')!;
  const defaults=await readAISkill(h.context,original,signal);
  const instructions='MANAGER-EDIT-681：先比较两种分工方案。用户选定后再配置角色，每次只汇报一句进度。';
  const changed=await updateCurrentSkill(h,{id:original.id,expectedRevision:original.revision,name:original.name,description:original.description,instructions});
  assert((await readAISkill(h.context,changed,signal)).includes(instructions));
  for(const native of [true,false]){
    const p={...prepared('讨论本次写作方案，先不写入'),agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[original.id]}};
    p.sessionId=await assistantTools(h.kernel);
    const built=await prepareAgentSkills(h.context,p,request,native,signal);
    const selected=built.messages.filter(message=>message.content.includes('<skill-instructions>'));
    assert.equal(selected.length,1);assert(selected[0]!.content.includes(instructions));
    assert(!built.messages.some(message=>message.content.includes(defaults)));
    const protocol=built.messages.filter(message=>message.role==='system'&&message.content.startsWith('协作工具协议'));
    assert.equal(protocol.length,1);
    const metadata=JSON.parse(protocol[0]!.content.split('\n').slice(1).join('\n'));
    assert.deepEqual(Object.keys(metadata).sort(),native?['transport','version']:['tools','transport','version']);
    assert.equal(metadata.transport,native?'native':'json');
    const tools=native?built.tools:metadata.tools;
    for(const name of ['create_collaboration_inputs','plan_collaboration','read_collaboration_content','control_collaboration'])assert(tools.some((item:{function:{name:string}})=>item.function.name===name));
    assert.equal(built.messages.at(-1)!.content,'原始要求保留');
    const noManager=await prepareAgentSkills(h.context,prepared('普通聊天'),request,native,signal);
    assert(!noManager.messages.some(message=>message.content.startsWith('协作工具协议')));
    assert(!noManager.tools?.some(tool=>tool.function.name==='plan_collaboration'));
  }
});

test('edited built-in rules keep their identity, reject stale saves and restore from personal assets',async t=>{
  const h=await harness(t),opened=await h.dispatch<{assistantId:string}>('ai.assistant.openNew');
  const original=(await readAISkillCatalog(h.context)).find(skill=>skill.id==='builtin/prose-writing')!;
  await h.dispatch('ai.agent.options.update@1',{version:1,assistantId:opened.assistantId,mode:'auto',skillIds:[original.id]});
  const before=h.kernel.store.snapshot().document,undo=h.kernel.history.getState().undoCount;
  const input={version:1 as const,id:original.id,expectedRevision:original.revision,name:original.name,description:original.description,instructions:'RULE-EDIT-639：保留输入身份与事实，动作优先。'};
  const changed=await updateCurrentSkill(h,input);assert.equal(changed.id,original.id);assert(changed.revision>original.revision);
  await assert.rejects(updateCurrentSkill(h,{...input,instructions:'不能覆盖新版本'}),/版本已变化/u);
  const catalog=await readAISkillCatalog(h.context);assert.equal(catalog.filter(skill=>skill.id===original.id).length,1);
  assert((await readAISkill(h.context,changed,new AbortController().signal)).includes(input.instructions));
  assert.deepEqual(h.kernel.store.snapshot().document,before);assert.equal(h.kernel.history.getState().undoCount,undo);
  const p={...prepared('写作'),agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[original.id]}};
  assert(JSON.stringify((await prepareAgentSkills(h.context,p,request,true,new AbortController().signal)).messages).includes('RULE-EDIT-639'));
  await h.dispatch('ai.skills.persistPersonal@1');const key='ai-assistant:installed-skill-packages@1',asset=(await h.kernel.persistence.readPersonalTextAsset(key))!;
  assert.equal(JSON.parse(asset.text).version,9);assert((parsePersonalSkillPackages(asset.text)[original.id] as {files:Array<{text:string}>}).files.some(file=>file.text.includes('RULE-EDIT-639')));
  assert.throws(()=>parsePersonalSkillPackages(asset.text.replace('"baseRevision":1','"baseRevision":99')),/版本未知/u);
  const fresh=await harness(t);await fresh.kernel.plugins.stop('ai-assistant');await fresh.kernel.persistence.writePersonalTextAsset(key,asset);await fresh.kernel.plugins.start('ai-assistant');await fresh.dispatch('ai.skills.persistPersonal@1');
  const restored=(await readAISkillCatalog(fresh.context)).find(skill=>skill.id===original.id)!;assert((await readAISkill(fresh.context,restored,new AbortController().signal)).includes(input.instructions));
  await h.dispatch('ai.skills.remove@2',{version:1,id:original.id,expectedRevision:changed.revision});
  assert.deepEqual((await h.kernel.router.ask<AIAssistantState>('ai.state',undefined,'core.test')).assistants.find(a=>a.id===opened.assistantId)!.agentOptions!.skillIds,[]);
  await h.dispatch('ai.skills.restoreDefaults@1');
  const reset=(await readAISkillCatalog(h.context)).find(skill=>skill.id===original.id)!;assert.equal(reset.revision,original.revision);assert(!(await readAISkill(h.context,reset,new AbortController().signal)).includes('RULE-EDIT-639'));
});

test('task-specific captured options survive a later assistant setting change while new sends use current settings', async t => {
  const h = await harness(t);
  const opened = await h.dispatch<{ assistantId: string }>('ai.assistant.openNew');
  await h.dispatch('ai.agent.options.update@1', { version: 1, assistantId: opened.assistantId, mode: 'deep', skillIds: [] });
  const state = await h.kernel.router.ask<AIAssistantState>('ai.state', undefined, 'core.test');
  const sessionId = state.assistants.find(assistant => assistant.id === opened.assistantId)!.sessionId;
  const prepare = async (captured?: AIPreparedContext['agentOptions']) => {
    let stop = () => {};
    let timer: ReturnType<typeof setTimeout>;
    const ready = new Promise<AIPreparedContext>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('上下文准备未返回')), 5_000);
      stop = h.kernel.router.subscribeSignal('core.test', 'ai.context.ready', message => resolve(message.payload as AIPreparedContext));
    });
    try {
      // Resume is session-addressed and carries its captured options; a new UI send binds its assistant.
      await h.dispatch('ai.context.prepare', { sessionId, prompt: '你好，请介绍一下自己', operation: 'general', ...(captured ? { agentOptions: captured } : { assistantId: opened.assistantId }) });
      return await ready;
    } finally { clearTimeout(timer!); stop(); }
  };
  assert.equal((await prepare({ version: 1, mode: 'fast', skillIds: [] })).agentOptions?.mode, 'fast');
  assert.equal((await prepare()).agentOptions?.mode, 'deep');
});

test('manager chat prepares orchestration tools without routing novel requests into direct canvas prose', async t=>{
  const h=await harness(t),opened=await h.dispatch<{assistantId:string;sessionId:string}>('ai.assistant.openNew');
  await h.dispatch('ai.agent.options.update@1',{assistantId:opened.assistantId,version:1,mode:'auto',skillIds:['collaboration-manager']});
  await assistantTools(h.kernel,opened.sessionId);
  let remove=()=>{};let timer:ReturnType<typeof setTimeout>;
  const ready=new Promise<AIPreparedContext>((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('经理准备超时')),5000);remove=h.kernel.router.subscribeSignal('core.test','ai.context.ready',message=>resolve(message.payload as AIPreparedContext));});
  const prompt='建立大纲、卷纲、章纲和正文角色，把我的要求写成输入节点并分配任务，完整执行两卷四章。';
  try{
    await h.dispatch('ai.context.prepare',{assistantId:opened.assistantId,sessionId:opened.sessionId,prompt,operation:'canvas-control'});
    const p=await ready;assert.equal(p.operation,'general');assert.equal(turnAssembly(p).route.category,'chat');assert.equal(turnAssembly(p).route.compositionCandidate,false);
    const built=await buildGenerateRequest(h.context,p,{templates:[]},new AbortController().signal);assert.match(JSON.stringify(built.messages),/协作工具协议/u);assert.equal(built.messages.at(-1)?.content,'用户要求（原文）：\n'+prompt);
  }finally{clearTimeout(timer!);remove();}
  for(const prompt of ['先讨论方案，不写入。','帮我写一部两卷小说并完整执行。']){const route=collaborationManagerRoute(prompt);assert.equal(route.operation,'general');assert.equal(route.readCanvas,false);assert.equal(route.compositionCandidate,false);}
});

test('one budget carries across stages and managed generation is charged only once', async t => {
  const h = await harness(t);
  const p = { ...prepared('查证资料'), agentOptions: { version: 1 as const, mode: 'fast' as const, skillIds: [] } };
  const budget = agentBudget(p);
  const signal = new AbortController().signal;
  // Five requests have already happened in planning or body generation under this same turn.
  for (let i = 0; i < 5; i++) { budget.admit(10, 10, signal); budget.account({ inputTokens: 10, outputTokens: 10 }); }
  const initial = await prepareAgentSkills(h.context, p, request, true, signal);
  let calls = 0;
  const { runAIAgent } = await import('../src/plugins/ai-assistant/agent-runtime.ts');
  const completed = await runAIAgent<string>(h.context, p, initial, async current => {
    calls++; budget.admit(10, current.maxOutputTokens, signal); budget.account({ inputTokens: 10, outputTokens: 10 }); return result('完成');
  }, signal, { managedGeneration: true, decide: async response => ({ terminal: response.text }), execute: async () => { throw new Error('不应执行'); } });
  assert.equal(completed, '完成'); assert.equal(calls, 1);
  assert.throws(() => budget.admit(10, 10, signal), /达到请求/u);
});

test('public skill providers coexist at different revisions, reject ambiguous identities and disappear on owner shutdown', async t => {
  const registry = new CapabilityRegistry();
  registerAISkills({queries:{register(){}},commands:{register(){}},store:{readNamespace:()=>({})}, capabilities: testCapabilities({ provide: provider => { registry.register('ai-assistant', provider); } }) } as unknown as PluginContext);
  const builtins=await readAISkillCatalog({capabilities:testCapabilities(registry)} as unknown as PluginContext);
  const skill: AISkillDescriptor = { version: 1, id: 'example-review', provider: 'example', revision: 3, name: '扩展查证', description: '检查扩展技能协议。' };
  registry.register('example', { key: 'ai.skills.catalog@2', invoke: () => ({ version: 2, provider: 'example', skills: [skill] }) });
  registry.register<{ id: string; expectedRevision: number }>('example', { key: 'ai.skills.read@1', invoke: input => input.id === skill.id && input.expectedRevision === skill.revision
    ? { version: 1, handled: true, skill, instructions: '只核对用户已授权的来源。' } : { version: 1, handled: false } });
  const context = { capabilities: testCapabilities(registry) } as unknown as PluginContext;
  assert.equal((await readAISkillCatalog(context)).length, builtins.length+1);
  assert.equal(await readAISkill(context, skill, new AbortController().signal), '只核对用户已授权的来源。');
  registry.register('duplicate', { key: 'ai.skills.catalog@2', invoke: () => ({ version: 2, provider: 'duplicate', skills: [{ ...skill, provider: 'duplicate' }] }) });
  assert.equal((await readAISkillCatalog(context)).some(item => item.id === skill.id), false);
  const h = await harness(t);
  await h.kernel.plugins.stop('ai-assistant');
  assert.equal(h.kernel.capabilities.has('ai.skills.catalog@2'), false);
  await h.kernel.plugins.start('ai-assistant');
  assert.deepEqual((await readAISkillCatalog(h.context)).map(skill=>skill.id),builtins.map(skill=>skill.id));
});

test('bounded full-source preparation reserves its planned batches once while old agent options stay compatible', () => {
  assert.equal(isAIAgentOptions(undefined), false);
  assert.equal(isAIAgentOptions({ version: 1, mode: 'auto', skillIds: [] }), true);
  assert.equal(isAIAgentOptions({ version: 2, mode: 'auto', skillIds: [] }), false);
  assert.equal(isAIAgentOptions({ version: 1, mode: 'deep', skillIds: ['same', 'same'] }), false);
  const p = { ...prepared('总结全文'), fullSummary: { characters: 48_000, chunkSize: 4_000, sources: [
    { sourceId: 'node:large', provider: 'text-node', kind: 'text', title: '长资料', revision: 1, length: 48_000 },
  ] } };
  const budget = agentBudget(p);
  const signal = new AbortController().signal;
  // 13 preparation calls must not consume a new loop budget or stop at the ordinary 12-call ceiling.
  for (let i = 0; i < 13; i++) { budget.admit(4_000, 512, signal); budget.account({ inputTokens: 4_000, outputTokens: 200 }); }
  assert.equal(agentBudget(p), budget);
  budget.admit(2_000, 1_000, signal);
  let admitted = 14;
  while (admitted < 40) {
    try { budget.admit(1, 1, signal); admitted++; } catch { break; }
  }
  assert.equal(admitted, 29); // 12 base + 13 conservative batches + 4 merges; never unlimited.
});

test('content tools accept native prose only, construct owner-bound edits and reject model-selected destinations or stale sources', async t => {
  const h = await harness(t);
  const node = await h.dispatch<{ id: string }>('node.create', { title: '正文卡', body: '原文保留。' });
  const p = prepared('给正文卡追加一段文字');
  p.sources = [{ sourceId: node.id, provider: 'text-node', kind: 'text', title: '正文卡', revision: 1, start: 0, length: 5,
    text: '原文保留。', reason: 'explicit-reference', complete: true }];
  turnAssembly(p).boundCanvasWrite = { kind: 'write', instruction: p.prompt, target: { id: node.id, start: 5, deleteCount: 0, expectedRevision: 1, prefix: '' } };
  const response = await runContentWorkflowTool(h.context, p, request, async () => tool('submit_generated_content', { text: '追加的实际正文。' }), new AbortController().signal);
  const plan = JSON.parse(response.text);
  assert.equal(plan.actions[0].id, node.id); assert.equal(plan.actions[0].edit.expectedRevision, 1);
  assert.equal(plan.actions[0].edit.insert, '追加的实际正文。');
  assert.equal((await h.kernel.capabilities.request<{ text: string }>('content.read@1', { nodeId: node.id, start: 0, length: 50 })).text, '原文保留。');
  await assert.rejects(runContentWorkflowTool(h.context, p, request,
    async () => tool('submit_generated_content', { text: '正文', id: 'foreign', actions: [] }), new AbortController().signal), /符合本轮写入范围/u);
  await h.dispatch('content.applyDelta', { nodeId: node.id, start: 0, deleteCount: 0, insert: '新的原文', expectedRevision: 1 });
  await assert.rejects(runContentWorkflowTool(h.context, p, request,
    async () => tool('submit_generated_content', { text: '不能覆盖新版本' }), new AbortController().signal), /修订|变化|版本|修改/u);
});

test('scoped workflow native rejection uses the same JSON tool executor and local tools make zero model calls', async t => {
  const h = await harness(t);
  const p = prepared('只提交已绑定的阶段结果');
  let calls = 0; let accepted = 0;
  const completed = await runWorkflowTool(h.context, p, request, async next => {
    calls++;
    if (calls === 1) { assert.equal(next.tools?.[0]?.function.name, 'submit_checked_value'); throw new Error('HTTP 400 tools unsupported'); }
    assert.equal(next.tools, undefined); assert.equal(next.agentToolTransport, 'json');
    return result(JSON.stringify({ agent_tool: { name: 'submit_checked_value', arguments: { text: '真实值' } } }));
  }, new AbortController().signal, { native: true,
    tool: workflowTool('submit_checked_value', '检查固定阶段', { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }),
    legacy: response => JSON.parse(response.text), execute: value => { accepted++; return value; },
  });
  assert.deepEqual(completed.value, { text: '真实值' }); assert.equal(calls, 2); assert.equal(accepted, 1);
  const run = turnAssembly(p).agentRun!;
  assert.equal(await runLocalAgentTool(h.context, p, 'bound_local_action', new AbortController().signal, async () => 42), 42);
  assert.equal(turnAssembly(p).agentRun, run);
  assert.deepEqual(run.tools.map(({ name, status }) => ({ name, status })), [
    { name: 'submit_checked_value', status: 'accepted' }, { name: 'bound_local_action', status: 'accepted' },
  ]);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(runLocalAgentTool(h.context, p, 'bound_local_action', controller.signal, async () => { throw new Error('不应执行'); }), { name: 'AbortError' });
  await assert.rejects(runTextWorkflowTool(h.context, prepared('只整理原文'), request,
    async () => tool('submit_workspace_plan', {}), new AbortController().signal, 'submit_source_summary', false), /未获授权/u);
});

test('a malformed legacy reply can be corrected with a native tool call without reusing the old parsing error', async t => {
  const h = await harness(t); const p = prepared('保留完整要求后修正阶段结果');
  let executed = 0;
  const completed = await runWorkflowTool(h.context, p, request, async active => {
    assert.match(active.messages.at(-1)!.content, /error/u);
    return tool('submit_repaired_value', { text: '已修正' });
  }, new AbortController().signal, { first: result('broken JSON'), corrections: 1,
    tool: workflowTool('submit_repaired_value', '提交修正值', { type: 'object' }),
    legacy: response => JSON.parse(response.text), execute: value => { executed++; return value; },
  });
  assert.equal(executed, 1); assert.deepEqual(completed.value, { text: '已修正' });
  assert.deepEqual(turnAssembly(p).agentRun?.tools.map(tool => tool.status), ['failed', 'accepted']);
});

test('a truncated answer continuation preserves returned text while summaries and structured tool calls still require completion', async t => {
  const h = await harness(t);
  const generate = async () => ({ ...result('已经返回的续写不能丢失。'), finishReason: 'length' as const });
  const continued = await runTextWorkflowTool(h.context, prepared('继续回答'), request, generate, new AbortController().signal, 'submit_answer_continuation', false);
  assert.equal(continued.text, '已经返回的续写不能丢失。'); assert.equal(continued.finishReason, 'length');
  await assert.rejects(runTextWorkflowTool(h.context, prepared('汇总资料'), request, generate, new AbortController().signal, 'submit_source_summary', false), /未完整返回/u);
  await assert.rejects(runTextWorkflowTool(h.context, prepared('继续回答'), request,
    async () => ({ ...tool('submit_answer_continuation', { text: '截断结构' }), finishReason: 'length' as const }),
    new AbortController().signal, 'submit_answer_continuation', false), /未完整返回/u);
});

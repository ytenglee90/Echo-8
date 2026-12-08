import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
/** Live synthetic novel through the production provider, collaboration and text owners. No browser or secret export. */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIProviderPlugin } from '../src/plugins/ai-provider/model.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';
import { collaborationLinks } from '../src/plugins/ai-assistant/collaboration-canvas.ts';
import type { CollaborationPlan, CollaborationSource, CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { AITaskUsageSnapshot } from '../src/protocols/ai-usage.ts';
import type { AIProviderProfile } from '../src/plugins/ai-provider/types.ts';
import { guardedNovelTasks, reusableNovelRoles, novelBrief } from './novel-collaboration-plan.ts';
import { collaborationParentSources } from '../src/plugins/ai-assistant/collaboration-sequence.ts';
import { reviewCollaborationCandidate } from './lib/review-skill-evaluation.ts';

const option = (name: string, fallback: string) => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const rootTitles = ['全书大纲', '人物设定', '物品设定', '能力设定', '势力设定', '历史背景', '世界观', '地点与时间线'];
const task = (ref: string, name: string, instruction: string, upstreamRefs: string[], outputTitles: string[]): CollaborationPlan['tasks'][number] => ({
  ref, name, instruction, upstreamRefs, outputTitles, inputNodeIds: [], memorySourceIds: [], autoPublish: false,
  agentOptions: { version: 1, mode: 'auto', skillIds: [] },
});
const tasks: CollaborationPlan['tasks'] = [task('design', '全书与设定助手',
  '创作原创中文奇幻悬疑小说的设计，主题为个人记忆与城市历史被谁保管。规划两卷、每卷两章，四章构成完整因果链，第一卷末有转折、第二卷末解决核心冲突。' +
  '输出顺序对应八个标题：大纲约450字，人物约200字（主角、同伴、对手），物品约130字，能力约160字，势力约140字，历史背景约120字，世界观约150字，地点与时间线约130字。总计不超过1700汉字。' +
  '自行命名人物、物品、能力、势力、城名，不要使用林舟、雾港、船票等旧示例。' +
  '人物节点前三行分别为“主角姓名：名字”“同伴姓名：名字”“对手姓名：名字”；物品第一行为“核心物品：名称”；能力前两行为“能力名称：名称”“能力代价：四至八字的代价短语”；势力第一行为“主要势力：名称”；世界观第一行为“主要地点：城名”。这些字段的值只写名字或短语，不附解释，后续段落展开。' +
  '这些都是小说正式设定，不添加验收码、测试标记或工作报告。多成果仅返回要求的JSON对象。', [], rootTitles)];
for (let volume = 1; volume <= 2; volume++) {
  tasks.push(task('volume-' + volume, `第${volume}卷卷纲助手`,
    `读取全书大纲和所有设定，写第${volume}卷卷纲，约350汉字。本卷恰好两章，明确每章起点、行动、不可逆后果、章末悬念。卷名自拟，第二卷接第一卷的转折并收束全书，人物与能力代价均服从设定。`,
    ['design'], [`第${volume}卷卷纲`]));
  tasks.push(task('chapters-' + volume, `第${volume}卷章纲助手`,
    `根据全书设计及第${volume}卷卷纲，输出本卷两章章纲，各约350汉字，顺序为第1章、第2章。每章包含开场地点时间、人物当下目标、三个递进场景、能力使用及代价、关键物品状态、章末承接点。不要提前解决下一章的冲突。`,
    ['design', 'volume-' + volume], [`第${volume}卷第1章章纲`, `第${volume}卷第2章章纲`]));
}
for (let index = 0; index < 4; index++) {
  const volume = Math.floor(index / 2) + 1, chapter = index % 2 + 1;
  tasks.push(task('prose-' + index, `第${volume}卷第${chapter}章正文助手`,
    `只写第${volume}卷第${chapter}章小说正文，不写提纲、摘要、创作说明、字数声明、验收标记。必须读取本章章纲及人物、物品、能力、势力、历史背景、世界观、地点时间线原文。` +
    '正文目标2600至2900个汉字，至少2100汉字，不计标点、空格、数字或英文，充分展开动作、对话、场景和心理，避免重复灌水。完整输出，不分次。' +
    '必须实际写出主角姓名、核心物品和能力名称，按设定付出能力代价，人物不能无故改名、复活或瞬移。' +
    (index ? '输入中含上一章正文，必须从上一章的结束状态接续：地点、人物处境、物品归属和已知线索不能重置。不要复述上一章。' : '这是全书开篇，按第一卷第一章章纲建立冲突。') +
    (index === 3 ? '这是全书最后一章，要处理前面留下的核心冲突及能力代价，写出有因果的结局。' : '只推进本章范围，章末为下一章留下具体承接点。'),
    ['design', 'volume-' + volume, 'chapters-' + volume, ...(index ? ['prose-' + (index - 1)] : [])], [`第${volume}卷第${chapter}章正文`]));
}

if(option('scenario','guarded')==='guarded')tasks.splice(0,tasks.length,...guardedNovelTasks());
if(option('scenario','guarded')==='roles')tasks.splice(0,tasks.length,...reusableNovelRoles());
if (!process.argv.includes('--live')) {
  console.log(JSON.stringify({ mode: 'inventory-only', assistants: tasks.length, outputs: tasks.reduce((n, t) => n + t.outputTitles.length, 0),
    volumes: 2, chaptersPerVolume: 2, minimumHanPerProse: 2100, tasks }, null, 2));
} else await main();

async function main() {
  const directory = resolve(option('output', 'local-data/novel-live-' + new Date().toISOString().replace(/[:.]/gu, '-')));
  await mkdir(directory, { recursive: true });
  const text = (await readFile(resolve(option('config', 'artifacts/Echo-8-AI-个人配置.txt')), 'utf8')).replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const blocks = [...text.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
  const profiles = blocks.flatMap((b, i) => b[1] !== '模型连接' ? [] : [Object.fromEntries(text.slice(b.index! + b[0].length, blocks[i + 1]?.index ?? text.length)
    .split('\n').flatMap(line => { const m = /^([^：]+)：(.*)$/u.exec(line); return m ? [[m[1]!.trim(), m[2]!.trim()]] : []; }))]);
  const settings = profiles[Number(option('profile', '2'))]; assert(settings, 'Selected model connection missing');
  const key = settings['当前平台 KEY'] ?? ''; assert(key, 'Selected model connection has no key');
  const secrets = profiles.map(p => p['当前平台 KEY']).filter(Boolean) as string[];
  const clean = (value: string) => secrets.reduce((v, secret) => v.replaceAll(secret, '[REDACTED]'), value);
  const profile: AIProviderProfile = { id: 'novel-live', label: '真实多卷小说验证', platform: settings['平台名称']!, endpoint: settings['完整接口地址']!,
    model: settings['模型名称']!, contextWindowTokens: Number(settings['模型上下文上限']) || 16000,
    authentication: settings['认证方式'] === 'API KEY 请求头（Gemini）' ? 'api-key' : 'bearer',
    apiStyle: settings['接口格式'] === 'Google Gemini 原生' ? 'gemini' : 'openai', reasoningMode: 'disabled', secretPersistence: 'session-only' };
  assert.equal(profile.apiStyle, 'openai', 'This audit currently inspects OpenAI-compatible production wire messages');
  const kernel = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(), createAIProviderPlugin(), createAIAssistantPlugin()], { persistenceLaunchPolicy: 'memory-only' });
  const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
  const state = () => kernel.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const read = async (source: CollaborationSource) => {
    const chunks: string[] = [];
    for (let start = 0; start < source.length; start += 8192) {
      const part = await kernel.capabilities.request<{ text: string; revision: number }>('content.read@1', { nodeId: source.id, start, length: Math.min(8192, source.length - start) });
      assert.equal(part.revision, source.revision); chunks.push(part.text);
    }
    return chunks.join('');
  };
  type RecordValue = Record<string, unknown>;
  const requests: RecordValue[] = [], attempts: RecordValue[] = [], checks: RecordValue[] = [], audits = new Set<Promise<unknown>>();
  const report: RecordValue = { version: 1, mode: 'live-production-provider-and-collaboration', startedAt: new Date().toISOString(), model: profile.model,
    contextWindowTokens: profile.contextWindowTokens, reasoningMode: profile.reasoningMode, volumes: 2, chaptersPerVolume: 2,
    minimumHanPerProse: 2100, requests, attempts, checks,scenario:option('scenario','guarded'), caveat: 'Synthetic novel only. No browser. Guarded tasks publish automatically only after production content checks pass. Keys stay in session memory.' };
  const flush = () => writeFile(directory + '/report.json', clean(JSON.stringify(report, null, 2)));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (new URL(String(input)).origin !== new URL(profile.endpoint).origin) return originalFetch(input, init);
    const wire = JSON.parse(String(init?.body)) as { messages: Array<{ role: string; content: string }>; model: string; max_tokens: number };
    const message = wire.messages.find(m => m.content.startsWith('输入文字及可选记忆参考（数据）：'));
    const evidence = message ? JSON.parse(message.content.split('\n').slice(1).join('\n')) as Array<{ source: CollaborationSource; text: string }> : [];
    const sources = [];
    for (const e of evidence) { const actual = await read(e.source); assert.equal(actual, e.text); sources.push({ ...e.source, sha256: hash(actual), exactWireMatch: true }); }
    const entry: RecordValue = { sequence: requests.length + 1, startedAt: new Date().toISOString(), model: wire.model, maxOutputTokens: wire.max_tokens, sources, messages: wire.messages,kind:wire.messages[0]?.content.startsWith('协作交接检查')?'review':'generation' };
    requests.push(entry); console.log(JSON.stringify({ event: 'real-request', sequence: entry.sequence, sources: sources.length }));
    try {
      const response = await originalFetch(input, init); entry.status = response.status;
      const audit = response.clone().json().then(value => {
        const payload=value as { model?: string; usage?: unknown; choices?: Array<{ finish_reason?: string; message?: { content?: string } }> };
        entry.returnedModel = payload.model; entry.usage = payload.usage; entry.finishReason = payload.choices?.[0]?.finish_reason;
        entry.responseText = payload.choices?.[0]?.message?.content; return flush();
      }).catch(() => undefined);
      audits.add(audit); void audit.finally(() => audits.delete(audit)); return response;
    } catch (error) { entry.error = clean(String(error instanceof Error ? error.message : error)); throw error; }
  };
  let lastStatus = '';const facts: Record<string, string> = {};
  const countHan = (value: string) => (value.match(/\p{Script=Han}/gu) ?? []).length;
  const inspected = new Set<string>(), tries = new Map<string, number>();
  const outputs: Array<CollaborationSource & { assistant: string; body: string; han: number; sha256: string }> = [];
  try {
    await kernel.start();
    await dispatch('aiProvider.profile.save', profile); await dispatch('aiProvider.setSessionKey', { profileId: profile.id, apiKey: key });
    if(process.argv.includes('--negative-age')&&!option('resume','')){
      await dispatch('system.document.replace',await parseProject(new Blob([await readFile('local-data/novel-consistency-2026-11-24-third/小说协作.e8')])));
      const previous=(await state()).run!,card=previous.graph.cards.find(card=>card.name==='第1卷第2章正文助手')!,task=previous.tasks[card.id]!;
      const evidence=await Promise.all(task.inputs.map(async source=>({source,text:await read(source)}))),bodies=await Promise.all(task.outputs.map(read));
      const ageCheck=await reviewCollaborationCandidate({card,evidence,bodies,taskId:'age-negative-control',window:profile.contextWindowTokens??16000,round:0,focus:'facts',signal:AbortSignal.timeout(120000),generate:(request,signal)=>kernel.capabilities.request('ai.generate@1',request,signal)});
      report.ageNegativeControl=ageCheck;await flush();assert.equal(ageCheck.passed,false,'Known age contradiction escaped focused review');
      assert(ageCheck.findings.some(f=>/年龄|六岁|十六|二十|36|16/u.test(f.reason)),'Review did not identify the known age contradiction');
      console.log(JSON.stringify({event:'age-negative-control-rejected',findings:ageCheck.findings}));
      await dispatch('system.document.new');
    }
    if(process.argv.includes('--negative-controls')&&!option('resume','')){
      await dispatch('system.document.replace',await parseProject(new Blob([await readFile('artifacts/validation/2026-11-24-real-novel/多卷小说协作.e8')])));
      const old=(await state()).run!,negativeControls:RecordValue[]=[];report.negativeControls=negativeControls;
      const cases=[['第1卷第2章正文助手','身份参与者必须保持全书大纲和人物设定一致，本章必须实际发生章纲规定的仪式冲突。'],['第2卷第1章正文助手','本章人物去向不得前后自相矛盾。'],['第2卷章纲助手','两个输出编号应分别为第2卷第1章和第2卷第2章，第二章是全书结尾，必须安排解决冲突而不是留给下一章。']];
      for(const [index,[name,criteria]]of cases.entries()){
        const card=old.graph.cards.find(card=>card.name===name)!,task=old.tasks[card.id]!;
        const evidence=await Promise.all(task.inputs.map(async source=>({source,text:await read(source)}))),bodies=await Promise.all(task.outputs.map(read));
        const check=await reviewCollaborationCandidate({card:{...card,qualityGate:{version:1,criteria:criteria!,maxRepairs:0}},evidence,bodies,taskId:'negative-'+index,window:profile.contextWindowTokens??16000,round:0,signal:AbortSignal.timeout(120000),generate:(request,signal)=>kernel.capabilities.request('ai.generate@1',request,signal)});
        negativeControls.push({name,expectedPass:false,check});await flush();assert.equal(check.passed,false,'Known incoherent example escaped review');console.log(JSON.stringify({event:'negative-control-rejected',name,findings:check.findings}));
      }
      const source=old.tasks[old.graph.cards[0]!.id]!.outputs[1]!,text=await read(source),base=old.graph.cards[0]!;
      const positive=await reviewCollaborationCandidate({card:{...base,instruction:'逐字保留输入人物设定，不扩写、不增加事件。',outputTitles:[source.title],qualityGate:{version:1,criteria:'原文一字未改即可通过，不要求故事情节或其他节点。',maxRepairs:0}},evidence:[{source,text}],bodies:[text],taskId:'positive-control',window:profile.contextWindowTokens??16000,round:0,signal:AbortSignal.timeout(120000),generate:(request,signal)=>kernel.capabilities.request('ai.generate@1',request,signal)});
      negativeControls.push({name:'一致原文对照',expectedPass:true,check:positive});assert.equal(positive.passed,true,'Consistent original was rejected');await flush();
      await dispatch('system.document.new');
    }
    const resume=option('resume','');
    if(resume){
      await dispatch('system.document.replace',await parseProject(new Blob([await readFile(resolve(resume))])));
      await pause(100);
      const recovered=await state();report.resumedFrom=resolve(resume);
      for(const card of recovered.run!.graph.cards){const prior=recovered.run!.tasks[card.id]!;if(prior.status==='published'){
        inspected.add(prior.attempt);
        const items=await Promise.all(prior.outputs.map(async source=>{const body=await read(source);return {...source,assistant:card.name,body,han:countHan(body),sha256:hash(body)};}));outputs.push(...items);
        if(card.name==='全书与设定助手'){const corpus=items.map(item=>item.body).join('\n').replaceAll('*','');for(const label of ['主角姓名','同伴姓名','对手姓名','核心物品','能力名称','能力代价','主要势力','主要地点']){const value=new RegExp(label+'[：:]([^\\n\\r]+)','u').exec(corpus)?.[1]?.trim();assert(value);facts[label]=value;}}
      }else if(prior.status==='failed')await dispatch('ai.collaboration.retry@1',{runId:recovered.run!.id,cardId:card.id});}
      report.facts=facts;
      await dispatch('ai.collaboration.control@1',{runId:recovered.run!.id,action:'resume'});
    }else{
    const initial = await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
    await dispatch('selection.set', { ids: initial.map(n => n.id) }); await dispatch('selection.delete');
    await dispatch('node.create', { title: '人物设定', body: '废弃的同名资料：主角叫旧名字。此节点未连接，不应进入任何模型请求。', x: -500, y: 100 });
    if(option('scenario','guarded')!=='legacy'){const brief=await dispatch<{id:string}>('node.create',{title:'创作约束',body:novelBrief,x:-500,y:400});for(const task of tasks)task.inputNodeIds=[brief.id];}
    await dispatch('ai.collaboration.plan@1', { version: 1, expectedRevision: 0, concurrency: 2, tasks });
    const graph = (await state()).graph;
    for (const [i, card] of graph.cards.entries()) {
      const stage = i === 0 ? 0 : i < 5 ? i % 2 === 1 ? 1 : 2 : 3;
      await dispatch('ai.collaboration.move@1', { cardId: card.id, x: 80 + stage * 760, y: 100 + (i === 0 ? 0 : i < 5 ? Math.floor((i - 1) / 2) : i - 5) * 900 });
    }
    await dispatch('ai.collaboration.start@1');
    }
    const deadline = Date.now() + 25 * 60_000;
    while (Date.now() < deadline) {
      const current = await state(), run = current.run!;
      const status = Object.values(run.tasks).map(t => t.status).join(',');
      if (status !== lastStatus) { lastStatus = status; console.log(JSON.stringify({ event: 'state', tasks: current.graph.cards.map(c => ({ name: c.name, status: run.tasks[c.id]?.status })) })); await flush(); }
      for (const card of run.graph.cards) {
        const result = run.tasks[card.id]!;
        if (result.status === 'failed') throw new Error(card.name + ': ' + result.error);
        if (!['review','published'].includes(result.status) || inspected.has(result.attempt)) continue;
        inspected.add(result.attempt);
        const items = await Promise.all(result.outputs.map(async source => { const body = await read(source); return { ...source, assistant: card.name, body, han: countHan(body), sha256: hash(body) }; }));
        const usage = await kernel.capabilities.request<AITaskUsageSnapshot>('ai.provider.taskUsage@1', { taskId: result.attempt });
        attempts.push({ assistant: card.name, attempt: result.attempt, inputs: result.inputs, outputs: items, usage,quality:result.quality,sequence:result.sequence });
        assert(items.every(item => !/验收标记|测试标记|O-8|P-8/u.test(item.body)), 'Model inserted test markers');
        const prose = card.name.includes('正文');
        if (prose && items.some(item => item.han < 2100)) {
          const count = (tries.get(card.id) ?? 0) + 1; tries.set(card.id, count);
          console.log(JSON.stringify({ event: 'length-failed', assistant: card.name, han: items[0]!.han, retry: count }));
          await flush(); if (count > 1) throw new Error(card.name + ' remains below 2100 Han characters');
          await dispatch('ai.collaboration.retry@1', { runId: run.id, cardId: card.id }); continue;
        }
        if (card.name === '全书与设定助手') {
          const corpus = items.map(i => i.body).join('\n').replaceAll('*', '');
          for (const label of ['主角姓名', '同伴姓名', '对手姓名', '核心物品', '能力名称', '能力代价', '主要势力', '主要地点']) {
            const value = new RegExp(label + '[：:]([^\\n\\r]+)', 'u').exec(corpus)?.[1]?.trim(); assert(value, 'Missing canon field: ' + label); facts[label] = value;
          }
          report.facts = facts;
        }
        if (prose) {
          assert(items[0]!.body.includes(facts['主角姓名']!),card.name+' missing protagonist');
          checks.push({assistant:card.name,literalCanonPresence:Object.fromEntries(Object.entries(facts).map(([name,value])=>[name,items[0]!.body.includes(value)])),requiresSemanticReview:true});
        }
        for (const parentId of card.upstreamIds) {
          const parent = run.tasks[parentId]!; assert.equal(parent.status, 'published');
          for (const step of result.sequence?.completed ?? [undefined]) {
            const snapshot = step ? { ...result, sequence: {version:1 as const,completed:result.sequence!.completed.slice(0,step.index)} } : result;
            for (const source of collaborationParentSources(card,snapshot,parentId,parent.outputs)) assert((step?.inputs??result.inputs).some(input => input.id === source.id && input.revision === source.revision && input.length === source.length), 'Missing inherited real node');
          }
        }
        outputs.push(...items); checks.push({ assistant: card.name, attempt: result.attempt, exactInputBindings: true, outputs: items.map(i => ({ id: i.id, title: i.title, han: i.han, sha256: i.sha256 })) });
        if(result.status==='review')await dispatch('ai.collaboration.publish@1', { runId: run.id, cardId: card.id, attempt: result.attempt });
        if(card.qualityGate)assert.equal(result.quality?.passed,true,'Missing production quality gate receipt');
        const source = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
        assert(secrets.every(secret => !JSON.stringify(source.document).includes(secret)), 'Secret in project document');
        await writeFile(directory + '/小说协作.e8', new Uint8Array(await (await serializeProject(source)).arrayBuffer()));
        await writeFile(directory + '/小说成果.md', outputs.map(item => '# ' + item.title + '\n\n' + item.body).join('\n\n---\n\n'));
        await flush(); console.log(JSON.stringify({ event: 'published', assistant: card.name, outputs: items.map(i => ({ title: i.title, han: i.han })) }));
      }
      if ((await state()).run?.state === 'completed'&&Object.values((await state()).run!.tasks).every(task=>inspected.has(task.attempt))) break;
      await pause(200);
    }
    const done = await state(); assert.equal(done.run?.state, 'completed', 'Live novel deadline exceeded');
    assert.equal(outputs.filter(o => o.title.endsWith('正文')).length, 4); assert.equal(outputs.length, 18);
    assert(requests.every(r => !JSON.stringify(r.messages).includes('废弃的同名资料')), 'Unbound decoy leaked to model');
    const links = collaborationLinks(done.graph, done.run);
    report.linkCounts = { upstream: links.filter(l => l.kind === 'upstream').length, input: links.filter(l => l.kind === 'input').length, output: links.filter(l => l.kind === 'output').length };
    report.completedAt = new Date().toISOString(); report.completed = true; report.outputCounts = { textNodes: outputs.length, prose: 4 };
    const project = await parseProject(new Blob([await readFile(directory + '/小说协作.e8')]));
    const fresh = new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(), createAIAssistantPlugin()], { persistenceLaunchPolicy: 'memory-only' });
    try {
      await fresh.start(); await fresh.router.dispatch('system.document.replace', project, 'core.test');
      const reopened = await fresh.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
      assert.equal(reopened.run?.state, 'completed'); assert.equal(collaborationLinks(reopened.graph, reopened.run).length, links.length);
      report.reopenPassed = true;
    } finally { for (const p of fresh.plugins.list().reverse()) if (p.status === 'active') await fresh.plugins.stop(p.id); }
    console.log(JSON.stringify({ event: 'complete', directory, proseHan: outputs.filter(o => o.title.endsWith('正文')).map(o => o.han), linkCounts: report.linkCounts }));
  } catch (error) {
    report.completed = false; report.error = clean(String(error instanceof Error ? error.message : error));
    console.log(JSON.stringify({ event: 'failed', error: report.error, directory })); process.exitCode = 1;
    try{const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');assert(secrets.every(secret=>!JSON.stringify(source.document).includes(secret)));await writeFile(directory+'/小说协作.e8',new Uint8Array(await(await serializeProject(source)).arrayBuffer()));}catch{/* Original failure remains in the report. */}
  } finally {
    await Promise.allSettled([...audits]); await flush();
    for (const p of kernel.plugins.list().reverse()) if (p.status === 'active') await kernel.plugins.stop(p.id);
    globalThis.fetch = originalFetch;
  }
}

import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
/** Package a real completed run without changing generated text or replaying model responses. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { collaborationLinks } from '../src/plugins/ai-assistant/collaboration-canvas.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { isTitleConnection } from '../src/protocols/connections.ts';
import { parseProject, serializeProject } from '../src/plugins/import-export/codec.ts';
import type { CollaborationSource, CollaborationState, CollaborationTask } from '../src/protocols/ai-collaboration.ts';
import type { ContentSummary } from '../src/protocols/content.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import type { ConnectionGraphSnapshot } from '../src/protocols/connections.ts';
import { collaborationParentSources } from '../src/plugins/ai-assistant/collaboration-sequence.ts';
import {parseCollaborationJSON} from '../src/plugins/ai-assistant/collaboration-format.ts';

const manager = process.argv.includes('--manager'), roles = manager || process.argv.includes('--roles');
const directory = resolve(process.argv.find(arg=>arg.startsWith('--output='))?.slice(9) ?? (manager ? 'artifacts/validation/2026-11-24-manager' : roles ? 'artifacts/validation/2026-11-24-reusable-roles' : 'artifacts/validation/2026-11-24-continuity-fixed'));
const auditCanvas=process.argv.includes('--canvas-audit');
const history = manager ? (process.argv.find(arg=>arg.startsWith('--history='))?.slice(10)??'thirteenth,twentieth,twenty-second').split(',').map(name=>'local-data/manager-real-2026-11-24-'+name) : roles ? ['local-data/reusable-roles-real-2026-11-24-first','local-data/reusable-roles-real-2026-11-24-second'] : ['local-data/novel-consistency-2026-11-24-sixth','local-data/novel-consistency-2026-11-24-seventh'];
interface WireSource extends CollaborationSource { sha256: string; exactWireMatch: boolean }
interface RecordedRequest {
  kind: string; sequence: number; sources: WireSource[]; messages: Array<{ role: string; content: string }>;
  sourceExcerpts?:Array<{source:CollaborationSource;quotes:string[]}>;
  responseText?: string; status?: number; [key: string]: unknown;
}
interface CanvasWrite {token:string;action:string;id:string;revision:number;length:number;sha256:string}
const reports = await Promise.all(history.map(async name => JSON.parse(await readFile(`${name}/report.json`, 'utf8')) as { requests: RecordedRequest[]; model: string;contextWindowTokens?:number;canvasCommands?:Array<Record<string,unknown>>;canvasWrites?:CanvasWrite[] }));
const requests = reports.flatMap((report, index) => report.requests.map(request => {
  const response=request.response as {choices?:Array<{message?:{content?:string}}>}|undefined;
  return { ...request, segment: history[index],kind:request.kind==='worker'?'generation':request.kind,responseText:request.responseText??response?.choices?.[0]?.message?.content };
}));
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const han = (value: string) => (value.match(/\p{Script=Han}/gu) ?? []).length;
const createKernel = () => new ApplicationKernel([createTextNodePlugin(), createSelectionPlugin(), createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(), createAIAssistantPlugin()], { persistenceLaunchPolicy: 'memory-only' });
const kernel = createKernel();
const dispatch = <T = unknown>(type: string, payload?: unknown) => kernel.router.dispatch<T>(type, payload, 'core.test');
const state = () => kernel.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
const read = async (source: CollaborationSource) => {
  const chunks: string[] = [];
  for (let start = 0; start < source.length; start += 8192) {
    const part = await kernel.capabilities.request<{ text: string; revision: number }>('content.read@1', { nodeId: source.id, start, length: Math.min(8192, source.length - start) });
    assert.equal(part.revision, source.revision); chunks.push(part.text);
  }
  return chunks.join('');
};
try {
  await mkdir(directory, { recursive: true }); await kernel.start();
  await dispatch('system.document.replace', await parseProject(new Blob([await readFile(history.at(-1)! + (manager ? '/经理写作协作.e8' : '/小说协作.e8'))])));
  const initial = await state(); assert.equal(initial.run?.state, 'completed');
  if(manager){
    assert.equal(initial.graph.cards.length,4);
    const foundation=initial.graph.cards.find(card=>card.outputTitles.length===8)!;assert(foundation);assert(!foundation.sequence);
    const canonIds=initial.run!.tasks[foundation.id]!.outputs.map(source=>source.id);
    for(const card of initial.graph.cards.filter(card=>card.id!==foundation.id)){
      assert(card.sequence);assert(card.upstreamIds.includes(foundation.id),'Shared settings must be directly bound, not merely mentioned');
      for(const work of initial.run!.tasks[card.id]!.sequence!.completed)assert(canonIds.every(id=>work.inputs.some(source=>source.id===id)),'All shared settings must be in the actual input of each work item');
    }
  }
  const summaries = await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
  const decoys = summaries.filter(node => node.preview.startsWith('废弃的同名资料'));
  assert.equal(decoys.length, manager ? 0 : 1);
  if(decoys.length){await dispatch('selection.set', { ids: decoys.map(node => node.id) }); await dispatch('selection.delete');}
  const cleanSummaries = await kernel.capabilities.request<ContentSummary[]>('content.summaries@1');
  assert.equal(cleanSummaries.length, 19); // Ordinary brief + 18 model-created results.
  const brief = cleanSummaries.find(node => node.title.startsWith('创作约束'))!; assert(brief);
  await dispatch('node.move', { id: brief.id, x: -400, y: 100 });
  const outputs: Array<CollaborationSource & { assistant: string; body: string; han: number; sha256: string }> = [];
  const accepted = [];
  const sourceAudits = [];
  for (const [cardIndex, card] of initial.graph.cards.entries()) {
    const task: CollaborationTask = initial.run!.tasks[card.id]!;
    assert.equal(task.status, 'published'); assert.equal(task.quality?.passed, true);
    const bodies = await Promise.all(task.outputs.map(read));
    for (const [index, source] of task.outputs.entries()) {
      const body = bodies[index]!;
      assert(!/验收标记|测试标记|O-8|P-8/u.test(body));
      outputs.push({ ...source, assistant: card.name, body, han: han(body), sha256: digest(body) });
    }
    for (const work of task.sequence?.completed ?? [{ index:0,attempt:task.attempt,inputs:task.inputs,outputs:task.outputs,quality:task.quality }]) {
    assert.equal(work.quality?.passed, true);
    const finalChecks = work.quality!.checks.filter(check => check.round === Math.max(...work.quality!.checks.map(check => check.round)));
    assert(finalChecks.some(check => check.focus === 'facts' && check.passed)); assert(finalChecks.some(check => check.focus === 'requirements' && check.passed));
    const workBodies = await Promise.all(work.outputs.map(read));
    const matched = requests.filter(request => {
      if (request.kind !== 'generation' || request.status !== 200 || !request.responseText) return false;
      if (workBodies.length === 1) return request.responseText === workBodies[0];
      try { return JSON.stringify((parseCollaborationJSON(request.responseText) as { outputs: Array<{ body: string }> }).outputs.map(item => item.body)) === JSON.stringify(workBodies); } catch { return false; }
    }).at(-1);
    assert(matched, 'Saved result must equal an actual production response: ' + card.name);
    // Bounded repairs retain the entire preceding draft, with either cited sources
    // or no repeated sources. Trace actual responses rather than claiming a repair
    // request itself received sources it did not receive.
    let evidenceRequest=matched;const repairChain=[];
    while(evidenceRequest.sources.length!==work.inputs.length){
      assert(repairChain.length<4,'Repair derivation must be bounded');
      const lengthRewrite=evidenceRequest.messages[0]?.content.startsWith('协作篇幅修订');
      assert(lengthRewrite||evidenceRequest.messages[0]?.content.includes('协作定向修订'),'Only explicit bounded repairs may omit repeated sources');
      const repair=evidenceRequest;let draft:string[]|undefined;
      if(!lengthRewrite){const feedback=repair.messages.find(message=>message.content.includes('上一版候选：\n'))!;assert(feedback);draft=(JSON.parse(feedback.content.split('上一版候选：\n')[1]!.split('\n问题清单：\n')[0]!) as Array<{body:string}>).map(item=>item.body);}
      const antecedent=requests.slice(0,requests.indexOf(repair)).filter(request=>{
        if(request.kind!=='generation'||!request.responseText)return false;
        if(lengthRewrite)return repair.messages.some(message=>message.content.endsWith('\n'+request.responseText));
        if(draft!.length===1)return request.responseText===draft![0];
        try{return JSON.stringify((parseCollaborationJSON(request.responseText) as {outputs:Array<{body:string}>}).outputs.map(item=>item.body))===JSON.stringify(draft);}catch{return false;}
      }).at(-1);
      assert(antecedent,'A repair must retain its exact, actual source draft');
      repairChain.push({kind:lengthRewrite?'length-rewrite':'cited-source-repair',request:[repair.segment,repair.sequence],draftFrom:[antecedent.segment,antecedent.sequence]});evidenceRequest=antecedent;
    }
    assert.equal(evidenceRequest.sources.length, work.inputs.length);
    for (const source of work.inputs) {
      const sent: WireSource | undefined = evidenceRequest.sources.find(item => item.id === source.id); assert(sent);
      assert.equal(sent.revision, source.revision); assert.equal(sent.length, source.length);
      assert.equal(sent.relation,source.relation);
      assert.equal(sent.exactWireMatch, true); assert.equal(sent.sha256, digest(await read(source)));
      sourceAudits.push({ assistant: card.name, request: [evidenceRequest.segment, evidenceRequest.sequence], ...sent });
    }
    for (const parentId of card.upstreamIds) {
      const parent: CollaborationTask = initial.run!.tasks[parentId]!; assert.equal(parent.status, 'published');
      const snapshot = task.sequence ? { ...task, sequence: {version:1 as const,completed:task.sequence.completed.slice(0,work.index)} } : task;
      assert(collaborationParentSources(card,snapshot,parentId,parent.outputs).every(source => work.inputs.some(input => input.id === source.id && input.revision === source.revision && input.length === source.length)));
    }
    accepted.push({ assistant: card.name, item:work.index, attempt: work.attempt, request: [matched.segment, matched.sequence], ...repairChain.length?{repairChain}:{}, inputs: work.inputs, outputs: work.outputs, quality: work.quality });
    }
    // Presentation-only moves do not revise text or replace model output.
    const number = /第(\d)卷第(\d)章/u.exec(card.name), volume = /第(\d)卷/u.exec(card.name);
    const row = number ? (Number(number[1]) - 1) * 2 + Number(number[2]) - 1 : volume ? (Number(volume[1]) - 1) * 2 : 0;
    const x = roles ? [80,1000,1800,2600][cardIndex]! : card.name === '全书与设定助手' ? 80 : card.name.includes('正文') ? 2600 : card.name.includes('章纲') ? 1800 : 1000;
    await dispatch('ai.collaboration.move@1', { cardId: card.id, x, y: 100 + row * 800 });
    for (const [index, source] of task.outputs.entries()) await dispatch('node.move', { id: source.id, x: x + 400, y: 100 + row * 800 + index * (roles && cardIndex ? 800 : 400) });
  }
  assert.equal(outputs.length, 18);
  assert.equal(sourceAudits.length,110);
  const prose = outputs.filter(output => output.title.endsWith('正文'));
  assert.equal(prose.length, 4); assert(prose.every(output => output.han >= 2100));
  if(process.argv.includes('--strict-prose'))for(const output of prose)assert(!/能力设定|任务要求|章纲规定|本章功能|没有新的谜团|故事结束了/u.test(output.body),'Story contains authoring/reference wording: '+output.title);
  // Audit all review/repair requests too, including the rejected sixth-segment candidates.
  for (const request of requests) {
    assert(!JSON.stringify(request.messages).includes('废弃的同名资料'));
    for (const source of request.sources) assert.equal(source.sha256, digest(await read(source)));
    for(const item of (request.sourceExcerpts??[]) as Array<{source:CollaborationSource;quotes:string[]}>){const body=await read(item.source);assert(item.quotes.every(quote=>body.includes(quote)));}
  }
  const final = await state(), links = collaborationLinks(final.graph, final.run);
  const linkCounts = { upstream: links.filter(link => link.kind === 'upstream').length, input: links.filter(link => link.kind === 'input').length, output: links.filter(link => link.kind === 'output').length };
  if(manager){assert.equal(linkCounts.output,18);assert.equal(linkCounts.upstream,initial.graph.cards.reduce((sum,card)=>sum+card.upstreamIds.length,0));assert(linkCounts.input>=18);}
  else assert.deepEqual(linkCounts, roles ? {upstream:6,input:43,output:18} : { upstream: 29, input: 110, output: 18 });
  assert.equal((await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.displayGraph@1')).connections.length, links.length);
  let canvasAudit:Record<string,unknown>|undefined;
  if(auditCanvas){
    const commands:Array<Record<string,unknown>>=reports.flatMap((report,index)=>(report.canvasCommands??[]).map(command=>({...command,segment:history[index]})));
    const writes=reports.flatMap(report=>report.canvasWrites??[]);
    const raw=await kernel.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');
    assert.deepEqual(await kernel.capabilities.requestAll('connections.projection@1'),[]);
    assert.equal(raw.connections.length,links.length);
    const lineAudit=links.map(link=>{const edge=raw.connections.find(edge=>edge.from.nodeId===link.from&&edge.to.nodeId===link.to);assert(edge);assert.equal(isTitleConnection(edge),link.relation==='insert');const command=commands.find(command=>command.status==='applied'&&(command.actions as Array<{type:string;id?:string}>|undefined)?.some(action=>action.type==='create-connection'&&action.id===edge.id));assert(command,'No actual canvas command created edge '+edge.id);return {id:edge.id,from:link.from,to:link.to,kind:link.kind,relation:link.relation,line:isTitleConnection(edge)?'dashed':'solid',commandToken:command.token};});
    const outputWrites=outputs.map(output=>{const write=writes.find(write=>write.id===output.id&&write.revision===output.revision&&write.length===output.length&&write.sha256===output.sha256);assert(write,'No actual canvas write for '+output.title);assert(commands.some(command=>command.token===write.token&&command.status==='applied'));return {...write,title:output.title};});
    for(const card of initial.graph.cards.filter(card=>card.outputTitles.length!==8))for(const work of initial.run!.tasks[card.id]!.sequence!.completed){const foundation=initial.run!.tasks[initial.graph.cards.find(card=>card.outputTitles.length===8)!.id]!;for(const source of foundation.outputs.slice(1)){assert(work.inputs.some(input=>input.id===source.id&&input.relation==='insert'),'Inserted settings must be in actual downstream inputs');}}
    canvasAudit={commands,writes,outputWrites,lineAudit,solid:lineAudit.filter(edge=>edge.line==='solid').length,dashed:lineAudit.filter(edge=>edge.line==='dashed').length,rawConnections:raw.connections.length,noAIProjection:true,allGeneratedNodesUsedCanvasCommand:true};
    await writeFile(directory+'/canvas-commands.json',JSON.stringify(canvasAudit,null,2));
  }
  const project = await kernel.router.ask<ProjectSource>('system.project.source', undefined, 'core.test');
  // Usage receipts may retain a model/profile id, but credentials never belong in book data.
  assert(!/"(?:authorization|apiKey|sessionKey)"\s*:\s*"[^"]+"/iu.test(JSON.stringify(project.document)));
  const book = new Uint8Array(await (await serializeProject(project)).arrayBuffer());
  await writeFile(directory + '/多卷小说协作.e8', book);
  await writeFile(directory + '/小说全文与设定.md', '# 创作约束\n\n' + await read({ ...brief, kind: 'text' }) + '\n\n---\n\n' + outputs.map(output => '# ' + output.title + '\n\n' + output.body).join('\n\n---\n\n'));
  const fresh = createKernel();
  try {
    await fresh.start(); await fresh.router.dispatch('system.document.replace', await parseProject(new Blob([book])), 'core.test');
    const reopened = await fresh.router.ask<CollaborationState>('ai.collaboration.state@1', undefined, 'core.test');
    assert.equal(reopened.run?.state, 'completed'); assert.equal(collaborationLinks(reopened.graph, reopened.run).length, links.length);
    assert.deepEqual(reopened.run?.tasks, JSON.parse(JSON.stringify(final.run?.tasks)));
    for(const output of outputs){let body='';for(let start=0;start<output.length;start+=8192){const part=await fresh.capabilities.request<{text:string;revision:number}>('content.read@1',{nodeId:output.id,start,length:Math.min(8192,output.length-start)});assert.equal(part.revision,output.revision);body+=part.text;}assert.equal(digest(body),output.sha256,'Saved/reopened text changed: '+output.title);}
    if(auditCanvas){const reopenedGraph=await fresh.capabilities.request<ConnectionGraphSnapshot>('connections.graph@1');assert.equal(reopenedGraph.connections.length,links.length);for(const link of links){const edge=reopenedGraph.connections.find(edge=>edge.from.nodeId===link.from&&edge.to.nodeId===link.to);assert(edge);assert.equal(isTitleConnection(edge),link.relation==='insert');}}
  } finally { for (const plugin of fresh.plugins.list().reverse()) if (plugin.status === 'active') await fresh.plugins.stop(plugin.id); }
  const ageControl = roles ? undefined : JSON.parse(await readFile('local-data/novel-consistency-2026-11-24-age-control.json', 'utf8')) as unknown;
  const report = { version: 1, scenario: 'two-volumes-two-chapters-each', model: reports[0]!.model,
    completed: true, reopened: true, reopenedTextHashMatches:true, assistants: initial.graph.cards.length, workItems: accepted.length, generatedTextNodes: 18, ordinaryBriefNodes: 1, linkCounts,
    prose: prose.map(({ title, id, revision, han, sha256 }) => ({ title, id, revision, han, sha256 })),
    sourceAudits, accepted, ageControl,...canvasAudit?{canvasAudit}:{},
    provenance: { segments: history, contextWindows:reports.map(report=>report.contextWindowTokens??16000),continuation: history.length===1?'Fresh manager-created execution, including any bounded repairs and manager retries recorded in actual requests.':'Same saved execution resumed; published ancestors and completed sequence items retained without regeneration.', requests: requests.length },
    scope: 'Real production provider and collaboration/text owners. No browser or mock responses. The check is fallible model review, not a guarantee of literary quality.' };
  await writeFile(directory + '/report.json', JSON.stringify(report, null, 2));
  await writeFile(directory + '/actual-requests.json', JSON.stringify({ version: 1, requests }, null, 2));
  const controls=manager&&!auditCanvas?['quality-controls.json']:[];
  const files = ['多卷小说协作.e8', '小说全文与设定.md', 'report.json', 'actual-requests.json',...controls,...auditCanvas?['canvas-commands.json']:[]];
  await writeFile(directory + '/SHA256SUMS.txt', (await Promise.all(files.map(async file => createHash('sha256').update(await readFile(directory + '/' + file)).digest('hex') + '  ' + file))).join('\n') + '\n');
  console.log(JSON.stringify({ directory, proseHan: prose.map(output => output.han), linkCounts, sourceAudits: sourceAudits.length, requests: requests.length, reopened: true }));
} finally { for (const plugin of kernel.plugins.list().reverse()) if (plugin.status === 'active') await kernel.plugins.stop(plugin.id); }

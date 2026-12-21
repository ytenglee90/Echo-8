import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { createAIAssistantPlugin } from '../src/plugins/ai-assistant/model.ts';
import { createCanvasControlPlugin } from '../src/plugins/canvas-control/model.ts';
import { createConnectionsPlugin } from '../src/plugins/connections/model.ts';
import { createGroupsPlugin } from '../src/plugins/groups/model.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import { createSelectionPlugin } from '../src/plugins/selection/model.ts';
import { createTextNodePlugin } from '../src/plugins/text-node/plugin.ts';
import type { CollaborationSource,CollaborationState } from '../src/protocols/ai-collaboration.ts';
import type { AIGenerateRequest,AIGenerateResult } from '../src/protocols/ai.ts';
import type { ProjectSource } from '../src/protocols/files.ts';
import { nestedCanonical,seedNestedCase,type NestedPacket,type NestedRole } from './fixtures/nested-cross-workflow.ts';

test('a connected comparison source rejects a stale merged field and the native loop republishes current evidence',async t=>{
 const calls:NestedRole[]=[],comparisons:Array<{actual:string|undefined;expected:string|undefined;passed:boolean}>=[];let wrongShared=true;
 const provider={manifest:defineManifest('evidence-model','fixture',{providesCapabilities:['ai.generate@1']}),start(context:PluginContext){context.capabilities.provide<AIGenerateRequest>({key:'ai.generate@1',invoke:request=>{
  const role=/NESTED_ROLE=(\w+)/u.exec(request.messages.find(m=>m.content.startsWith('任务要求：\n'))!.content)![1] as NestedRole;calls.push(role);
  const data=JSON.parse(request.messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'))!.content.split('\n').slice(1).join('\n')) as Array<{source:CollaborationSource;text:string}>;
  const flow=data.filter(e=>e.source.relation==='flow').flatMap(e=>{try{return [JSON.parse(e.text) as NestedPacket];}catch{return [];}});
  const packet={...nestedCanonical(),role,marks:Object.assign({},...flow.map(p=>p.marks))};if(role==='left')packet.marks.L='L-222';if(role==='shared'&&wrongShared){wrongShared=false;packet.marks.L='L-135';}
  let passed=true;if(role==='checkX'){const candidate=flow.find(p=>p.role==='shared')!,expected=flow.find(p=>p.role==='cross');assert(expected,'The reviewer never received the explicitly connected current merge evidence');passed=candidate.marks.L===expected.marks.L;comparisons.push({actual:candidate.marks.L,expected:expected.marks.L,passed});packet.marks={...candidate.marks};}
  const text=['inner','checkX','checkY','outer'].includes(role)?JSON.stringify({outputs:[{body:JSON.stringify(packet)}],loopVerdict:{version:1,passed,feedback:passed?'':'共同交付的L必须沿用当前交叉合并的L-222，不能退回L-135'}}):JSON.stringify(packet);
  return {text,provider:'fixture',model:'fixture',finishReason:'stop'} satisfies AIGenerateResult;
 }});}};
 const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),provider,createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();t.after(async()=>{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);});
 const seeded=await seedNestedCase(kernel),dispatch=<T=unknown>(name:string,input?:unknown)=>kernel.router.dispatch<T>(name,input,'core.test'),state=()=>kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test');await dispatch('ai.collaboration.start@1');
 const published=new Set<string>();let final:CollaborationState|undefined;for(let n=0;n<1000;n++){
  const s=await state();assert(!Object.values(s.run!.tasks).some(t=>t.status==='failed'),JSON.stringify(s.run!.tasks));if(s.run?.state==='completed'){final=s;break;}
  for(const role of ['entry','left','shared'] as NestedRole[]){const task=s.run!.tasks[seeded.cards[role].id]!;if(task.status==='review'&&!published.has(task.attempt)){published.add(task.attempt);await dispatch('ai.collaboration.publish@1',{runId:s.run!.id,cardId:task.cardId,attempt:task.attempt});}}
  await new Promise(r=>setTimeout(r,5));
 }
 assert(final,'Workflow stalled');assert.deepEqual(comparisons.map(c=>c.passed),[false,true]);assert.equal(comparisons[0]!.actual,'L-135');assert.equal(comparisons[0]!.expected,'L-222');const out=final.run!.tasks[seeded.cards.delivery.id]!.outputs[0]!,body=JSON.parse((await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:out.id,start:0,length:8192})).text) as NestedPacket;assert.equal(body.marks.L,'L-222');assert.equal(calls.filter(r=>r==='root').length,1);assert.equal(calls.filter(r=>r==='archive').length,1);
 const before=structuredClone(final.run),count=calls.length,source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');await dispatch('system.document.replace',await parseProject(await serializeProject(source)));assert.equal(calls.length,count);assert.deepEqual((await state()).run,before);
});

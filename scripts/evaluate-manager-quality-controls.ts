/** Paid production review controls: reject a new side-character age error, accept its correction. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import {collaborationWorkCard} from '../src/plugins/ai-assistant/collaboration-sequence.ts';
import type {CollaborationState} from '../src/protocols/ai-collaboration.ts';
import {createAIProviderPlugin} from '../src/plugins/ai-provider/model.ts';
import {reviewCollaborationCandidate} from './lib/review-skill-evaluation.ts';
import type {AIGenerateRequest,AIGenerateResult} from '../src/protocols/ai.ts';
import type {AIProviderProfile} from '../src/plugins/ai-provider/types.ts';
import type {CollaborationCard} from '../src/protocols/ai-collaboration.ts';

if(!process.argv.includes('--live'))throw new Error('Use --live for paid review controls');
const config=(await readFile('artifacts/Echo-8-AI-个人配置.txt','utf8')).replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n');
const blocks=[...config.matchAll(/^【(模型连接|语义检索连接|Prompt 模板)】\s*$/gmu)];
const profiles=blocks.flatMap((block,index)=>block[1]!=='模型连接'?[]:[Object.fromEntries(config.slice(block.index!+block[0].length,blocks[index+1]?.index??config.length).split('\n').flatMap(line=>{const m=/^([^：]+)：(.*)$/u.exec(line);return m?[[m[1]!.trim(),m[2]!.trim()]]:[];}))]);
const settings=profiles[2]!,key=settings['当前平台 KEY']!;assert(key);
const profile:AIProviderProfile={id:'manager-quality-control',label:'经理检查对照',platform:settings['平台名称']!,endpoint:settings['完整接口地址']!,model:settings['模型名称']!,authentication:'bearer',apiStyle:'openai',contextWindowTokens:32768,reasoningMode:'disabled',secretPersistence:'session-only'};
const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createAIProviderPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});
const requests:Array<{request:AIGenerateRequest;result:AIGenerateResult}>=[],checks=[];
try{
  await kernel.start();await kernel.router.dispatch('aiProvider.profile.save',profile,'core.test');await kernel.router.dispatch('aiProvider.setSessionKey',{profileId:profile.id,apiKey:key},'core.test');
  const card:CollaborationCard={id:'age-control',sessionId:'age-control',name:'正文',instruction:'沿用输入的事件时间，检查正文内人物年龄是否自洽。',inputNodeIds:[],memorySourceIds:[],upstreamIds:[],outputTitles:['正文'],autoPublish:true,x:0,y:0,providerId:profile.id,agentOptions:{version:1,mode:'auto',skillIds:[]},qualityGate:{version:1,criteria:'人物年龄与明确事件距今的时间自洽，不增设时间旅行或年龄伪装。',maxRepairs:0}};
  for(const [name,body,expected]of [
    ['新增配角年龄错误','许姨事故时十七岁，现在四十二岁，正在整理往年的材料。',false],
    ['新增配角年龄修正','许姨事故时十七岁，现在二十九岁，正在整理往年的材料。',true],
  ] as const){
    const check=await reviewCollaborationCandidate({card,evidence:[{source:{id:'control-source',revision:1,title:'时间',length:'事故发生在十二年前，没有时间旅行或年龄伪装。'.length,kind:'text'},text:'事故发生在十二年前，没有时间旅行或年龄伪装。'}],bodies:[body],taskId:'manager-'+name,window:32768,round:0,focus:'facts',arithmeticOnly:true,signal:AbortSignal.timeout(120000),generate:async(request,signal)=>{const result=await kernel.capabilities.request<AIGenerateResult>('ai.generate@1',request,signal);requests.push({request,result});return result;}});
    checks.push({name,body,expected,check});console.log(JSON.stringify({name,passed:check.passed,expected,findings:check.findings}));assert.equal(check.passed,expected,name);
  }
  const book=process.argv.find(arg=>arg.startsWith('--book='))?.slice(7);
  if(book){
    await kernel.router.dispatch('system.document.replace',await parseProject(new Blob([await readFile(book)])),'core.test');
    const state=await kernel.router.ask<CollaborationState>('ai.collaboration.state@1',undefined,'core.test'),role=state.graph.cards.find(card=>card.qualityGate?.minimumHanCharacters===2100)!,task=state.run!.tasks[role.id]!,work=task.sequence!.completed[2]!;
    const read=async(source:{id:string;length:number})=>{let text='';for(let start=0;start<source.length;start+=8192)text+=(await kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:source.id,start,length:Math.min(8192,source.length-start)})).text;return text;};
    const evidence=await Promise.all(work.inputs.map(async source=>({source,text:await read(source)}))),bodies=await Promise.all(work.outputs.map(read));
    const check=await reviewCollaborationCandidate({card:{...collaborationWorkCard(role,{...task,sequence:{version:1,completed:task.sequence!.completed.slice(0,2)}}),providerId:profile.id},evidence,bodies,taskId:'real-side-age-control',window:32768,round:0,focus:'facts',arithmeticOnly:true,signal:AbortSignal.timeout(120000),generate:async(request,signal)=>{const result=await kernel.capabilities.request<AIGenerateResult>('ai.generate@1',request,signal);requests.push({request,result});return result;}});
    checks.push({name:'真实旧候选支线年龄错误',body:bodies[0]!,expected:false,check});assert.equal(check.passed,false);console.log(JSON.stringify({name:'真实旧候选支线年龄错误',passed:check.passed,findings:check.findings}));
  }
  const directory='artifacts/validation/2026-11-24-manager';await mkdir(directory,{recursive:true});
  const data=JSON.stringify({version:1,model:profile.model,checks,requests},null,2);assert(profiles.every(profile=>!profile['当前平台 KEY']||!data.includes(profile['当前平台 KEY'])));
  await writeFile(directory+'/quality-controls.json',data);
}finally{await mkdir('local-data',{recursive:true});await writeFile('local-data/manager-quality-controls-last.json',JSON.stringify({checks,requests},null,2));for(const plugin of kernel.plugins.list().reverse())if(plugin.status==='active')await kernel.plugins.stop(plugin.id);}

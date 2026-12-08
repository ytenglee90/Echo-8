/** Curate real outcomes, including rejected cases, separately from software regression gates. */
import assert from 'node:assert/strict';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';

interface LiveReport {
  passed:boolean;startedAt:string;finishedAt:string;libraryHash:string;model?:unknown;reviewModel?:unknown;
  requests:Array<{ordinal:number;status?:number;text?:string;usage?:unknown;error?:string;phase:string;style?:string;sentMessages?:unknown}>;
  phases:unknown[];limitations?:unknown;error?:string;failedPhase?:string;resumedFrom?:string;repairedFrom?:string;
  creativeLoopHistory?:unknown;finalReviewLoopHistory?:unknown;coverageLoops?:unknown;qualityMeasurements?:unknown;coveredSkillIds?:string[];
  holdouts?:Array<{ref:string;expected:boolean;result:{passed?:boolean}|unknown}>;
}
const destination=resolve('artifacts/professional-quality-acceptance'),debug=resolve('artifacts/debug');await mkdir(destination,{recursive:true});
const load=async(name:string)=>JSON.parse(await readFile(join(debug,name,'report.json'),'utf8')) as LiveReport;
const libraryHash=createHash('sha256').update(JSON.stringify(PROFESSIONAL_SKILLS)).digest('hex');
const runs=[];let physicalRequests=0,successfulResponses=0;
for(const name of (await readdir(debug)).filter(n=>n.startsWith('professional-live-')||n.startsWith('professional-quality-holdouts'))){
  let report:LiveReport;try{report=await load(name);}catch{continue;}
  const parent=report.resumedFrom??report.repairedFrom;let inherited=0;
  if(parent)inherited=(JSON.parse(await readFile(join(resolve(parent),'report.json'),'utf8')) as LiveReport).requests.length;
  const current=report.requests.slice(inherited);physicalRequests+=current.length;successfulResponses+=current.filter(r=>r.status===200).length;
  runs.push({name,model:report.model,reviewModel:report.reviewModel,passed:report.passed,newExternalPosts:current.length,inheritedPosts:inherited,successes:current.filter(r=>r.status===200).length,statuses:current.map(r=>r.status??'unknown'),error:report.error,failedPhase:report.failedPhase,sameFinalRules:report.libraryHash===libraryHash,libraryHash:report.libraryHash});
}
const gates:Record<string,unknown>={};
for(const [name,file,count]of [
  ['unit','professional-quality-unit-final.log',1259],['hosted','professional-quality-hosted-final.log',387],['portable','professional-quality-portable-final.log',176],
] as const){const text=await readFile(join(debug,file),'utf8');assert(name==='unit'?text.includes('ℹ pass '+count)&&text.includes('ℹ fail 0'):text.includes(count+' passed ('),name+' final gate not complete');gates[name]={passed:count,failed:0,log:file};}
for(const name of ['typecheck','lint']){const text=await readFile(join(debug,'professional-quality-'+name+'-final.log'),'utf8');assert(!/error TS|\d+ problems? |ELIFECYCLE/u.test(text));gates[name]='passed';}
for(const mode of ['hosted','file']){const log='professional-quality-webkit-'+mode+'-final.log',text=await readFile(join(debug,log),'utf8');assert(text.includes('3 passed ('),'WebKit '+mode+' final gate not complete');gates['webkit-'+mode]={passed:3,failed:0,log};}
gates.firefox={passed:false,classification:'environment-before-page',reason:'browserContext.newPage: _page is undefined'};
const browser=JSON.parse(await readFile(join(debug,'professional-quality-book-browser/report.json'),'utf8'));assert(browser.passed);gates.realBookReopen=browser;
const html=await readFile('artifacts/Echo-8.html'),htmlSha256=createHash('sha256').update(html).digest('hex');assert.equal(browser.htmlSha256,htmlSha256);
const calibrations=[];
for(const name of ['professional-quality-holdouts-final','professional-quality-holdouts-deepseek-final']){
  const report=await load(name);assert.equal(report.libraryHash,libraryHash);
  calibrations.push({run:name,model:report.model,cases:report.holdouts,passed:report.passed});
  await writeFile(join(destination,name+'.json'),JSON.stringify({version:1,libraryHash,model:report.model,passed:report.passed,holdouts:report.holdouts,responses:report.requests.map(({sentMessages:_,...response})=>{void _;return response;})},null,2));
}
for(const [run,target]of [['professional-live-mixed-01','跨模型流程-开发快照'],['professional-live-mixed-repair-01','操作者反馈后-仍有审稿漏检']] as const){
  const report=await load(run);await writeFile(join(destination,target+'.json'),JSON.stringify({version:1,workflowAssertionsPassed:report.passed,contentAccepted:false,libraryHash:report.libraryHash,usesEarlierDevelopmentRules:report.libraryHash!==libraryHash,model:report.model,reviewModel:report.reviewModel,phases:report.phases,creativeLoopHistory:report.creativeLoopHistory,finalReviewLoopHistory:report.finalReviewLoopHistory,qualityMeasurements:report.qualityMeasurements,responses:report.requests.map(({sentMessages:_,...response})=>{void _;return response;})},null,2));
}
for(const [run,file,target]of [
  ['professional-live-mixed-repair-01','创作协作-质检修订完成.e8','真实多角色流程-含审稿漏检.e8'],
  ['professional-live-mixed-01','全技能覆盖-验收完成.e8','20项技能覆盖-流程完成.e8'],
] as const)await writeFile(join(destination,target),await readFile(join(debug,run,file)));
for(const name of await readdir(join(debug,'professional-live-mixed-01')))if(name.startsWith('覆盖-')&&name.endsWith('.txt'))await writeFile(join(destination,name),await readFile(join(debug,'professional-live-mixed-01',name)));
for(const name of ['质检修订-表达修订.txt','质检修订-定稿复核.txt'])await writeFile(join(destination,name),await readFile(join(debug,'professional-live-mixed-repair-01',name)));
const guide=`专业技能真实模型测试记录

软件流程通过和内容审稿通过是两回事。本目录保留完整流程结果及真实漏检，不是“无人工终审也可靠”的证明。
专业技能最终版为1.1.0，默认修订2。最终规则哈希：${libraryHash}
完整20项覆盖、7卡2回线和人工改稿续跑在开发快照上完成；最终规则补充证据相关性、结论一致性与按需测量，另有匹配最终哈希的三题真实审稿对照。每个模型结果均保留，不筛掉错误拒绝。
Gemini三题均正确；DeepSeek识别两个反例，但错误拒绝了合格稿。跨模型长篇还出现了漏检和把无关动作当照顾证据。操作者（编码助手）指出问题后，模型仍只修正部分内容，故样例明确标“含审稿漏检”，不能当作全内容验收通过。
请以新HTML的内置技能和7卡示例创建新工作流。这里的已完成.e8用于复现和查看历史；重新运行前需在各卡选择自己的模型连接，导出文件不含KEY。
累计${physicalRequests}次去重外部POST尝试，其中${successfulResponses}次HTTP200。包括开发失败和服务429/503/连接中断，不等于精确付费次数或服务商账单。恢复链已扣除继承记录，不重算过去请求。
`;
await writeFile(join(destination,'使用说明.txt'),guide,'utf8');
await writeFile(join(destination,'verification.json'),JSON.stringify({version:1,softwareGatesPassed:true,contentAccepted:false,manualReviewRequired:true,htmlBytes:html.length,htmlSha256,libraryHash,physicalRequests,successfulResponses,runs,calibrations,gates},null,2));
process.stdout.write(JSON.stringify({destination,physicalRequests,successfulResponses,htmlBytes:html.length,htmlSha256})+'\n');

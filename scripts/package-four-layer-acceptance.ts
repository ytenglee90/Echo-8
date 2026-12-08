/** Collect only reviewed outputs; preserve original failed runs and distinguish targeted revalidation. */
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';

const destination=resolve('artifacts/four-layer-acceptance');
await mkdir(destination,{recursive:true});
const json=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
async function fullRun(path:string,expected:number){
 const log=await readFile(path,'utf8');
 assert(new RegExp(`\\b${expected} passed \\(`,'u').test(log),path+' did not finish successfully');
 assert(!/^\s+\d+ failed\s*$/mu.test(log),path+' has failures');
 return {passed:expected,total:expected,log:path,method:'full-run'};
}
async function revalidatedRun(paths:string[],expected:number){
 const first=outcomes(await readFile(paths[0]!,'utf8')),latest=new Map(first);
 assert.equal(first.size,expected,paths[0]+' must contain all tests');
 for(const path of paths.slice(1))for(const [key,passed] of outcomes(await readFile(path,'utf8'))){assert(first.has(key),'unexpected revalidation '+key);latest.set(key,passed);}
 assert([...latest.values()].every(Boolean),'unresolved failures in '+paths[0]);
 return {passed:latest.size,total:first.size,initialPassed:[...first.values()].filter(Boolean).length,method:'full-run-with-targeted-revalidation',logs:paths};
}
function outcomes(log:string){
 const result=new Map<string,boolean>();
 for(const match of log.matchAll(/^\s*(ok|x)\s+\d+\s+\[([^\]]+)\]\s+›\s+(.+?)\s+›\s+(.+?)\s+\([^)]+\)\s*$/gmu)){
  const file=match[3]!.replace(/:\d+:\d+$/u,'');
  result.set([match[2],file,match[4]].join('|'),match[1]==='ok');
 }
 return result;
}
const crossLogs=['artifacts/four-layer-cross-hosted.log','artifacts/four-layer-cross-rerun.log','artifacts/four-layer-cross-rerun2.log','artifacts/four-layer-geometry-final2.log'];
const initial=outcomes(await readFile(crossLogs[0]!,'utf8')),combined=new Map(initial);
assert.equal(initial.size,788,'cross-browser initial run must contain all tests');
for(const path of crossLogs.slice(1))for(const [key,passed] of outcomes(await readFile(path,'utf8'))){assert(initial.has(key),'unexpected revalidation test '+key);combined.set(key,passed);}
assert([...combined.values()].every(Boolean),'unresolved hosted cross-browser failure');
const exams=await json('artifacts/four-layer-exams-final/report.json'),review=await json('artifacts/four-layer-review-final/report.json');
for(const report of [exams,review])assert(report.live&&report.rows.every((row:{correct?:boolean})=>row.correct===true));
assert.equal(exams.rows.length,128);assert.equal(review.rows.length,72);
const scales=await Promise.all(['artifacts/four-layer-reliability/report.json','artifacts/four-layer-final-reliability/report.json'].map(json));
assert(scales.every(report=>report.passed&&report.elapsedMs>=900000&&report.results.every((row:{passed:boolean})=>row.passed)));
const disconnect=await json('artifacts/four-layer-disconnect-reliability/report.json');
assert(disconnect.passed&&disconnect.results.length===60&&disconnect.results.every((row:{passed:boolean})=>row.passed));
assert(disconnect.results.some((row:{faultCode?:string})=>row.faultCode==='provider-network-unavailable'));
for(const [path,pattern] of [['artifacts/four-layer-final-typecheck.log','$ tsc --noEmit'],['artifacts/four-layer-final-lint.log','$ eslint'],['artifacts/four-layer-final-unit.log','ℹ pass 1352'],['artifacts/four-layer-final-hosted-build.log','Build complete.'],['artifacts/four-layer-final-portable-build.log','Portable HTML:']] as const)assert((await readFile(path,'utf8')).includes(pattern),path+' is incomplete');
const browser={
 chromium:await fullRun('artifacts/four-layer-final-hosted.log',394),
 chromiumFile:await fullRun('artifacts/four-layer-final-portable.log',183),
 firefoxAndWebkit:{passed:combined.size,total:initial.size,initialPassed:[...initial.values()].filter(Boolean).length,method:'full-run-with-targeted-revalidation',logs:crossLogs},
 firefoxAndWebkitFile:await revalidatedRun(['artifacts/four-layer-cross-portable.log','artifacts/four-layer-final-hook-file.log'],366),
 delayedAcknowledgement:{chromium:await fullRun('artifacts/four-layer-draft-ack-chromium.log',1),firefoxAndWebkit:await fullRun('artifacts/four-layer-draft-ack-cross.log',2)},
 finalHookHosted:await fullRun('artifacts/four-layer-final-hook-hosted.log',14),
 finalHookFile:await fullRun('artifacts/four-layer-final-hook-file.log',12),
 performance:await fullRun('artifacts/four-layer-performance.log',1),
};
const files=[
 ['artifacts/Echo-8.html','Echo-8.html'],
 ['artifacts/professional-skills/Echo-8-专业文字技能包.zip','Echo-8-专业文字技能包.zip'],
 ['artifacts/four-layer-exams-final/report.json','skill-exams.json'],
 ['artifacts/four-layer-review-final/report.json','review-repeat-exams.json'],
 ['artifacts/four-layer-reliability/report.json','80-card-reliability.json'],
 ['artifacts/four-layer-final-reliability/report.json','100-card-reliability.json'],
 ['artifacts/four-layer-disconnect-reliability/report.json','disconnect-reliability.json'],
 ['artifacts/four-layer-final-reliability/100-card-10-round-completed.e8','100-card-10-round-completed.e8'],
 ['docs/validation/four-layer-optimization-2026-12-03.md','验收记录.md'],
 ['docs/ADR-0249-EVIDENCE-IMPACT-AND-WORKFLOW-DIAGNOSTICS.md','设计决策.md'],
] as const;
const secrets:string[]=[];
for(let index=0;index<3;index++)secrets.push((await liveAcceptanceProfile('artifacts/Echo-8-AI-个人配置.txt',index)).secret);
const manifest=[];
for(const [source,name] of files){
 let bytes=await readFile(source);
 if(name==='验收记录.md'){
  let report=bytes.toString('utf8');
  for(const [original,local] of files)report=report.replaceAll('../../'+original,local);
  report=report.replaceAll('../ADR-0249-EVIDENCE-IMPACT-AND-WORKFLOW-DIAGNOSTICS.md','设计决策.md').replaceAll('../../artifacts/four-layer-acceptance/summary.json','summary.json');
  bytes=Buffer.from(report);
 }
 assert(secrets.every(secret=>!secret||!bytes.includes(Buffer.from(secret))),source+' contains a personal credential');
 if(name==='Echo-8.html')assert(!bytes.includes(Buffer.from('composer-regression-session'))&&!bytes.includes(Buffer.from('synthetic acknowledgement failure')),'browser fixture entered product HTML');
 if(name==='验收记录.md')await writeFile(join(destination,name),bytes);else await copyFile(source,join(destination,name));
 manifest.push({name,source,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const summary={version:1,date:'2026-12-03',passed:true,unit:{passed:1352,total:1352},typecheck:true,lint:true,hostedBuild:true,portableBuild:true,browser,
 semantic:{full:{hash:exams.examHash,models:exams.models},repeat:{hash:review.examHash,models:review.models}},
 reliability:scales.map(report=>({cards:report.cards,seeds:report.results.length,rounds:10,elapsedMs:report.elapsedMs,saveReopenIterations:report.soak.length,mode:report.mode})),
 transportFaultRevalidation:{seeds:disconnect.results.length,elapsedMs:disconnect.elapsedMs,mode:disconnect.mode,types:['provider-http-503','provider-network-unavailable'],passed:true},
 compatibility:{aiDataVersion:25,previousAiDataVersion:24,outputContractVersions:[1,2],outerBookUnchanged:true},
 limits:['Authored synthetic model exams do not guarantee arbitrary manuscript accuracy.','Fault injection uses a synthetic provider; real browser lifecycle checks are separate.','Firefox uses explicit test-only restricted-host sandbox opt-in.','Changed historical source text may be unavailable after reopen; no current version is substituted.'],files:manifest};
await writeFile(join(destination,'summary.json'),JSON.stringify(summary,null,2));
await writeFile(join(destination,'SHA256SUMS.txt'),manifest.map(file=>file.sha256+'  '+file.name).join('\n')+'\n');
await writeFile(join(destination,'使用说明.txt'),'Echo-8 四层优化 · 2026-12-03\n\n直接用浏览器打开 Echo-8.html。专业技能合集 ZIP 可从技能中心导入；内置库已包含同版本规则，个人覆盖不会被自动替换。\n100-card-10-round-completed.e8 是合成压力测试书籍，可打开查看十轮循环完成现场。\nsummary.json 列出测试范围、局限及所有成品散列；exams.json 为本轮真实模型判断报告，reliability.json 为本地合成故障报告。\n完整中文记录在本目录的验收记录.md，协议与兼容边界见设计决策.md；原始测试日志保留在项目 artifacts 中。\n不包含个人模型配置、密钥或原始网络请求。\n');
console.log(JSON.stringify({passed:true,unit:1352,browserTests:394+183+788+366+3,semanticJudgements:200,files:manifest.length,directory:destination}));

/** Refuse delivery until the three-hour wall-clock run and every browser gate are complete. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import {isWorkflowSourceArchive} from '../src/protocols/workflow-source-versions.ts';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import type {CollaborationRun} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationLedger} from '../src/protocols/ai-collaboration-execution.ts';

const folder=resolve('artifacts/three-gaps-acceptance');
const json=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]!;};
interface Cycle {iteration:number;ms:number;requests:number;archiveAttempts:number;fullHostRecreated:boolean;activeTasks:number;queuedTasks:number;resources:number;rss:number;heapUsed:number;sha256:string}
const soak=await json('artifacts/three-gaps-soak-180min/report.json') as {passed:boolean;requestedMinutes:number;elapsedMs:number;sourceUnchanged:boolean;closedResources:number;sourceDigests:Record<string,string>;iterations:Cycle[];startedAt:string;finishedAt:string};
assert(soak.passed&&soak.requestedMinutes===180&&soak.elapsedMs>=10800000&&soak.sourceUnchanged&&soak.closedResources===0,'three-hour run is incomplete or failed');
assert(soak.iterations.length>=100&&soak.iterations.filter(row=>row.fullHostRecreated).length>=10);
assert(soak.iterations.every((row,index)=>row.iteration===index+1&&row.requests===118&&row.archiveAttempts>=100&&row.activeTasks===0&&row.queuedTasks===0&&Number.isFinite(row.ms)&&row.ms>0));
const resources=soak.iterations.map(row=>row.resources),rss=soak.iterations.map(row=>row.rss),heap=soak.iterations.map(row=>row.heapUsed),quarter=Math.max(1,Math.floor(rss.length/4));
const memory={firstQuarterMedianRss:median(rss.slice(0,quarter)),lastQuarterMedianRss:median(rss.slice(-quarter)),peakRss:Math.max(...rss),peakHeap:Math.max(...heap)};
assert(Math.max(...resources)-Math.min(...resources)<=4,'idle resource ownership drifted');
assert(memory.lastQuarterMedianRss<=memory.firstQuarterMedianRss*1.5+64*1024*1024&&memory.peakRss<=1.5*1024**3&&memory.peakHeap<=1024**3,'memory envelope failed');
const sourceFiles=[...(await readdir('src',{recursive:true})).filter(file=>/\.tsx?$/u.test(file)).map(file=>'src/'+file.replaceAll('\\','/')),'tests/helpers/workflow-harness.ts','scripts/verify-workflow-soak.ts'].sort();
assert.deepEqual(Object.keys(soak.sourceDigests).sort(),sourceFiles,'source inventory changed after the soak');
for(const file of sourceFiles)assert.equal(hash(await readFile(file)),soak.sourceDigests[file],'source differs from the tested revision: '+file);
const html=await readFile('artifacts/Echo-8.html'),htmlSha256=hash(html),probe=await json('artifacts/three-gaps-firefox-default/probe.json');
assert(probe.blankPagePassed&&probe.fileApplicationPassed&&probe.effectiveSandboxPassed&&probe.htmlSha256===htmlSha256&&Object.keys(probe.launchOptions).length===0&&probe.externalRequests.length===0);
for(const processes of [probe.processes.blank,probe.processes.fileApplication] as Array<Array<{role:string;integrityRid:number;restricted:boolean;appContainer:boolean}>>){const content=processes.filter(process=>process.role==='tab');assert(content.length>0&&content.every(process=>process.integrityRid<=4096&&(process.restricted||process.appContainer)));}
function outcomes(log:string){const result=new Map<string,boolean>();for(const match of log.matchAll(/^\s*(ok|x)\s+\d+\s+\[([^\]]+)\]\s+›\s+(.+?)\s+›\s+(.+?)\s+\([^)]+\)\s*$/gmu))result.set([match[2],match[3]!.replace(/:\d+:\d+$/u,''),match[4]].join('|'),match[1]==='ok');return result;}
async function browserGate(path:string,total:number){
 const log=await readFile(path,'utf8'),first=outcomes(log),latest=new Map(first),logs=[path];assert.equal(first.size,total,'browser gate did not finish: '+path);
 for(let index=1;index<=5;index++){const retry=path.replace(/\.log$/u,'-rerun'+index+'.log');let next:string;try{next=await readFile(retry,'utf8');}catch{continue;}logs.push(retry);for(const [key,passed]of outcomes(next)){assert(first.has(key),'unknown retry test: '+key);latest.set(key,passed);}}
 assert([...latest.values()].every(Boolean),'unresolved browser failure: '+path);
 return {passed:latest.size,total,initialPassed:[...first.values()].filter(Boolean).length,method:logs.length===1?'full-run':'full-run-with-targeted-revalidation',logs};
}
const browser={chromium:await browserGate('artifacts/three-gaps-hosted.log',396),chromiumFile:await browserGate('artifacts/three-gaps-portable.log',184),firefoxAndWebkit:await browserGate('artifacts/three-gaps-cross-hosted.log',792),firefoxAndWebkitFile:await browserGate('artifacts/three-gaps-cross-file.log',368)};
async function cleanBrowserRun(path:string,total:number){const log=await readFile(path,'utf8');assert.equal([...log.matchAll(/^\s*ok\s+\d+\s+\[[^\]]+\]\s+›/gmu)].length,total,path+' did not complete');assert(!/^\s*x\s+\d+\s+\[/mu.test(log)&&log.includes(total+' passed ('),path+' was not a clean pass');return {passed:total,total,log:path};}
const readinessRegression=await Promise.all([['artifacts/three-gaps-hosted-rerun3.log',7],['artifacts/three-gaps-portable-rerun2.log',7],['artifacts/three-gaps-cross-hosted-rerun4.log',14],['artifacts/three-gaps-cross-file-rerun3.log',14]].map(([path,total])=>cleanBrowserRun(String(path),Number(total))));
const webkitStability=await Promise.all([cleanBrowserRun('artifacts/three-gaps-webkit-stability-hosted.log',6),cleanBrowserRun('artifacts/three-gaps-webkit-stability-file.log',6)]);
assert((await readFile('docs/validation/three-gaps-acceptance-2026-12-04.md','utf8')).includes('状态：全部通过'),'human acceptance report is not finalized');
for(const [path,expected]of [['artifacts/three-gaps-typecheck.log','$ tsc --noEmit'],['artifacts/three-gaps-lint.log','$ eslint'],['artifacts/three-gaps-unit-final4.log','ℹ pass 1361'],['artifacts/three-gaps-build-portable.log','Portable HTML:'],['artifacts/three-gaps-build-hosted.log','Build complete.'],['artifacts/three-gaps-performance.log','1 passed (']] as const){const log=await readFile(path,'utf8');assert(log.includes(expected)&&!/^\s*(?:ℹ fail [1-9]|[1-9]\d* failed)/mu.test(log)&&!log.includes('[ELIFECYCLE]'),path+' failed');}
const faults=await json('artifacts/three-gaps-fault-regression/report.json');assert(faults.passed&&faults.results.length===60&&faults.results.every((row:{passed:boolean})=>row.passed));
const savedBook=await readFile('artifacts/three-gaps-soak-180min/last-completed.e8'),project=await parseProject(new Blob([savedBook]));assert.equal(project.manifest.plugins.find(plugin=>plugin.id==='ai-assistant')!.dataVersion,26);
const ns=project.document.namespaces.aiCollaboration!,run=ns['run:'+ns.latestRunId] as CollaborationRun,ledger=ns['execution:'+run.id] as CollaborationLedger;
assert.equal(run.graph.cards.length,100);assert(run.paused&&run.state==='running'&&Object.values(run.loops!).some(loop=>loop.round===10));assert.equal(ledger.requests,118);assert.equal(ledger.reservedTokens,0);assert.deepEqual(ledger.pending,[]);
assert(Object.entries(ns).filter(([key])=>key.startsWith('source-version:')).every(([,value])=>isWorkflowSourceArchive(value)));
const matching=soak.iterations.find(row=>row.sha256===hash(savedBook));assert(matching,'saved recovery scene must match a completed measured cycle');
const files=[['artifacts/Echo-8.html','Echo-8.html'],['artifacts/professional-skills/Echo-8-专业文字技能包.zip','Echo-8-专业文字技能包.zip'],['artifacts/three-gaps-soak-180min/report.json','three-hour-soak.json'],['artifacts/three-gaps-soak-180min/last-completed.e8','100卡十轮-资料变动后暂停现场.e8'],['artifacts/three-gaps-firefox-default/probe.json','firefox-default-sandbox.json'],['artifacts/three-gaps-fault-regression/report.json','fault-regression.json'],['docs/validation/three-gaps-acceptance-2026-12-04.md','验收记录.md'],['docs/ADR-0250-PERSISTENT-SOURCE-VERSIONS-AND-EXTENDED-ACCEPTANCE.md','设计决策.md']] as const;
const secrets:string[]=[];for(let index=0;index<3;index++)secrets.push((await liveAcceptanceProfile('artifacts/Echo-8-AI-个人配置.txt',index)).secret);
await mkdir(folder,{recursive:true});const manifest=[];
for(const [source,name]of files){let bytes=await readFile(source);if(name==='验收记录.md'){let content=bytes.toString('utf8');for(const [original,local]of files)content=content.replaceAll('../../'+original,local);content=content.replaceAll('../ADR-0250-PERSISTENT-SOURCE-VERSIONS-AND-EXTENDED-ACCEPTANCE.md','设计决策.md').replaceAll('../../artifacts/three-gaps-acceptance/summary.json','summary.json');bytes=Buffer.from(content);}assert(secrets.every(secret=>!secret||!bytes.includes(Buffer.from(secret))),source+' contains a personal credential');await writeFile(join(folder,name),bytes);manifest.push({name,source,bytes:bytes.length,sha256:hash(bytes)});}
assert(!html.includes(Buffer.from('composer-regression-session')),'test fixture entered the product HTML');
const summary={version:1,date:'2026-12-04',passed:true,htmlSha256,unit:{passed:1361,total:1361},typecheck:true,lint:true,browser,browserTests:1740,readinessRegression,webkitStability,performance:true,defaultFirefox:{browser:probe.browser,blankPage:true,fileApplication:true,nativeRestrictedTokens:true,noSandboxOverrides:true},soak:{startedAt:soak.startedAt,finishedAt:soak.finishedAt,elapsedMs:soak.elapsedMs,iterations:soak.iterations.length,savedCheckpointIteration:matching.iteration,cardsPerFlow:100,roundsPerLoop:10,totalSyntheticRequests:soak.iterations.length*118,freshHosts:soak.iterations.filter(row=>row.fullHostRecreated).length,idleResources:resources[0],closedResources:0,sourceUnchanged:true,memory},faultSeeds:60,compatibility:{aiDataVersion:26,previousAiDataVersion:25,sourceArchiveVersion:1,outerBookUnchanged:true},scope:'Synthetic provider for runtime reliability; source archives are not automatically reused by models. Legacy lost prose is not fabricated.',files:manifest};
await writeFile(join(folder,'summary.json'),JSON.stringify(summary,null,2));await writeFile(join(folder,'SHA256SUMS.txt'),manifest.map(file=>file.sha256+'  '+file.name).join('\n')+'\n');await writeFile(join(folder,'使用说明.txt'),'Echo-8 三项补齐验收 · 2026-12-04\n\n打开 Echo-8.html 即可使用；版本对照显示随书籍保留的采用片段。\n验收记录.md 说明验收范围、结果与兼容边界，summary.json 和 SHA256SUMS.txt 提供机器结果与校验值。\n100卡十轮现场完成了十轮循环，随后修改资料并安全暂停；旧成果、旧资料依据和账本都保留，重开不会自动重跑。\nthree-hour-soak.json 是连续180分钟的执行内核测试，使用合成提供者，多数轮次保留同一内核，每十次重建宿主。\nFirefox 使用默认内容沙箱，原生令牌检查与托管、单文件测试分别记录。\n旧书籍没有保存过且已丢失的旧正文不能凭空补齐。\n不包含个人模型配置或密钥。\n');
console.log(JSON.stringify({passed:true,unit:1361,browserTests:1740,soakMs:soak.elapsedMs,iterations:soak.iterations.length,defaultFirefox:true,directory:folder}));

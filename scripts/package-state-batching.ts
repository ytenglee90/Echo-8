/** Allowlisted local evidence only; no connection config, headers or private reasoning. */
import assert from 'node:assert/strict';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import {PROFESSIONAL_LIBRARY_VERSION} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
const root=resolve('artifacts/debug/state-batching-2026-12-03'),out=resolve('artifacts/state-batching-acceptance');await mkdir(out,{recursive:true});
const secrets=await Promise.all([0,1,2].map(async i=>(await liveAcceptanceProfile(resolve('artifacts/Echo-8-AI-个人配置.txt'),i)).secret));
function safe(text:string){for(const secret of secrets)assert(!secret||!text.includes(secret));assert(!/"(?:providerContinuation|thoughtSignature|reasoning_content|thought_signature)"\s*:/u.test(text));return text;}
async function save(name:string,value:unknown){await writeFile(join(out,name),safe(typeof value==='string'?value:JSON.stringify(value,null,2)));}
const phases:Array<Record<string,unknown>>=[];
for(const dir of (await readdir(root,{withFileTypes:true})).filter(x=>x.isDirectory())){
 const raw=await readFile(join(root,dir.name,'report.json'),'utf8').catch(()=>undefined);if(!raw)continue;const r=JSON.parse(safe(raw));if(!Array.isArray(r.requests))continue;
 phases.push({directory:dir.name,completed:r.completed,requests:r.requests.length,truncatedResponses:r.truncatedResponses,error:r.error,initial:r.initial,manualResume:r.manualResume,librarySha256:r.librarySha256});
 await save(dir.name+'.json',r);
}
const final=JSON.parse(await readFile(join(root,'manual-precise-completion/report.json'),'utf8'));assert.equal(final.completed,true);assert.equal(final.manualResume.completed,true);assert.equal(final.manualResume.handoffReflectsChange,true);
assert.equal(final.librarySha256,createHash('sha256').update(JSON.stringify(PROFESSIONAL_SKILLS)).digest('hex'));
for(const [path,name] of [
 ['reproduce/原失败状态卡-分批后完成.e8','原失败状态卡-修复后完成.e8'],
 ['flow/分批暂存后暂停.e8','分批暂存-暂停现场.e8'],
 ['flow-resume-repair/八卡状态流程-首次完成.e8','八卡流程-人工改稿前完成.e8'],
 ['flow-resume-repair/人工改稿-暂停待继续.e8','人工改稿-保存恢复输入.e8'],
 ['flow-resume-repair/失败现场.e8','人工改稿-修复前失败现场.e8'],
 ['manual-precise-completion/八卡状态流程-人工改稿后完整完成.e8','八卡流程-人工改稿后完整完成.e8'],
 ] as const){const bytes=await readFile(join(root,path));safe(JSON.stringify(await parseProject(new Blob([new Uint8Array(bytes)]))));await writeFile(join(out,name),bytes);}
const checkSpecs=[['unit','unit-delivery.log','ℹ pass 1309'],['hosted','hosted-final.log','390 passed'],['hosted-targeted','hosted-verified-targeted.log','10 passed'],['portable','portable-verified.log','179 passed'],['webkit','webkit-verified.log','10 passed'],['webkit-file','webkit-file-verified.log','10 passed'],['typecheck','typecheck-delivery.log','$ tsc --noEmit'],['lint','lint-delivery.log','$ eslint'],['stress','stress-delivery.log','"cards":30'],['build','build-delivery.log','Portable HTML:']];
const checks=await Promise.all(checkSpecs.map(async([name,filename,needle])=>{const log=await readFile(join(root,filename!),'utf8');assert(log.includes(needle!),filename);assert(!/\[ELIFECYCLE\]|error TS\d|✖ \d+ problem/u.test(log),filename);await save(filename!,log);return {name,passed:true,log:filename};}));
const browser=JSON.parse(await readFile(join(root,'browser-final/report.json'),'utf8'));assert.equal(browser.passed,true);assert.equal(browser.externalRequests,0);await save('browser-final.json',browser);
const firefox=await readFile(join(root,'firefox-probe.log'),'utf8');assert(firefox.includes("reading '_page'"));await save('firefox-environment.log',firefox);
const html=await readFile('artifacts/Echo-8.html');safe(html.toString('utf8'));const htmlSha256=createHash('sha256').update(html).digest('hex');assert.equal(browser.htmlSha256,htmlSha256);
const summary={version:1,date:'2026-12-03',completed:true,libraryVersion:PROFESSIONAL_LIBRARY_VERSION,html:{bytes:html.length,sha256:htmlSha256},checks,phases,recordedRequestAttempts:phases.reduce((n,p)=>n+Number(p.requests),0),manualResume:final.manualResume,browser,limitations:['真实模型验收是固定三章原稿的八卡状态、审稿与交接流程，不是外部项目的同模型盲测，也不是旧十二卡写作流程原样重跑。','修复中失败、纠错、显式重试和调用用量保留；完成只认运行 completed 和八卡 published，未将 HTTP200 或改句存在当作完成。','临时参数在中断后重新准备；已完成第1章分支不重跑，六张受影响卡按连线重跑。','Firefox 在新建页面阶段出现 Playwright _page 环境故障，未计为通过。']};
await save('summary.json',summary);process.stdout.write(JSON.stringify({directory:out,requests:summary.recordedRequestAttempts,html:summary.html,checks})+'\n');

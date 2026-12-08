/** Package only allowlisted, already-sanitized quality evidence; never include request headers/config. */
import assert from 'node:assert/strict';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {EDITORIAL_CASES,REWRITE_CASES,CHAPTER_BIBLE,CHAPTER_BRIEFS,LOCKED_MANUAL_LINE,INJECTED_CHAPTER_FAULT} from '../tests/fixtures/writing-quality-corpus.ts';
const root=resolve('artifacts/debug/writing-quality-2026-12-03'),out=resolve('artifacts/writing-quality-acceptance');await mkdir(out,{recursive:true});
const secrets=await Promise.all([0,1,2].map(async i=>(await liveAcceptanceProfile(resolve('artifacts/Echo-8-AI-个人配置.txt'),i)).secret));
const safe=(text:string)=>{for(const secret of secrets)assert(!secret||!text.includes(secret));assert(!/"(?:providerContinuation|thoughtSignature|reasoning_content|thought_signature)"\s*:/u.test(text));return text;};
const save=async(name:string,value:unknown)=>writeFile(join(out,name),safe(typeof value==='string'?value:JSON.stringify(value,null,2)),'utf8');
await save('baseline-skills.json',await readFile(join(root,'baseline-skills.json'),'utf8'));await save('corpus.json',{EDITORIAL_CASES,REWRITE_CASES,CHAPTER_BIBLE,CHAPTER_BRIEFS,LOCKED_MANUAL_LINE,INJECTED_CHAPTER_FAULT});
const phases:Array<Record<string,unknown>>=[];
for(const dir of (await readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
 const files=await readdir(join(root,dir.name)),path=files.includes('report.json')?'report.json':files.includes('progress.json')?'progress.json':undefined;if(!path)continue;
 const r=JSON.parse(safe(await readFile(join(root,dir.name,path),'utf8'))),excluded=dir.name==='paired'?'个人技能覆盖造成版本串用，排除比较':dir.name==='review'?'样本名泄漏正反例标签，中止并排除准确率':undefined;
 const counts=Object.fromEntries([...new Set((r.requests??[]).map((x:{status?:number;error?:string})=>String(x.status??(x.error?'transport-error':'unfinished'))))].map(status=>[status,r.requests.filter((x:{status?:number;error?:string})=>String(x.status??(x.error?'transport-error':'unfinished'))===status).length]));
 phases.push({directory:dir.name,model:r.model,contextWindowTokens:r.contextWindowTokens,librarySha256:r.librarySha256,completed:r.completed??false,interrupted:!files.includes('report.json'),requests:r.requests.length,statuses:counts,excluded,error:r.error,failures:r.events?.filter((e:{error?:string})=>e.error),workflowPassed:r.workflowPassed,manualResume:r.manualResume,books:files.filter(f=>f.endsWith('.e8'))});
 if(['paired-isolated','review-anonymous','review-delivery-fix','review-final','judge','chapters-manual-recovery-fixed','manual-second-completion','manual-final-budget-resume','manual-final-transport-retry'].includes(dir.name)||r.workflowPassed){const evidence={...r,requests:r.requests.map((row:Record<string,unknown>)=>Object.fromEntries(Object.entries(row).filter(([key])=>key!=="messages")))};await save(dir.name+'.json',evidence);}
 for(const name of files.filter(f=>r.workflowPassed?f.endsWith('.e8')&&!f.includes('失败'):f==='连续三章-审稿返工与状态交接.e8')){const bytes=await readFile(join(root,dir.name,name));await writeFile(join(out,name),bytes);}
 if(dir.name==='manual-final-transport-retry'&&files.includes('失败现场.e8'))await writeFile(join(out,'第二章人工修改后续跑-未完成现场.e8'),await readFile(join(root,dir.name,'失败现场.e8')));
}
const html=await readFile('artifacts/Echo-8.html');safe(html.toString('utf8'));
const checkSpecs=[['unit','quality-round-unit-final.log','ℹ pass 1299'],['hosted','quality-round-hosted-completion.log','389 passed'],['portable','quality-round-portable-completion.log','178 passed'],['typecheck','quality-round-typecheck-delivery-final.log',''],['lint','quality-round-lint-delivery-final.log',''],['webkit','quality-round-webkit-native-final.log','9 passed'],['webkit-file','quality-round-webkit-file-native-final.log','9 passed']];
const checks=await Promise.all(checkSpecs.map(async([name,log,needle])=>{const content=await readFile(resolve('artifacts/debug',log!),'utf8').catch(()=>undefined);return {name,log,passed:!!content&&(!needle||content.includes(needle))&&!/\[ELIFECYCLE\]|error TS\d|✖ \d+ problem/u.test(content)};}));
const summary={version:1,date:'2026-12-03',html:{bytes:html.length,sha256:createHash('sha256').update(html).digest('hex')},checks,phases,recordedRequestAttempts:phases.reduce((n,r)=>n+Number(r.requests),0),workflowPassed:phases.some(r=>r.workflowPassed),limitations:['固定原创合成样本，不是未见数据集。','同稿两版使用相同模型和执行器；旧技能2.0在当前执行器内运行，不是旧二进制。','无与外部三个项目的同模型盲测，不能据此宣称全面超过。','格式合规、语义依据、文学偏好与运行完成分别记录；中止及失败调用全部保留。','已记录请求数是留档尝试数，中断的内存试验可能有未落盘请求；HTTP200不等于完整可用的响应。','请求原文留在本地debug审计，交付包移除messages，不含连接配置、请求头和私密推理。']};
await save('summary.json',summary);process.stdout.write(JSON.stringify({directory:out,recordedRequestAttempts:summary.recordedRequestAttempts,workflowPassed:summary.workflowPassed,checks,html:summary.html})+'\n');

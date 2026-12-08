import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import {PROFESSIONAL_LIBRARY_VERSION} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
const output=resolve('artifacts/skill-depth-acceptance');await mkdir(join(output,'reports'),{recursive:true});
const directories=['skill-depth-live-01','skill-depth-live-02','skill-depth-live-03','skill-depth-live-deepseek-01','skill-depth-live-flash-01','skill-depth-live-04','skill-depth-live-05','skill-depth-live-deepseek-02','skill-depth-live-native-01','skill-depth-live-native-02','skill-depth-live-native-02-resume','skill-depth-live-native-02-verified'];
const sanitize=(v:unknown):unknown=>Array.isArray(v)?v.map(sanitize):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([key])=>!['providerContinuation','reasoning_content','thoughtSignature','thought_signature','reasoning'].includes(key)).map(([key,value])=>[key,sanitize(value)])):v;
const runs:Array<Record<string,unknown>>=[];let physicalRequests=0;const statuses:Record<string,number>={};
for(const directory of directories){
 const r=JSON.parse(await readFile(resolve('artifacts/debug',directory,'report.json'),'utf8'));
 const sent=r.requests.slice(r.inheritedRequests??0) as Array<{status?:number}>;physicalRequests+=sent.length;for(const row of sent)statuses[String(row.status??'transport-error')]=(statuses[String(row.status??'transport-error')]??0)+1;
 runs.push({directory,model:r.model,requests:sent.length,inheritedRequests:r.inheritedRequests??0,workflowPassed:r.workflowPassed??false,passed:r.passed,error:r.error});
 await writeFile(join(output,'reports',directory+'.json'),JSON.stringify(sanitize(r),null,2));
}
const final=JSON.parse(await readFile('artifacts/debug/skill-depth-live-native-02-verified/report.json','utf8'));assert(final.passed&&final.exactStateProjection&&final.manual.preservedPlanAndDraft);assert.equal(final.manual.requestsAdded,3);assert.equal(final.manual.adoptedState.operations.length,1);
await copyFile('artifacts/debug/skill-depth-live-native-02-verified/真实模型-技能工具与状态续跑.e8',join(output,'真实模型-状态交接与人工续跑-含内容待修项.e8'));
await copyFile('artifacts/debug/skill-depth-browser/report.json',join(output,'browser-report.json'));await copyFile('artifacts/debug/skill-depth-browser/真实模型状态交接.png',join(output,'真实模型状态交接.png'));
const html=await readFile('artifacts/Echo-8.html'),browser=JSON.parse(await readFile(join(output,'browser-report.json'),'utf8'));assert.equal(browser.htmlSha256,createHash('sha256').update(html).digest('hex'));assert.equal(browser.externalRequests,0);
const catalog=PROFESSIONAL_SKILLS.map(s=>({id:s.id,name:s.name,revision:s.revision,files:s.files.length,characters:s.instructions.length+s.files.reduce((n,f)=>n+f.text.length,0)}));
const gates:Record<string,string>={};for(const name of ['typecheck-final','lint-final','unit-final','e2e-clean','account-rerun','portable-clean','build-final','stress','webkit','webkit-tools','webkit-file','firefox']){const log='skill-depth-'+name+'.log';try{const text=await readFile(join('artifacts/debug',log),'utf8');gates[name]=text.slice(-6000);await copyFile(join('artifacts/debug',log),join(output,'reports',log));}catch{throw Error('Missing final gate log: '+log);}}
assert.match(gates['unit-final']!,/pass 1279/u);assert.match(gates['unit-final']!,/fail 0/u);assert.match(gates['e2e-clean']!,/386 passed/u);assert.match(gates['account-rerun']!,/1 passed/u);assert.match(gates['portable-clean']!,/176 passed/u);
const report={version:1,libraryVersion:PROFESSIONAL_LIBRARY_VERSION,physicalRequests,statuses,runs,catalog,exactStateProjection:true,manualContinuation:{additionalRequests:3,preservedPlanAndDraft:true,preservedOperations:true},contentAccepted:false,contentFindings:['场景正文仍夹带字数说明及成果标题，与纯正文要求有偏差。','结构方案和交接报告超出指定篇幅。','时间表达与事件记录仍需语义复核，结构校验不能证明事实和文学质量。','较早未采用结果投影的试验中，模型誊写遗漏operations；最终方案和验证已修复该路径。'],browser,html:{bytes:html.length,sha256:createHash('sha256').update(html).digest('hex')},limitations:['Synthetic authored scenarios, not an unseen benchmark.','Configured Gemini endpoint repeatedly produced malformed/empty function responses; these failures remain in the reports.','A first audit harness selected a rejected proposal; corrected by comparing the final successful call and preserving the original failure report.','Browser suites were initially run with colliding output directories; final isolated runs and reruns are recorded.']};
await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
await writeFile(join(output,'阅读说明.txt'),`Echo-8 专业技能库 ${PROFESSIONAL_LIBRARY_VERSION}\n\n此文件夹保存真实模型试验、失败、实际工具调用和最终结果投影验收。共${physicalRequests}次物理请求；续跑报告包含沿用的17次请求，未重复计算。\n最终4卡流程已经完成：结构方案→正文→状态提取→状态查询。状态采用实际工具候选，operations完整；人工修改后保存重开，只有下游查询重跑3次请求，结构和正文没有重跑。\n\n示例书名“含内容待修项”是有意标明：流程完成与文学质量合格分别验收。模型仍夹带字数说明、计划/交接超长，时间与事实提取仍需复核，不能把该例当作质量全优样稿。\n真实模型书用于查看已完成记录；日常搭建可使用professional-skills中的未运行7卡示例并配置自己的模型。\n\nreport.json是总报告；reports保留各次原始输出和失败，已去除平台续轮/推理私有字段，不含密钥。脚本是受限声明式JSON，不是任意JS/Python，不直接修改画布。\n`,'utf8');
process.stdout.write(JSON.stringify({output,physicalRequests,htmlBytes:html.length,sha256:report.html.sha256})+'\n');

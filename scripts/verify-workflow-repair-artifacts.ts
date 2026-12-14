import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {liveAcceptanceProfile} from './lib/live-acceptance-profile.ts';
import {readSkillImport} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {parseStandardSkill} from '../src/plugins/ai-assistant/skill-package-format.ts';
import {parseScriptProgram} from '../src/services/skill-script-program.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
const {secret}=await liveAcceptanceProfile('artifacts/Echo-8-AI-个人配置.txt');
const delivery=process.argv.includes('--novel-delivery');
const report:{passed:boolean;checks:Array<{file:string;bytes:number;sha256:string;secretAbsent:true}>}={passed:false,checks:[]};
const files=delivery?['artifacts/Echo-8.html','artifacts/collaboration-manager-revision-5.zip','artifacts/novel-chapter-length-revision-3.zip','artifacts/prose-writing-revision-2.zip','artifacts/fiction-longform-revision-11.zip','artifacts/debug/manager-novel-live-31/report.json','artifacts/debug/manager-novel-live-32/report.json','artifacts/debug/manager-novel-live-32/真实流程现场.e8']:['artifacts/Echo-8.html','artifacts/collaboration-manager-revision-4.zip','artifacts/novel-chapter-length-revision-2.zip','artifacts/debug/chapter-repair-live-01/report.json','artifacts/debug/chapter-repair-live-02/report.json','artifacts/debug/chapter-repair-live-02/章节补写真实现场.e8'];
for(const file of files){
  const bytes=await readFile(file);assert(!bytes.includes(Buffer.from(secret)),'Secret cannot enter artifacts.');
  if(file.endsWith('.zip')){
    const bundle=await readSkillImport([new File([bytes],file)],false);parseStandardSkill(bundle.markdown,true);
    assert(!JSON.stringify(bundle).includes(secret));
    for(const resource of bundle.files.filter(file=>file.path.startsWith('scripts/')&&file.path!=='scripts/tools.json'))parseScriptProgram(resource.text);
  }
  if(file.endsWith('.e8'))assert(!JSON.stringify(await parseProject(new Blob([bytes]))).includes(secret),'Secret cannot enter uncompressed project.');
  report.checks.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),secretAbsent:true});
}
report.passed=true;await writeFile('artifacts/debug/'+(delivery?'novel-delivery':'chapter-repair')+'-artifacts.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,files:report.checks.length,html:report.checks[0]}));

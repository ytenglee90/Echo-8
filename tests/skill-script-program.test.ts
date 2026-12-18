import assert from 'node:assert/strict';
import test from 'node:test';
import { PROFESSIONAL_SKILLS } from '../src/plugins/ai-assistant/skill-library/index.ts';
import { skillToolAssets,STORY_RECORD_SCHEMA } from '../src/plugins/ai-assistant/skill-library/tool-assets.ts';
import type { SkillRecordState,SkillScriptProgram } from '../src/protocols/skill-scripts.ts';
import { executeScriptProgram,parseScriptManifest,parseScriptProgram } from '../src/services/skill-script-program.ts';
const signal=()=>new AbortController().signal;
const run=async(op:SkillScriptProgram['operation'],texts:string[],parameters:Record<string,unknown>={})=>await executeScriptProgram({version:1,operation:op,schema:STORY_RECORD_SCHEMA},texts,parameters,signal()) as Record<string,unknown>;
const empty=JSON.stringify({version:1,schemaId:STORY_RECORD_SCHEMA.id,revision:0,records:[]});
const change={id:'fact-1',kind:'fact',expectedRevision:0,fields:{summary:'甲声称钟停了。',basis:'角色说法',sources:['chapter@2:0-20']}};
test('bounded interpreter refuses unknown versions, host execution, unsafe schemas, duplicate rules and contradictory bounds',()=>{
 for(const v of [{version:2,scripts:[]},{version:1,scripts:[{id:'run',path:'../run.js',description:''}]},{version:1,scripts:[{id:'x',path:'scripts/x.json',description:''},{id:'x',path:'scripts/y.json',description:''}]}])assert.throws(()=>parseScriptManifest(JSON.stringify(v)));
 for(const v of [{version:1,operation:'eval',code:'alert(1)'},{version:6,operation:'audit-text'},{version:1,operation:'audit-text',rules:[{id:'a',kind:'length',metric:'hanCodePoints',severity:'error',minimum:10,maximum:2}]},{version:1,operation:'validate-records',schema:{id:'x',kinds:JSON.parse('{"__proto__":{}}')}},{version:1,operation:'validate-records',schema:{id:'x',kinds:{record:{x:{type:'number',enum:['a']}}}}}])assert.throws(()=>parseScriptProgram(JSON.stringify(v)));
});
test('v2 text projection is declared and bounded; old programs keep their original contract',async()=>{
 assert.equal(parseScriptProgram('{"version":1,"operation":"audit-text"}').version,1);
 assert.equal(parseScriptProgram('{"version":2,"operation":"audit-text","textProjection":{"input":0,"requireNoErrors":true}}').version,2);
 for(const v of [{version:'2',operation:'audit-text'},{version:1,operation:'audit-text',textProjection:{input:0,requireNoErrors:true}},{version:2,operation:'audit-text',textProjection:{input:1,requireNoErrors:true}},{version:2,operation:'reduce-records',schema:STORY_RECORD_SCHEMA,textProjection:{input:0,requireNoErrors:true}}])assert.throws(()=>parseScriptProgram(JSON.stringify(v)));
 const p=parseScriptProgram(JSON.stringify({version:2,operation:'audit-text',rules:[{id:'many-warnings',kind:'contains-any',terms:['甲'],severity:'warning'},{id:'last-error',kind:'contains-any',terms:['乙'],severity:'error'}]}));
 const r=await executeScriptProgram(p,['甲'.repeat(100)+'乙'],{},signal()) as {errorCount:number;findings:Array<{severity:string}>;truncated:boolean};assert(r.truncated);assert(r.findings.every(f=>f.severity==='warning'));assert.equal(r.errorCount,1,'errors beyond the displayed finding limit still count');
});

test('v3 parameter batching is explicit and rejects unsafe arrays, capacities and older-version extensions',()=>{
 const p={version:3,operation:'reduce-records',schema:STORY_RECORD_SCHEMA,parameterBatch:{array:'changes',maxItems:32}};assert.equal(parseScriptProgram(JSON.stringify(p)).parameterBatch?.array,'changes');
 for(const value of [{...p,version:2},{...p,version:1},{...p,version:'3'},{...p,parameterBatch:{array:'__proto__',maxItems:32}},{...p,parameterBatch:{array:'changes',maxItems:129}},{...p,parameterBatch:{array:'changes',maxItems:0}},{...p,parameterBatch:{array:'changes',maxItems:32,code:'run'}}])assert.throws(()=>parseScriptProgram(JSON.stringify(value)));
});
test('actual text script measures Unicode and exposes literal warnings without pretending semantic decisions',async()=>{
 const script=parseScriptProgram(skillToolAssets(false).find(f=>f.path==='scripts/inspect-text.json')!.text);
 const paragraph='这里是一段用于检查完全相同重复内容的正文文字。';
 const result=await executeScriptProgram(script,['𠮷😀 A\n'+paragraph+'\n'+paragraph+'\n本轮已验证'],{minimum:100},signal()) as {measurements:{hanCodePoints:number;unicodeCodePoints:number;utf16Units:number};findings:Array<{rule:string}>;semanticReviewRequired:boolean};
 assert.equal(result.measurements.hanCodePoints,50);
 assert(result.measurements.utf16Units>result.measurements.unicodeCodePoints);assert(result.findings.some(f=>f.rule==='length'));assert(result.findings.some(f=>f.rule==='repeated-paragraph'));assert(result.findings.some(f=>f.rule==='workflow-language'));assert(result.semanticReviewRequired);
 await assert.rejects(executeScriptProgram(script,['甲'],{minimum:10,maximum:2},signal()),/长度参数/u);
 const flooded=await executeScriptProgram(script,['本轮已验证'.repeat(100)],{},signal()) as {findings:unknown[];totalFindings:number;truncated:boolean};assert.equal(flooded.findings.length,32);assert.equal(flooded.totalFindings,100);assert(flooded.truncated);
});
test('version comparison returns exact locked-line retention and needs exactly two texts',async()=>{
 const r=await run('compare-text',['甲说：别开门。','甲低声说：别开门。'],{locked:['别开门。','甲说：']}) as {locked:Array<{preserved:boolean}>};assert.deepEqual(r.locked.map(x=>x.preserved),[true,false]);
 await assert.rejects(run('compare-text',['甲']),/两份/u);
});
test('the same interpreter accepts a wholly different domain schema supplied by a skill',async()=>{
 const schema={id:'news-check-v1',kinds:{claim:{headline:{type:'string' as const,required:true},verified:{type:'boolean' as const,required:true},sources:{type:'strings' as const,required:true},confidence:{type:'number' as const}}}};
 const program=parseScriptProgram(JSON.stringify({version:1,operation:'reduce-records',schema}));
 const state=JSON.stringify({version:1,schemaId:schema.id,revision:0,records:[]});
 const params={expectedRevision:0,operationId:'research-1',changes:[{id:'claim-1',kind:'claim',expectedRevision:0,fields:{headline:'检修计划',verified:false,sources:['notice@2:0-10'],confidence:0.5}}]};
 const result=await executeScriptProgram(program,[state],params,signal()) as {candidate:SkillRecordState};assert.equal(result.candidate.records[0]!.fields.verified,false);
 await assert.rejects(executeScriptProgram(program,[state],{...params,changes:[{...params.changes[0],fields:{headline:'检修计划',verified:'yes',sources:[]}}]},signal()),/类型/u);
});
test('state reducer is atomic, revision checked, idempotent and never mutates its input',async()=>{
 const params={expectedRevision:0,operationId:'extract-1',changes:[change]};
 const r=await run('reduce-records',[empty],params) as {candidate:SkillRecordState;saved:boolean};assert.equal(r.candidate.revision,1);assert.equal(r.candidate.records[0]!.revision,1);assert.equal(r.saved,false);assert.equal(JSON.parse(empty).records.length,0);assert.equal(change.expectedRevision,0);
 const saved=JSON.stringify(r.candidate),repeat=await run('reduce-records',[saved],params);assert.equal(repeat.unchanged,true);assert.deepEqual(repeat.candidate,r.candidate);
 await assert.rejects(run('reduce-records',[saved],{...params,changes:[{...change,fields:{...change.fields,summary:'变更'}}]}),/幂等/u);
 await assert.rejects(run('reduce-records',[saved],{...params,operationId:'extract-2'}),/状态修订/u);
 await assert.rejects(run('reduce-records',[saved],{expectedRevision:1,operationId:'edit-1',changes:[{...change,expectedRevision:1,fields:{...change.fields,summary:'更新'}},{id:'bad',kind:'fact',expectedRevision:0,fields:{summary:'没有依据类型'}}]}),/缺少字段/u);
 assert.equal(JSON.parse(saved).records[0].fields.summary,'甲声称钟停了。');
 await assert.rejects(run('reduce-records',[saved],{expectedRevision:1,operationId:'edit-2',changes:[{...change,expectedRevision:0}]}),/记录修订.*expectedRevision=0.*revision=1/u);
 await assert.rejects(run('reduce-records',[empty],{...params,changes:[{...change,expectedRevision:1}]}),/expectedRevision=1.*revision=0（新增记录）.*原outputPath/u);
 for(const expectedRevision of [undefined,-1,'0'])await assert.rejects(run('reduce-records',[empty],{...params,changes:[{...change,expectedRevision}]}),/fact-1.expectedRevision.*新增记录填0/u);
 await assert.rejects(run('reduce-records',[saved],{expectedRevision:1,operationId:'edit-3',changes:[{...change,expectedRevision:1,kind:'event'}]}),/种类/u);
 await assert.rejects(run('reduce-records',[empty],{...params,changes:[change,{...change,expectedRevision:1}]}),/重复/u);
});
test('unknown state versions and fields are retained by rejection; tombstones and paging preserve identity',async()=>{
 for(const bad of [{...JSON.parse(empty),version:2},{...JSON.parse(empty),mystery:'retain'},{...JSON.parse(empty),records:[{...change,revision:1,fields:{...change.fields,unknown:'retain'}}]}])await assert.rejects(run('validate-records',[JSON.stringify(bad)]));
 const changes=Array.from({length:25},(_,i)=>({...change,id:'fact-'+i}));
 const a=(await run('reduce-records',[empty],{expectedRevision:0,operationId:'batch',changes})).candidate as SkillRecordState;
 const b=(await run('reduce-records',[JSON.stringify(a)],{expectedRevision:1,operationId:'retire',changes:[{id:'fact-0',expectedRevision:1,retire:true}]})).candidate as SkillRecordState;
 assert.equal(b.records.length,25);assert(b.records[0]!.retired);
 await assert.rejects(run('reduce-records',[JSON.stringify(a)],{expectedRevision:1,operationId:'mixed-retire',changes:[{id:'fact-0',expectedRevision:1,retire:true,fields:{...change.fields,summary:'不应被忽略的改稿'}}]}),/不能同时/u);
 const page=await run('query-records',[JSON.stringify(b)],{kind:'fact',limit:20});assert.equal(page.total,24);assert.equal(page.nextOffset,20);assert.equal((page.records as unknown[]).length,20);
 const counts=await run('tally-records',[JSON.stringify(b)],{kind:'fact',field:'basis'});assert.deepEqual(JSON.parse(JSON.stringify(counts)),{total:24,missing:0,counts:{'角色说法':24}});
 const abort=new AbortController();abort.abort();await assert.rejects(executeScriptProgram({version:1,operation:'audit-text'},['x'],{},abort.signal),{name:'AbortError'});
 await assert.rejects(run('validate-records',['x'.repeat(48001)]),/预算/u);
});
test('every professional package contains valid executable programs, a compatible state template and phase-specific original methods',async()=>{
 for(const skill of PROFESSIONAL_SKILLS){
  assert(skill.files.length<=24);const manifest=parseScriptManifest(skill.files.find(f=>f.path==='scripts/tools.json')!.text);assert([6,7].includes(manifest.scripts.length));
  for(const script of manifest.scripts)parseScriptProgram(skill.files.find(f=>f.path===script.path)!.text);
  const program=parseScriptProgram(skill.files.find(f=>f.path==='scripts/validate-state.json')!.text),state=skill.files.find(f=>f.path==='references/state-template.json')!;
  const validated=await executeScriptProgram(program,[state.text],{},signal()) as {structurallyValid:boolean};assert(validated.structurallyValid);
  const optional=skill.files.find(f=>f.path==='references/specialist-handbook.md');if(!skill.id.includes('fiction-'))assert(optional?.text.includes('##'),skill.id);
 }
 const genres=(id:string)=>PROFESSIONAL_SKILLS.find(s=>s.id==='builtin/'+id)!.files.find(f=>f.path==='references/genre-methods.md')!.text;
 assert.equal((genres('fiction-longform').match(/^## /gmu)??[]).length,22);assert.equal((genres('fiction-shortform').match(/^## /gmu)??[]).length,14);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { parse, stringify } from 'yaml';
import { deliveryPolicy, environmentIdentity, fileManifest, filesIn, git, readJson, sha256, validateBundle, validateManifest, validateReceipt, validateReports, workflowIdentity, workspaceDigest } from '../tools/lib/delivery-evidence.mjs';
import { validateOrigin } from '../tools/lib/delivery-origin.mjs';
import { validateVerificationWorkflow } from '../tools/lib/verification-workflow.mjs';
import { declaredTestNames } from '../tools/lib/architecture-goals.mjs';
import { nextPollDelay, statusChanged } from '../tools/ci-status.mjs';
import { ROLES, SHARDS, roleStages } from '../tools/lib/parallel-policy.mjs';

const tree='a'.repeat(40), fingerprint='verified-source';
const now=Date.now(), finishedAt=new Date(now-1000).toISOString();
const environment={...environmentIdentity(),platform:'linux',arch:'x64',node:'v22.13.0'};
function receipt(){return {version:2,mode:'full',tree,fingerprint,finishedAt,browser:'Chromium',environment,
  repo:'owner/repo',runId:12,attempt:2,head:'b'.repeat(40),workflowSha256:workflowIdentity()};}
function fixture(t: test.TestContext){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'echo8-delivery-'));
  t.after(()=>{assert.ok(directory.startsWith(path.join(os.tmpdir(),'echo8-delivery-')));fs.rmSync(directory,{recursive:true,force:true});});return directory;
}
function write(root:string,file:string,value:unknown){const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,typeof value==='string'?value:JSON.stringify(value));}
function bundle(t:test.TestContext){
  const root=fixture(t), config=readJson('docs/project/verification.json');
  const profiles:Record<string,{fingerprint:string;unchanged:boolean;outcome:string;tests:Array<{file:string;name:string;status:string}>}>={};
  for(const profile of Object.keys(deliveryPolicy().minimum_cases))profiles[profile]={fingerprint,unchanged:true,outcome:'passed',tests:[]};
  const add=(profile:string,file:string,names:string[])=>{
    for(const name of names)if(!profiles[profile].tests.some(value=>value.file===file&&value.name===name))profiles[profile].tests.push({file,name,status:'passed'});
  };
  const goals=readJson('docs/project/architecture-acceptance.json'),modules=readJson('docs/project/module-acceptance.json');
  for(const goal of goals.goals)for(const [profile,file]of goal.evidence)add(profile,file,declaredTestNames(file));
  for(const reference of Object.values(modules.evidence) as Array<{profile:string;file:string;tests:string[]}>)add(reference.profile,reference.file,reference.tests);
  for(const [profile,minimum]of Object.entries(deliveryPolicy().minimum_cases) as Array<[string,number]>){
    while(profiles[profile].tests.length<minimum)profiles[profile].tests.push({file:'fixture-only',name:'extra-'+profiles[profile].tests.length,status:'passed'});
    write(root,`evidence/${profile}.json`,profiles[profile]);
  }
  const scope=(name:string)=>({key:sha256(name),cacheable:true,reasons:[]});
  const unitFiles=[...new Set(profiles.unit.tests.map(test=>test.file))].sort();
  const inputs={version:1,common:sha256('common'),build:scope('build'),hosted:scope('hosted'),portable:scope('portable'),performance:scope('performance'),
    unit:Object.fromEntries(unitFiles.map(file=>[file,scope(file)]))};
  const unit={...profiles.unit,acceptedAt:finishedAt,segments:Object.fromEntries(unitFiles.map(file=>[file,{inputKey:inputs.unit[file].key,cacheable:true,acceptedAt:finishedAt,fingerprint,tests:profiles.unit.tests.filter(test=>test.file===file)}]))};
  unit.tests=Object.values(unit.segments).flatMap(segment=>segment.tests);
  write(root,'evidence/unit.json',unit);
  const coverage:Record<string,unknown>={unit:{files:unitFiles,shards:[unitFiles.filter((_,i)=>i%2===0),unitFiles.filter((_,i)=>i%2===1)]}};
  for(const profile of ['hosted','portable','performance'] as const){
    const record={...profiles[profile],inputKey:inputs[profile].key,createdAt:finishedAt,tests:profiles[profile].tests.map(test=>({...test,id:sha256(profile+test.file+test.name)}))};
    write(root,`evidence/${profile}.json`,record);
    coverage[profile]={tests:record.tests.map(({id,file,name})=>({id,file,name})),shards:Array.from({length:SHARDS[profile]},(_,index)=>record.tests.filter((_,i)=>i%SHARDS[profile]===index).map(test=>test.id))};
  }
  const parallel={version:2,mode:'full',shards:SHARDS,inputs,reused:[],unit:{fresh:unitFiles,reused:[]},coverage,
    jobs:ROLES.map(role=>({role,fingerprint,tree,input:'input',runId:12,attempt:2,environment,passed:true,startedAt:finishedAt,finishedAt,stages:roleStages(role).map(id=>({id,code:0}))}))};
  write(root,'evidence/workflow.json',{fingerprint,unchanged:true,passed:true,finishedAt,stages:config.required_checks.map((id:string)=>({id,code:0})),parallel});
  write(root,'evidence/goals.json',{fingerprint,goals:goals.goals.map((g:{id:string})=>({id:g.id,passed:true}))});
  write(root,'evidence/modules.json',{fingerprint,modules:modules.modules.map((m:{id:string})=>({id:m.id,passed:true}))});
  for(const stage of ['typecheck','lint','test'])write(root,`evidence/stage-${stage}.json`,{fingerprint,passed:true});
  const html='<html>current fixture</html>',rules='current fixture rules';
  write(root,'artifacts/Echo-8.html',html);write(root,'artifacts/Echo-8-text-assist-rules.txt',rules);
  write(root,'artifacts/SHA256SUMS.txt',`${sha256(html)}  Echo-8.html\n${sha256(rules)}  Echo-8-text-assist-rules.txt\n`);
  write(root,'evidence/build.json',{fingerprint,inputKey:inputs.build.key,htmlSha256:sha256(html)});
  write(root,'dist/server/wrangler.json',{});write(root,'dist/client/.vite/manifest.json',{});
  write(root,'receipt.json',{...receipt(),verification:{version:2,inputs,coverage},files:fileManifest(filesIn(root),root)});return root;
}

test('delivery reuse accepts complete matching evidence and preserves every original acceptance profile',t=>{
  const root=bundle(t),result=validateBundle(root,tree);assert.equal(result.summary.stages,11);assert.equal(result.summary.goals,10);assert.equal(result.summary.modules,69);
  assert.ok(result.receipt.files.some((file:{path:string})=>file.path==='dist/client/.vite/manifest.json'));
});
test('delivery reuse refuses missing stages, skipped unrelated cases, stale profiles and missing goal reports',t=>{
  const root=bundle(t),folder=path.join(root,'evidence');
  for(const [file,change]of [
    ['workflow',(r:Record<string,unknown>)=>{(r.stages as unknown[]).pop();}],
    ['unit',(r:Record<string,unknown>)=>{(r.tests as Array<{status:string}>).at(-1)!.status='skipped';}],
    ['hosted',(r:Record<string,unknown>)=>{r.fingerprint='old';}],
    ['goals',(r:Record<string,unknown>)=>{r.goals=[];}],
  ] as const){const target=path.join(folder,file+'.json'),original=fs.readFileSync(target);const record=readJson(target);change(record);write(folder,file+'.json',record);assert.throws(()=>validateReports(folder,fingerprint));fs.writeFileSync(target,original);}
});
test('delivery file validation refuses changed bytes, deleted files, duplicate paths and path traversal',t=>{
  const root=bundle(t),manifest=readJson(path.join(root,'receipt.json')).files;
  for(const name of ['artifacts/Echo-8.html','dist/server/wrangler.json','dist/client/.vite/manifest.json']){
    const file=path.join(root,name),original=fs.readFileSync(file);fs.writeFileSync(file,'changed');assert.throws(()=>validateBundle(root,tree));fs.writeFileSync(file,original);
  }
  assert.throws(()=>validateManifest(root,[...manifest,manifest[0]]));
  for(const name of ['../escape','/absolute','C:/escape','a\\b'])assert.throws(()=>validateManifest(root,[{...manifest[0],path:name}]));
  fs.unlinkSync(path.join(root,'artifacts/Echo-8.html'));assert.throws(()=>validateBundle(root,tree));
});
test('acceptance expiry, future dates, changed trees, environments and versions cannot reuse results',()=>{
  validateReceipt(receipt(),{tree,now,environment});
  for(const change of [{tree:'c'.repeat(40)},{finishedAt:new Date(now-86400001).toISOString()},{finishedAt:new Date(now+1000).toISOString()},{version:0},{mode:'partial'},{browser:'unapproved'}])assert.throws(()=>validateReceipt({...receipt(),...change},{tree,now,environment}));
  assert.throws(()=>validateReceipt({...receipt(),environment:{...environment,node:'different'}},{tree,now,environment}));
});
test('remote provenance rejects foreign repositories, failed runs, wrong attempts, commits and workflow code',()=>{
  const run={id:12,run_attempt:2,head_sha:'b'.repeat(40),status:'completed',conclusion:'success',name:'verify',path:'.github/workflows/verify.yml',event:'pull_request',head_branch:'feature',repository:{full_name:'owner/repo'},head_repository:{full_name:'owner/repo'}};
  const artifact={name:'verified-delivery-12-2',expired:false,expires_at:new Date(now+86400000).toISOString(),workflow_run:{id:12,head_sha:run.head_sha}};
  validateOrigin({run,artifact,receipt:receipt(),repo:'owner/repo',tree});
  for(const change of [{conclusion:'failure'},{status:'in_progress'},{event:'pull_request_target'},{head_sha:'d'.repeat(40)},{run_attempt:3},{head_repository:{full_name:'attacker/repo'}},{repository:{full_name:'attacker/repo'}}])assert.throws(()=>validateOrigin({run:{...run,...change},artifact,receipt:receipt(),repo:'owner/repo',tree}));
  assert.throws(()=>validateOrigin({run,artifact:{...artifact,expired:true},receipt:receipt(),repo:'owner/repo',tree}));
  assert.throws(()=>validateOrigin({run,artifact,receipt:{...receipt(),workflowSha256:'changed'},repo:'owner/repo',tree}));
});
test('delivery gate rejects duplicate branch CI, missing provenance, optional checks and reduced coverage',()=>{
  const config=readJson('docs/project/verification.json'),scripts=readJson('package.json').scripts,workflow=fs.readFileSync('.github/workflows/verify.yml','utf8');
  validateVerificationWorkflow(config,scripts,workflow);
  for(const change of [(w:Record<string,unknown>)=>{(w.on as {push:{branches:string[]}}).push.branches=['**'];},
    (w:Record<string,unknown>)=>{const j=(w.jobs as {['architecture-and-ui']:{steps:Array<{run?:string;if?:string}>}})['architecture-and-ui'];j.steps=j.steps.filter(step=>step.run!=='node tools/ci-delivery.mjs record');}]){
    const next=parse(workflow);change(next);assert.throws(()=>validateVerificationWorkflow(config,scripts,stringify(next)));
  }
  assert.throws(()=>validateVerificationWorkflow({...config,delivery:{...config.delivery,minimum_cases:{...config.delivery.minimum_cases,portable:1}}},scripts,workflow));
  assert.throws(()=>validateVerificationWorkflow(config,{...scripts,'deploy:cloudflare':'pnpm run build && deploy'},workflow));
});
test('CI watch backs off to five minutes and only reports actual status changes',()=>{
  let interval=0;const delays=[];for(let i=0;i<7;i++){interval=nextPollDelay(interval);delays.push(interval);}assert.deepEqual(delays,[30000,60000,120000,240000,300000,300000,300000]);
  assert.equal(statusChanged('in_progress:null',{status:'in_progress',conclusion:null}),false);
  assert.equal(statusChanged('in_progress:null',{status:'completed',conclusion:'success'}),true);
});
test('working input identity survives staging and commit but rejects changed, added and deleted inputs',t=>{
  const root=fixture(t);const git=(...args:string[])=>execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'-C',root,...args],{stdio:'pipe'});
  git('init','-q');write(root,'.gitignore','generated/\n');write(root,'input.ts','current');
  const original=workspaceDigest(root);git('add','.');assert.equal(workspaceDigest(root),original);
  git('-c','user.name=Delivery fixture','-c','user.email=fixture@example.invalid','commit','-qm','current input');assert.equal(workspaceDigest(root),original);
  write(root,'generated/output','ignored generated file');assert.equal(workspaceDigest(root),original);
  write(root,'input.ts','changed');assert.notEqual(workspaceDigest(root),original);write(root,'input.ts','current');
  write(root,'new.ts','added');assert.notEqual(workspaceDigest(root),original);fs.unlinkSync(path.join(root,'new.ts'));
  fs.unlinkSync(path.join(root,'input.ts'));assert.notEqual(workspaceDigest(root),original);
});
test('delivery extraction rejects traversal and symlinks before creating any output',t=>{
  const root=fixture(t),archive=path.join(root,'bad.zip'),output=path.join(root,'output');
  const python=process.env.ECHO8_PYTHON||'python';
  for(const name of ['../escape','/absolute','a\\b','C:/escape']){
    execFileSync(python,['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w"); i=zipfile.ZipInfo("entry"); i.filename=sys.argv[2]; z.writestr(i,"invalid"); z.close()',archive,name]);
    assert.throws(()=>execFileSync(python,['tools/extract-delivery.py',archive,output],{stdio:'pipe'}));assert.equal(fs.existsSync(output),false);
  }
  execFileSync(python,['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w"); i=zipfile.ZipInfo("link"); i.external_attr=0o120777<<16; z.writestr(i,"target"); z.close()',archive]);
  assert.throws(()=>execFileSync(python,['tools/extract-delivery.py',archive,output],{stdio:'pipe'}));
});
test('workflow provenance uses canonical Git content across platform checkout line endings',()=>{
  const canonical=git('show','HEAD:.github/workflows/verify.yml');
  const filtered=git('-c','core.autocrlf=true','cat-file','--filters','HEAD:.github/workflows/verify.yml');
  assert.equal(filtered.replaceAll('\r\n','\n'),canonical.replaceAll('\r\n','\n'));
  assert.equal(workflowIdentity(),sha256(canonical));
});

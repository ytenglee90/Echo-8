import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { dependencyGraph, verificationInputs, matchingInput } from '../tools/lib/verification-inputs.mjs';
import { reusableProfile, reuseProfile, validateReusedProfile, unitPlan, mergeUnitSegments, validateUnitSegments } from '../tools/lib/verification-reuse.mjs';
import { downloadArtifact } from '../tools/lib/delivery-download.mjs';
import { browserPartition } from '../tools/lib/ci-parallel.mjs';

const sha=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
const origin={runId:10,attempt:1,artifactId:15,digest:'sha256:'+'a'.repeat(64)};
const now=Date.now(), acceptedAt=new Date(now-60_000).toISOString(), maxAge=86400000;
const input={key:'input-key',cacheable:true};
function fixture(t:test.TestContext){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'echo8-scoped-'));
  t.after(()=>{assert.ok(root.startsWith(path.join(os.tmpdir(),'echo8-scoped-')));fs.rmSync(root,{recursive:true,force:true});});
  const write=(file:string,value:unknown)=>{const absolute=path.join(root,file);fs.mkdirSync(path.dirname(absolute),{recursive:true});fs.writeFileSync(absolute,typeof value==='string'?value:JSON.stringify(value));};
  execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'init','-q',root],{stdio:'pipe'});
  write('tsconfig.json',{compilerOptions:{target:'esnext',module:'esnext',moduleResolution:'bundler',paths:{'@/*':['./*']},allowImportingTsExtensions:true}});
  write('docs/project/verification-inputs.json',{version:1,io:{},externalImports:{}});
  write('AGENTS.md','Current architecture boundary');write('pnpm-lock.yaml','fixed dependencies');
  write('src/a.ts','export const a=1;');write('src/b.ts','export const b=2;');
  write('tests/a.test.ts',"import {a} from '../src/a.ts'; export const value=a;");
  write('tests/b.test.ts',"import {b} from '../src/b.ts'; export const value=b;");
  write('e2e/a.spec.ts',"import {a} from '../src/a.ts'; export const value=a;");
  write('portable-e2e/b.spec.ts',"import {b} from '../src/b.ts'; export const value=b;");
  write('browser-performance/a.spec.ts',"import {a} from '../src/a.ts'; export const value=a;");
  write('app/page.tsx',"export {a} from '../src/a.ts';");
  return {root,write};
}
test('scoped inputs follow transitive dependencies while unrelated unit and portable inputs remain reusable',t=>{
  const {root,write}=fixture(t),before=verificationInputs(root,{node:'fixed'});
  write('src/a.ts','export const a=3;');const after=verificationInputs(root,{node:'fixed'});
  assert.equal(matchingInput(before.unit['tests/a.test.ts'],after.unit['tests/a.test.ts']),false);
  assert.equal(matchingInput(before.unit['tests/b.test.ts'],after.unit['tests/b.test.ts']),true);
  assert.equal(matchingInput(before.portable,after.portable),true);
  assert.notEqual(before.build.key,after.build.key);assert.notEqual(before.hosted.key,after.hosted.key);
});
test('ordinary test code changes invalidate its unit scope while identical builds and browser inputs can be reused',t=>{
  const {root,write}=fixture(t),before=verificationInputs(root);
  write('tests/a.test.ts',"import {a} from '../src/a.ts'; export const value=a+1;");const after=verificationInputs(root);
  assert.notEqual(before.unit['tests/a.test.ts'].key,after.unit['tests/a.test.ts'].key);
  assert.equal(before.unit['tests/b.test.ts'].key,after.unit['tests/b.test.ts'].key);
  for(const role of ['build','hosted','portable','performance'] as const)assert.equal(before[role].key,after[role].key);
});
test('new, deleted, renamed and unknown inputs invalidate shared resolution and discovery proofs',t=>{
  const {root,write}=fixture(t),before=verificationInputs(root);
  for(const name of ['src/new.ts','unexpected.config','tests/new.test.ts']){
    write(name,'export const value=1;');const next=verificationInputs(root);assert.notEqual(before.common,next.common);fs.unlinkSync(path.join(root,name));
  }
  execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'-C',root,'add','.'],{stdio:'pipe'});
  fs.unlinkSync(path.join(root,'src/b.ts'));assert.notEqual(verificationInputs(root).common,before.common);
});
test('instructions, dependency locks, environments and policy changes invalidate every cached input',t=>{
  const {root,write}=fixture(t),before=verificationInputs(root,{node:'one'});
  assert.notEqual(before.common,verificationInputs(root,{node:'two'}).common);
  for(const name of ['AGENTS.md','pnpm-lock.yaml']){
    const original=fs.readFileSync(path.join(root,name),'utf8');write(name,original+'changed');assert.notEqual(before.common,verificationInputs(root,{node:'one'}).common);write(name,original);
  }
  write('docs/project/verification-inputs.json',{version:1,io:{},externalImports:{},review:'changed'});
  assert.notEqual(before.common,verificationInputs(root,{node:'one'}).common);
});
test('dependency closure handles cycles, aliases, type dependencies, literal imports and Worker URLs',t=>{
  const {root,write}=fixture(t);
  write('src/a.ts',"export * from './b.ts'; export type {C} from './c.ts';");
  write('src/b.ts',"import '@/src/a.ts'; export const load=()=>import('./d.ts'); const worker=new URL('./worker.ts',import.meta.url);");
  for(const f of ['c','d','worker'])write(`src/${f}.ts`,'export interface C {id:string}');
  const result=dependencyGraph(root)(['src/b.ts']);
  assert.deepEqual(result.files,['src/a.ts','src/b.ts','src/c.ts','src/d.ts','src/worker.ts']);assert.deepEqual(result.reasons,[]);
});
test('unresolved loading, process IO and indirect environment access are uncacheable',t=>{
  const {root,write}=fixture(t);
  for(const source of ["import {readFile} from 'node:fs/promises';",'export const load=(name:string)=>import(name);',
    "export const load=()=>require('./unknown.ts');",'const values={...process.env};',"import './missing.ts';", "import {spawn} from 'node:child_process';",
    "import {homedir} from 'node:os';",'const env=process; const value=env.env;', 'const request=globalThis.fetch; request(url);',
    "import {Agent} from 'unreviewed-network-sdk';",'const ambient=process["env"]; const value=ambient[dynamicName];']){
    write('src/a.ts',source);assert.ok(dependencyGraph(root)(['src/a.ts']).reasons.length>0,source);
  }
});
test('audited IO and external dynamic imports require exact source fingerprints and absent external fixtures',t=>{
  const {root,write}=fixture(t),source="import {readFile} from 'node:fs/promises'; export const load=()=>readFile('public/fixture.txt');";
  write('src/a.ts',source);
  const policy={io:{'src/a.ts':{sha256:sha(source),environmentAbsent:['ECHO8_SCOPED_FIXTURE']}},externalImports:{}};
  assert.deepEqual(dependencyGraph(root,policy)(['src/a.ts'],true).reasons,[]);
  assert.ok(dependencyGraph(root,policy)(['src/a.ts'],false).reasons.length>0);
  write('src/a.ts',source+' ');assert.ok(dependencyGraph(root,policy)(['src/a.ts'],true).reasons.length>0);
  write('src/a.ts',source);const original=process.env.ECHO8_SCOPED_FIXTURE;
  try{process.env.ECHO8_SCOPED_FIXTURE='external';assert.ok(dependencyGraph(root,policy)(['src/a.ts'],true).reasons.length>0);}
  finally{if(original===undefined)delete process.env.ECHO8_SCOPED_FIXTURE;else process.env.ECHO8_SCOPED_FIXTURE=original;}
  const dynamic='export const load=(name:string)=>import(name);';write('src/a.ts',dynamic);
  const external={io:{},externalImports:{'src/a.ts':{sha256:sha(dynamic)}}};
  assert.deepEqual(dependencyGraph(root,external)(['src/a.ts'],true).reasons,[]);
  assert.ok(dependencyGraph(root,external)(['src/a.ts'],false).reasons.length>0);
  const entry='portable-e2e/output.spec.ts',generated="export const entry=new URL('../artifacts/Echo-8.html',import.meta.url);";
  write(entry,generated);
  const outputs={io:{[entry]:{sha256:sha(generated),generatedOutputs:['artifacts/Echo-8.html']}},externalImports:{}};
  const absent=dependencyGraph(root,outputs)([entry],true);assert.deepEqual(absent.reasons,[]);
  write('artifacts/Echo-8.html','separately verified build output');
  assert.deepEqual(dependencyGraph(root,outputs)([entry],true),absent);
  assert.equal(absent.files.includes('artifacts/Echo-8.html'),false);
  write(entry,generated+' ');assert.ok(dependencyGraph(root,outputs)([entry],true).files.includes('artifacts/Echo-8.html'));
  write(entry,generated.replace('Echo-8.html','unverified.html'));assert.ok(dependencyGraph(root,outputs)([entry],true).reasons.length>0);
});
const record=()=>({version:1,profile:'portable',fingerprint:'original-source',inputKey:input.key,createdAt:acceptedAt,unchanged:true,outcome:'passed',tests:[{id:'one',file:'portable-e2e/a.spec.ts',name:'case',status:'passed'}]});
test('reused profiles preserve original facts and do not extend acceptance time across successive commits',()=>{
  const first=reuseProfile(record(),{input,fingerprint:'new-source',origin,maxAge,now,htmlSha256:'html'});
  validateReusedProfile(first,input,maxAge,now);
  const next=reuseProfile(first,{input,fingerprint:'third-source',origin:{...origin,runId:100},maxAge,now:now+1000,htmlSha256:'html'});
  validateReusedProfile(next,input,maxAge,now+1000);
  assert.equal(next.acceptedAt,acceptedAt);assert.deepEqual(next.reuse.original,record());assert.equal(next.reuse.origin.runId,origin.runId);
  assert.equal(next.sourceFingerprint,'original-source');
});
test('reuse rejects opaque or changed inputs, expiry, skipped cases and tampered source facts',()=>{
  assert.equal(reusableProfile(record(),input,input,maxAge,now),true);
  assert.equal(reusableProfile(record(),input,{...input,key:'changed'},maxAge,now),false);
  assert.equal(reusableProfile(record(),input,{...input,cacheable:false},maxAge,now),false);
  assert.throws(()=>reuseProfile({...record(),createdAt:'2000-01-01'},{input,fingerprint:'new',origin,maxAge,now}));
  const accepted=reuseProfile(record(),{input,fingerprint:'new',origin,maxAge,now});
  for(const mutate of [(r:typeof accepted)=>{r.tests[0].status='skipped';},(r:typeof accepted)=>{r.reuse.original.tests[0].name='altered';},
    (r:typeof accepted)=>{r.acceptedAt=new Date(now).toISOString();},(r:typeof accepted)=>{r.reuse.origin.digest='untrusted';}]){
    const next=structuredClone(accepted);mutate(next);assert.throws(()=>validateReusedProfile(next,input,maxAge,now));
  }
});
test('mixed unit acceptance runs changed and opaque files and retains all original unaffected cases',()=>{
  const inputs={'tests/a.test.ts':{key:'same',cacheable:true},'tests/b.test.ts':{key:'new',cacheable:true},'tests/c.test.ts':{key:'opaque',cacheable:false}};
  const previous={segments:Object.fromEntries(Object.keys(inputs).map(file=>[file,{inputKey:file.includes('/a.')?'same':'old',cacheable:true,acceptedAt,fingerprint:'old',tests:[{file,name:file,status:'passed'}]}]))};
  const plan=unitPlan(inputs,previous,maxAge,now);assert.deepEqual(plan,{fresh:['tests/b.test.ts','tests/c.test.ts'],reused:['tests/a.test.ts']});
  const fresh=[{tests:plan.fresh.map(file=>({file,name:file,status:'passed'}))}];
  const mixed=mergeUnitSegments(inputs,fresh,previous,{fingerprint:'new',origin,maxAge,now});validateUnitSegments(mixed,inputs,maxAge,now);
  assert.equal(mixed.tests.length,3);assert.equal(mixed.segments['tests/a.test.ts'].acceptedAt,acceptedAt);
  assert.throws(()=>mergeUnitSegments(inputs,[],previous,{fingerprint:'new',origin,maxAge,now}),/omitted/u);
  mixed.tests.pop();assert.throws(()=>validateUnitSegments(mixed,inputs,maxAge,now));
});
test('approved independent browser cases balance long files while unapproved hooked groups stay together',()=>{
  const tests=Array.from({length:109},(_,i)=>({id:'independent-'+i,entry:'e2e/canvas-control.spec.ts',independent:true}));
  tests.push(...Array.from({length:3},(_,i)=>({id:'hooked-'+i,entry:'e2e/network-queue.spec.ts',independent:false})));
  const bins=browserPartition({tests},4);assert.equal(new Set(bins.flatMap(bin=>bin.tests.map(test=>test.id))).size,112);
  assert.equal(bins.filter(bin=>bin.files.includes('e2e/canvas-control.spec.ts')).length,4);
  assert.equal(bins.filter(bin=>bin.files.includes('e2e/network-queue.spec.ts')).length,1);
  assert.equal(Math.max(...bins.map(bin=>bin.tests.length)),28);
});
test('artifact cache rehashes native archives and re-extracts original bytes instead of trusting mutable folders',async t=>{
  const {root}=fixture(t),zip=path.join(root,'source.zip');
  execFileSync(process.env.ECHO8_PYTHON||'python',['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("original.txt","accepted bytes"); z.close()',zip]);
  const bytes=fs.readFileSync(zip),artifact={id:17,expired:false,digest:'sha256:'+sha(bytes)},cacheRoot=path.join(root,'cache');let downloads=0;
  const client={download:async()=>{downloads++;return bytes;}};
  const first=path.join(root,'first');assert.equal((await downloadArtifact(client,'fixture/repository',artifact,first,{cacheRoot})).cached,false);
  fs.writeFileSync(path.join(first,'original.txt'),'local mutation');
  const second=path.join(root,'second');assert.equal((await downloadArtifact(client,'fixture/repository',artifact,second,{cacheRoot})).cached,true);
  assert.equal(downloads,1);assert.equal(fs.readFileSync(path.join(second,'original.txt'),'utf8'),'accepted bytes');
  const cache=path.join(cacheRoot,'fixture/repository',fs.readdirSync(path.join(cacheRoot,'fixture/repository'))[0]);fs.writeFileSync(cache,'corrupt archive');
  await downloadArtifact(client,'fixture/repository',artifact,path.join(root,'third'),{cacheRoot});assert.equal(downloads,2);
  await assert.rejects(downloadArtifact(client,'fixture/repository',{...artifact,expired:true},path.join(root,'expired'),{cacheRoot}));
  await assert.rejects(downloadArtifact(client,'fixture/repository',artifact,second,{cacheRoot}));
});

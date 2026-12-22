import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parse, stringify } from 'yaml';
import { browserPartition, mergeProfile, shardFiles, validateJob } from '../tools/lib/ci-parallel.mjs';
import { hashInputs, trackedInputs } from '../tools/lib/verification-inputs.mjs';
import { reusableProfile } from '../tools/lib/verification-reuse.mjs';
import { validateNotificationWorkflow, validateSetupAction, validateVerificationWorkflow } from '../tools/lib/verification-workflow.mjs';
import { readJson } from '../tools/lib/delivery-evidence.mjs';

const fingerprint = 'current-source';
const inventory = { tests: Array.from({ length: 16 }, (_, index) => ({ id: String(index), file: `e2e/file-${index}.spec.ts`, entry: `e2e/file-${index}.spec.ts`, name: 'case-'+index })) };
const hosted = () => Array.from({ length: 8 }, (_, index) => ({ profile: 'hosted', fingerprint, unchanged: true, outcome: 'passed',
  shard: { current: index+1, total: 8 }, tests: browserPartition(inventory,8)[index].tests.map(test => ({ ...test, status: 'passed' })) }));

test('parallel browser aggregation proves the complete listed test IDs exactly once', () => {
  assert.equal(mergeProfile('hosted', hosted(), inventory, fingerprint).tests.length, 16);
  assert.throws(() => mergeProfile('hosted', hosted().slice(0,3), inventory, fingerprint), /missing shard/u);
  const missing = hosted(); missing[0].tests.pop();
  assert.throws(() => mergeProfile('hosted', missing, inventory, fingerprint), /Shard assignment differs/u);
  const duplicate = hosted(); duplicate[1].tests[0] = duplicate[0].tests[0];
  assert.throws(() => mergeProfile('hosted', duplicate, inventory, fingerprint), /Shard assignment differs/u);
  const unexpected = hosted(); unexpected[0].tests[0].id = 'unplanned';
  assert.throws(() => mergeProfile('hosted', unexpected, inventory, fingerprint), /Shard assignment differs/u);
});
test('browser partition balances complete registration files without splitting their hooks', () => {
  const tests = [9,5,4,3,2,1].flatMap((count,index) => Array.from({length:count},(_,i) => ({id:`${index}-${i}`,entry:`portable-e2e/file-${index}.spec.ts`})));
  const bins = browserPartition({tests},3);
  assert.deepEqual(bins.map(bin=>bin.tests.length),[9,8,7]);
  assert.equal(new Set(bins.flatMap(bin=>bin.tests.map(test=>test.id))).size,24);
  for(const entry of new Set(tests.map(test=>test.entry)))assert.equal(bins.filter(bin=>bin.files.includes(entry)).length,1);
  assert.throws(()=>browserPartition({tests:[{entry:'../unsafe.spec.ts'}]},1));
  assert.throws(()=>browserPartition({tests:[]},3));
  const weighted=[18,17,5,4,3,2,1].map((weight,index)=>({id:String(index),entry:`e2e/weighted-${index}.spec.ts`,weight}));
  const balanced=browserPartition({tests:weighted},3);
  assert.deepEqual(balanced.map(bin=>bin.tests.reduce((sum,test)=>sum+test.weight,0)),[18,17,15]);
  assert.deepEqual(balanced.flatMap(bin=>bin.tests.map(test=>test.id)).sort(),weighted.map(test=>test.id).sort());
  assert.throws(()=>browserPartition({tests:[{entry:'e2e/a.spec.ts',weight:NaN}]},1),/Invalid scheduling weight/u);
});
test('portable input latency cases use a reserved runner without losing functional coverage', () => {
  const tests = ['portable-e2e/editor-input.spec.ts',...Array.from({length:6},(_,i)=>`portable-e2e/feature-${i}.spec.ts`)].flatMap(entry=>[0,1].map(index=>({id:entry+index,entry})));
  const bins = browserPartition({tests},7);
  assert.deepEqual(bins[6].files,['portable-e2e/editor-input.spec.ts']);
  assert.equal(bins.flatMap(bin=>bin.tests).length,tests.length);
  assert.equal(bins.slice(0,6).some(bin=>bin.files.includes('portable-e2e/editor-input.spec.ts')),false);
});
test('parallel aggregation refuses failed, skipped, stale and misnumbered shards', () => {
  for (const change of [
    (record: ReturnType<typeof hosted>[number]) => { record.tests[0].status = 'skipped'; },
    (record: ReturnType<typeof hosted>[number]) => { record.outcome = 'failed'; },
    (record: ReturnType<typeof hosted>[number]) => { record.fingerprint = 'old'; },
    (record: ReturnType<typeof hosted>[number]) => { record.unchanged = false; },
    (record: ReturnType<typeof hosted>[number]) => { record.shard.current = 2; },
  ]) { const records = hosted(); change(records[0]); assert.throws(() => mergeProfile('hosted', records, inventory, fingerprint)); }
});
test('unit partition executes every file once and refuses missing or foreign files', () => {
  const files = ['tests/a.test.ts','tests/b.test.ts','tests/c.test.ts'];
  const records = [1,2].map(current => ({ profile:'unit', fingerprint, unchanged:true, outcome:'passed', shard:{current,total:2}, files:shardFiles(files,current,2),
    tests:shardFiles(files,current,2).map(file => ({file,name:'unit',status:'passed'})) }));
  assert.equal(mergeProfile('unit',records,{files},fingerprint).tests.length,3);
  records[0].tests.pop(); assert.throws(() => mergeProfile('unit',records,{files},fingerprint), /Unit files omitted/u);
  assert.throws(() => shardFiles(files,0,2)); assert.throws(() => shardFiles(files,1,1));
});
test('job evidence cannot cross commits, attempts, environments or failing outcomes', () => {
  const identity = { tree:'a'.repeat(40), fingerprint, input:'input', runId:5, attempt:1, environment:{node:'v22.13.0'} };
  const report = { ...identity, role:'quality', passed:true, stages:[{id:'audit',code:0}], startedAt:'2026-01-01T00:00:00Z', finishedAt:'2026-01-01T00:00:01Z' };
  validateJob(report,'quality',identity);
  for (const change of [{tree:'b'.repeat(40)},{attempt:2},{input:'changed'},{environment:{node:'other'}},{passed:false},{stages:[{id:'audit',code:1}]}])
    assert.throws(() => validateJob({...report,...change},'quality',identity));
});
test('scoped incremental reuse requires identical proven inputs and unexpired passing source cases', () => {
  const input={key:'input',cacheable:true},record={outcome:'passed',unchanged:true,createdAt:new Date().toISOString(),tests:[{status:'passed'}]};
  assert.equal(reusableProfile(record,input,input,86400000),true);
  for(const next of [{key:'changed',cacheable:true},{key:'input',cacheable:false}])assert.equal(reusableProfile(record,input,next,86400000),false);
  for(const change of [{unchanged:false},{outcome:'failed'},{tests:[{status:'skipped'}]},{createdAt:'2000-01-01'}])assert.equal(reusableProfile({...record,...change},input,input,86400000),false);
});
test('execution input includes unknown additions, deletions, tests, instructions and dependency changes', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'echo8-input-'));
  t.after(()=>{assert.ok(root.startsWith(path.join(os.tmpdir(),'echo8-input-')));fs.rmSync(root,{recursive:true,force:true});});
  execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'init','-q',root]);
  const write=(name:string,value:string)=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);};
  const executionInput=()=>hashInputs(trackedInputs(root).filter(file=>!/^docs\/.+\.md$/u.test(file)),root);
  write('source.ts','current'); const original=executionInput();
  write('docs/DELIVERY.md','human instructions');assert.equal(executionInput(),original);
  for(const name of ['new-file','tests/test.test.ts','AGENTS.md','pnpm-lock.yaml','.github/actions/setup/action.yml']) {
    write(name,'changed');assert.notEqual(executionInput(),original);fs.unlinkSync(path.join(root,name));
  }
  fs.unlinkSync(path.join(root,'source.ts'));assert.notEqual(executionInput(),original);
});
test('workflow governance rejects missing shards, failure masking and an omitted aggregate dependency', () => {
  const config=readJson('docs/project/verification.json'), scripts=readJson('package.json').scripts, text=fs.readFileSync('.github/workflows/verify.yml','utf8');
  for(const mutate of [
    (workflow:ReturnType<typeof parse>)=>{workflow.jobs.hosted.strategy.matrix.shard.pop();},
    (workflow:ReturnType<typeof parse>)=>{workflow.jobs['architecture-and-ui'].needs.pop();},
    (workflow:ReturnType<typeof parse>)=>{workflow.jobs['architecture-and-ui'].if='success()';},
    (workflow:ReturnType<typeof parse>)=>{workflow.jobs.portable['continue-on-error']=true;},
    (workflow:ReturnType<typeof parse>)=>{workflow.jobs.unit.if="needs.plan.outputs.mode == 'full'";},
  ]){const workflow=parse(text);mutate(workflow);assert.throws(()=>validateVerificationWorkflow(config,scripts,stringify(workflow)));}
});
test('cache and completion notification retain fixed versions and a trusted read-only execution boundary', () => {
  const setup=fs.readFileSync('.github/actions/setup/action.yml','utf8'), notify=fs.readFileSync('.github/workflows/notify.yml','utf8');
  validateSetupAction(setup);validateNotificationWorkflow(notify);
  assert.throws(()=>validateSetupAction(setup.replace('--frozen-lockfile','--no-frozen-lockfile')));
  assert.throws(()=>validateSetupAction(setup.replace('22.13.0','24')));
  assert.throws(()=>validateNotificationWorkflow(notify.replace('types: [completed]','types: [requested]')));
  assert.throws(()=>validateNotificationWorkflow(notify.replace('actions/github-script@v7','actions/checkout@v4')));
  assert.throws(()=>validateNotificationWorkflow(notify.replace("run.head_repository.full_name !== fullName","false")));
});

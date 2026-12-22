import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { executeVerificationCommands, validateVerificationWorkflow } from './lib/verification-workflow.mjs';
import { deliveryPolicy, environmentIdentity, fileManifest, filesIn, readJson, validateBundle, workspaceDigest } from './lib/delivery-evidence.mjs';
import { downloadArtifact } from './lib/delivery-download.mjs';
import { githubClient } from './lib/github-delivery.mjs';
import { SHARDS, ROLES, roleStages, PORTABLE_LATENCY_FILE, browserConfigs, browserPartition, browserSelection, currentIdentity, mergeProfile, shardFiles, unitFiles, validateBuild, validateJob } from './lib/ci-parallel.mjs';
import { compactInputs, verificationInputs } from './lib/verification-inputs.mjs';
import { findVerificationBaseline } from './lib/ci-baseline.mjs';
import { mergeUnitSegments, reusableProfile, reuseProfile, unitPlan } from './lib/verification-reuse.mjs';

const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); };
const output = (name, value) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };
const fingerprint = sourceFingerprint(), input = workspaceDigest(), identity = currentIdentity(fingerprint, input);
const config = readJson('docs/project/verification.json'), maxAge = deliveryPolicy().max_age_ms;
validateVerificationWorkflow(config, readJson('package.json').scripts, fs.readFileSync('.github/workflows/verify.yml', 'utf8'));
const command = id => { const value = config.commands.find(command => command.id === id); assert.ok(value, 'Unknown verification role'); return value; };
const resolveCommand = ([name, ...args]) => {
  if (name === 'node') return [process.execPath, ...args];
  assert.equal(name, 'pnpm'); assert.match(process.env.npm_execpath ?? '', /pnpm/iu, 'Use pnpm run ci:parallel');
  return [process.execPath, process.env.npm_execpath, ...args];
};
const unchanged = () => { assert.equal(sourceFingerprint(), fingerprint); assert.equal(workspaceDigest(), input, 'Working inputs changed during job'); };
const testEnvironment=extra=>{const env={...process.env,...extra};delete env.GITHUB_TOKEN;delete env.GH_TOKEN;return env;};
async function runStage(report, id, argv = command(id).argv, env = {}) {
  unchanged();
  await executeVerificationCommands([{ id, argv }], { resolveCommand, env: testEnvironment(env), onResult: (id, code) => {
    unchanged(); report.stages.push({ id, code });
  } });
}
async function artifact(client, role) {
  const repo = process.env.GITHUB_REPOSITORY, runId = Number(process.env.GITHUB_RUN_ID), attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
  const result = await client.api(`/repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`);
  const items = result.artifacts.filter(item => item.name === `ci-${role}-${runId}-${attempt}`); assert.equal(items.length, 1, 'Missing or duplicate artifact: ' + role);
  const item = items[0]; assert.equal(item.workflow_run.id, runId);
  assert.equal(item.workflow_run.head_sha, readJson(process.env.GITHUB_EVENT_PATH).pull_request?.head.sha ?? process.env.GITHUB_SHA);
  const destination = `test-results/ci-input/${role}`;
  await downloadArtifact(client, repo, item, destination); return destination;
}
async function selection(client = githubClient()) {
  const folder = await artifact(client, 'plan'), value = readJson(path.join(folder, 'selection.json'));
  assert.deepEqual(value.identity, identity, 'Stale selection'); return value;
}
async function baseline(client, selected) {
  const folder = await artifact(client, 'baseline'); const result = validateBundle(folder, selected.baseline.tree);
  assert.deepEqual(result.receipt.verification.inputs, selected.baseline.inputs, 'Baseline inputs differ'); return { folder, ...result };
}
async function plan() {
  await executeVerificationCommands([{ id: 'selection', argv: ['node', 'tools/ci-delivery.mjs', 'select'] }], { resolveCommand });
  let selected = readJson('test-results/delivery-selection.json');
  const inputs = compactInputs(verificationInputs(process.cwd(), environmentIdentity()));
  selected = { ...selected, identity, inputs, run: { build: true, hosted: true, portable: true, performance: true }, unit: unitPlan(inputs.unit, undefined, maxAge) };
  if (selected.mode === 'reused') {
    copy('test-results/delivery', 'test-results/ci-baseline');
    selected.baseline = { tree: identity.tree, inputs: readJson('test-results/delivery/receipt.json').verification.inputs };
    selected.run = { build: false, hosted: false, portable: false, performance: false };
  } else if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    const event = readJson(process.env.GITHUB_EVENT_PATH);
    const found = await findVerificationBaseline(githubClient(), { repo: process.env.GITHUB_REPOSITORY,
      head: event.pull_request.head.sha, pull: event.pull_request, maxAge, inputs });
    if (found.destination) {
      const evidence = profile => readJson(path.join(found.destination, `evidence/${profile}.json`));
      const run = Object.fromEntries(['build', 'hosted', 'performance'].map(profile => [profile,
        !reusableProfile(evidence(profile), found.inputs[profile], inputs[profile], maxAge)]));
      const portableCandidate = reusableProfile(evidence('portable'), found.inputs.portable, inputs.portable, maxAge);
      const units = unitPlan(inputs.unit, evidence('unit'), maxAge);
      if (Object.values(run).includes(false) || portableCandidate || units.reused.length) {
        copy(found.destination, 'test-results/ci-baseline');
        selected = { ...selected, mode: 'incremental', reason: 'Complete coverage with exact scoped input proofs',
          baseline: { origin: found.origin, tree: found.tree, inputs: found.inputs, htmlSha256: evidence('build').htmlSha256 },
          run: { ...run, portable: run.build ? 'after-build' : !portableCandidate }, portableCandidate, unit: units };
      }
    } else selected.reason = 'Complete verification: no current trusted baseline';
  }
  write('test-results/ci-plan/selection.json', selected);
  output('mode', selected.mode); output('baseline', fs.existsSync('test-results/ci-baseline'));
  for (const [role, run] of Object.entries(selected.run)) output(role, run === true ? 'run' : run === false ? 'reuse' : run);
  console.log(JSON.stringify({ mode: selected.mode, run: selected.run, unit: { fresh: selected.unit.fresh.length, reused: selected.unit.reused.length } }));
}
async function listInventory(profile) {
  const file = path.resolve(`test-results/ci-inventory/${profile}.json`);
  await executeVerificationCommands([{ id: 'inventory', argv: ['pnpm', 'exec', 'playwright', 'test', '--config', browserConfigs[profile], '--list', '--reporter', './tools/ci-inventory-reporter.ts'] }],
    { resolveCommand, env: testEnvironment({CI_INVENTORY:file}) });
  const inventory = readJson(file); assert.equal(inventory.fingerprint, fingerprint); return inventory;
}
async function job(role) {
  assert.ok(ROLES.includes(role)); const client = githubClient(), selected = await selection(client);
  const report = { version: 2, ...identity, role, startedAt: new Date().toISOString(), passed: false, stages: [],
    caches: { pnpm: process.env.CI_PNPM_CACHE_HIT ?? 'unknown', chromium: process.env.CI_CHROMIUM_CACHE_HIT ?? 'unused' } };
  const folder = `test-results/ci-parts/${role}`;
  try {
    if (role === 'quality') {
      for (const id of ['catalog', 'architecture:impact', 'typecheck', 'lint']) await runStage(report, id);
      await runStage(report, 'engineering', ['pnpm', 'run', 'test:engineering']);
      await runStage(report, 'registrations', ['node', '--experimental-strip-types', 'scripts/check-registrations.mjs']);
      await runStage(report, 'audit', ['pnpm', 'audit', '--prod']);
    } else if (role === 'build') {
      assert.equal(selected.run.build, true);
      for (const id of ['build', 'build:portable']) await runStage(report, id);
      const record = { ...readJson('test-results/architecture/build.json'), profile: 'build', outcome: 'passed', unchanged: true,
        inputKey: selected.inputs.build.key, createdAt: new Date().toISOString() };
      write('test-results/architecture/build.json', record);
      const portableReuse = selected.portableCandidate && record.htmlSha256 === selected.baseline.htmlSha256;
      report.portable = portableReuse ? 'reuse' : 'run'; output('portable', report.portable);
    } else {
      const [profile, index] = role.split('-'), current = Number(index), total = SHARDS[profile];
      if (profile === 'unit') {
        const assigned = shardFiles(unitFiles(), current, total), files = assigned.filter(file => selected.unit.fresh.includes(file));
        report.freshFiles=files;report.reusedFiles=assigned.filter(file=>selected.unit.reused.includes(file));
        if (files.length) await runStage(report, 'unit', ['node', '--experimental-strip-types', '--test', '--test-reporter=./tools/architecture-unit-reporter.mjs', ...files]);
        else report.stages.push({ id: 'unit', code: 0, cached: true });
        const evidence = files.length ? readJson('test-results/architecture/unit.json') : { profile: 'unit', fingerprint, unchanged: true, outcome: 'passed', tests: [] };
        evidence.shard = { current, total }; evidence.files = assigned; evidence.freshFiles = files; evidence.fragment = true;
        write('test-results/architecture/unit.json', evidence);
      } else {
        if (profile === 'portable') {
          if (selected.run.build) {
            const built = await artifact(client, 'build'); validateBuild(built, identity);
            for (const name of ['dist', 'artifacts']) copy(path.join(built, name), name);
            report.buildHtmlSha256 = readJson(path.join(built, 'evidence/build.json')).htmlSha256;
          } else {
            const built = await baseline(client, selected);
            for (const name of ['dist', 'artifacts']) copy(path.join(built.folder, name), name);
            report.buildHtmlSha256 = built.summary.htmlSha256;
          }
        }
        const inventory = await listInventory(profile), partition = browserPartition(inventory, total)[current-1];
        if (profile !== 'performance') await executeVerificationCommands([{ id: 'language-assets', argv: ['node', 'scripts/prepare-local-language-test-assets.mjs'] }], { resolveCommand,env:testEnvironment() });
        const grep=browserSelection(partition.tests);
        const isolated = partition.files.length === 1 && partition.files[0] === PORTABLE_LATENCY_FILE;
        report.workers = profile === 'performance' || isolated ? 1 : 2;
        await runStage(report, profile, ['pnpm', 'exec', 'playwright', 'test', '--config', browserConfigs[profile], ...(isolated ? ['--workers=1'] : []), '--grep', grep],
          { CI_SHARD: JSON.stringify({ current, total }) });
      }
    }
    unchanged(); report.passed = true;
  } finally {
    report.finishedAt = new Date().toISOString();
    if (role === 'build' && report.passed) {
      for (const name of ['dist', 'artifacts']) copy(name, path.join(folder, name));
      copy('test-results/architecture/build.json', path.join(folder, 'evidence/build.json'));
      write(path.join(folder, 'build-receipt.json'), { job: report, files: fileManifest(filesIn(folder), folder) });
    } else {
      write(path.join(folder, 'job.json'), report);
      if (fs.existsSync('test-results/architecture')) copy('test-results/architecture', path.join(folder, 'evidence'));
      if (fs.existsSync('test-results/ci-inventory')) copy('test-results/ci-inventory', path.join(folder, 'inventory'));
    }
    console.log(JSON.stringify({ role, passed: report.passed, seconds: (Date.parse(report.finishedAt)-Date.parse(report.startedAt))/1000 }));
  }
}
async function aggregate() {
  const client = githubClient(), selected = await selection(client);
  const run = await client.api(`/repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`);
  assert.ok(Date.now()-Date.parse(run.run_started_at) <= 60*60_000, 'Original 60 minute CI budget exceeded');
  const needs = JSON.parse(process.env.CI_NEEDS); assert.equal(needs.plan.result, 'success');
  const inputs = compactInputs(verificationInputs(process.cwd(), environmentIdentity())); assert.deepEqual(inputs, selected.inputs, 'Plan input proofs differ');
  if (selected.mode === 'reused') {
    for (const role of ['quality','unit','build','hosted','portable','performance']) assert.equal(needs[role].result,'skipped');
    const previous = await baseline(client, selected); assert.equal(previous.receipt.tree, identity.tree);
    copy(previous.folder,'test-results/delivery'); copy(path.join(previous.folder,'evidence'),'test-results/architecture');
    await executeVerificationCommands([{id:'audit',argv:['pnpm','audit','--prod']}],{resolveCommand,env:testEnvironment()});
    write('test-results/delivery-selection.json',selected); return;
  }
  const previous = selected.baseline ? await baseline(client, selected) : undefined;
  const old = profile => previous ? readJson(path.join(previous.folder,`evidence/${profile}.json`)) : undefined;
  const oldUnit = old('unit'), units = unitPlan(inputs.unit,oldUnit,maxAge); assert.deepEqual(units,selected.unit,'Unit reuse changed');
  const executed = ['quality','unit-1','unit-2'];
  for (const role of ['quality','unit']) assert.equal(needs[role].result,'success');
  if (selected.run.build) executed.push('build');
  const fresh = { build:selected.run.build, hosted:selected.run.hosted, performance:selected.run.performance, portable:selected.run.portable };
  let builtFolder;
  if (fresh.build) {
    assert.equal(needs.build.result,'success'); builtFolder=await artifact(client,'build');
    const built=validateBuild(builtFolder,identity); fresh.portable=built.job.portable==='run';
    const expectedReuse=selected.portableCandidate&&readJson(path.join(builtFolder,'evidence/build.json')).htmlSha256===selected.baseline.htmlSha256;
    assert.equal(fresh.portable,!expectedReuse,'Portable byte comparison changed');
  } else { assert.equal(needs.build.result,'skipped'); assert.ok(reusableProfile(old('build'),selected.baseline.inputs.build,inputs.build,maxAge)); }
  for (const profile of ['hosted','portable','performance']) {
    assert.equal(needs[profile].result,fresh[profile]?'success':'skipped',profile+': missing, failed or unexpectedly executed');
    if (fresh[profile]) for(let index=1;index<=SHARDS[profile];index++)executed.push(`${profile}-${index}`);
    else assert.ok(reusableProfile(old(profile),selected.baseline.inputs[profile],inputs[profile],maxAge),'Stale profile reuse');
  }
  const folders=Object.fromEntries(await Promise.all(executed.filter(role=>role!=='build').map(async role=>[role,await artifact(client,role)])));
  if(builtFolder)folders.build=builtFolder;
  const jobs=executed.map(role=>{
    const record=role==='build'?readJson(path.join(folders[role],'build-receipt.json')).job:readJson(path.join(folders[role],'job.json'));
    validateJob(record,role,identity);assert.deepEqual(record.stages.map(stage=>stage.id),roleStages(role));return record;
  });
  const builtSource=fresh.build?folders.build:previous.folder;
  for(const name of ['dist','artifacts'])copy(path.join(builtSource,name),name);
  const builtRecord=fresh.build?readJson(path.join(folders.build,'evidence/build.json')):reuseProfile(old('build'),{input:inputs.build,fingerprint,origin:selected.baseline.origin,maxAge});
  write('test-results/architecture/build.json',builtRecord);
  for(const stage of ['typecheck','lint'])copy(path.join(folders.quality,`evidence/stage-${stage}.json`),`test-results/architecture/stage-${stage}.json`);
  const unitRecords=[1,2].map(index=>readJson(path.join(folders[`unit-${index}`],'evidence/unit.json')));
  for(const[index,record]of unitRecords.entries()){
    assert.equal(record.fingerprint,fingerprint);assert.equal(record.unchanged,true);assert.equal(record.outcome,'passed');assert.equal(record.fragment,true);
    const assigned=shardFiles(unitFiles(),index+1,SHARDS.unit);assert.deepEqual(record.files,assigned);assert.deepEqual(record.freshFiles,assigned.filter(file=>units.fresh.includes(file)));
  }
  write('test-results/architecture/unit.json',mergeUnitSegments(inputs.unit,unitRecords,oldUnit,{fingerprint,origin:selected.baseline?.origin,maxAge}));
  const coverage={unit:{files:unitFiles(),shards:[1,2].map(index=>shardFiles(unitFiles(),index,2))}};
  for(const profile of ['hosted','portable','performance']){
    let record;
    if(fresh[profile]){
      const inventory=readJson(path.join(folders[`${profile}-1`],`inventory/${profile}.json`));assert.equal(inventory.fingerprint,fingerprint);
      const records=Array.from({length:SHARDS[profile]},(_,index)=>{
        const folder=folders[`${profile}-${index+1}`];assert.deepEqual(readJson(path.join(folder,`inventory/${profile}.json`)),inventory);
        return readJson(path.join(folder,`evidence/${profile}.json`));
      });
      record={...mergeProfile(profile,records,inventory,fingerprint),inputKey:inputs[profile].key,createdAt:new Date().toISOString()};
      coverage[profile]={...inventory,shards:records.map(record=>record.tests.map(test=>test.id))};
    }else{
      if(profile==='portable')assert.equal(old('build').htmlSha256,builtRecord.htmlSha256,'Portable HTML changed');
      record=reuseProfile(old(profile),{input:inputs[profile],fingerprint,origin:selected.baseline.origin,maxAge,
        ...(profile==='portable'?{htmlSha256:builtRecord.htmlSha256}:{})});
      coverage[profile]=previous.receipt.verification.coverage[profile];
    }
    write(`test-results/architecture/${profile}.json`,record);
  }
  for(const record of jobs.filter(job=>job.role.startsWith('portable-')))assert.equal(record.buildHtmlSha256,builtRecord.htmlSha256);
  for(const record of jobs.filter(job=>/^(?:hosted|portable|performance)-/u.test(job.role)))assert.equal(record.workers,
    record.role==='performance-1'||record.role===`portable-${SHARDS.portable}`?1:2);
  await executeVerificationCommands([{id:'stage-test',argv:['node','tools/architecture-goals.mjs','stage-test']},command('test:architecture:report')],{resolveCommand,env:testEnvironment()});
  const reused=Object.entries(fresh).filter(([,fresh])=>!fresh).map(([profile])=>profile);
  const parallel={version:2,mode:reused.length||units.reused.length?'incremental':'full',runStartedAt:run.run_started_at,shards:SHARDS,jobs,coverage,inputs,
    reused,unit:{fresh:units.fresh,reused:units.reused},...(previous?{origin:selected.baseline.origin}:{})};
  const finishedAt=new Date().toISOString();
  write('test-results/architecture/workflow.json',{version:2,fingerprint,input,unchanged:true,passed:true,
    startedAt:jobs.map(job=>job.startedAt).sort()[0],finishedAt,stages:config.required_checks.map(id=>({id,code:0})),parallel});
  selected.mode=parallel.mode;write('test-results/delivery-selection.json',selected);
  unchanged();console.log(JSON.stringify({mode:parallel.mode,reused,unit:{fresh:units.fresh.length,reused:units.reused.length},complete:true}));
}
const[action,role]=process.argv.slice(2);assert.equal(process.env.GITHUB_ACTIONS,'true');
if(action==='plan')await plan();else if(action==='job')await job(role);else{assert.equal(action,'aggregate');await aggregate();}

import assert from 'node:assert/strict';
import { validateReusedProfile, validateUnitSegments } from './verification-reuse.mjs';

export const SHARDS = Object.freeze({ unit: 2, hosted: 4, portable: 4, performance: 1 });
export const PORTABLE_LATENCY_FILE = 'portable-e2e/editor-input.spec.ts';
export const ROLES = ['quality', 'build', ...Object.entries(SHARDS).flatMap(([profile, total]) =>
  Array.from({ length: total }, (_, index) => `${profile}-${index + 1}`))];
export const roleStages = role => role === 'quality' ? ['catalog', 'architecture:impact', 'typecheck', 'lint', 'engineering', 'registrations', 'audit'] :
  role === 'build' ? ['build', 'build:portable'] : [role.split('-')[0]];

export function validateParallelEvidence(parallel, profiles, fingerprint, maxAge, now = Date.now()) {
  assert.equal(parallel.version, 2); assert.ok(['full', 'incremental'].includes(parallel.mode));
  assert.deepEqual(parallel.shards, SHARDS);
  const reused = new Set(parallel.reused);
  assert.ok([...reused].every(profile=>['build','hosted','portable','performance'].includes(profile)));
  assert.equal(reused.size,parallel.reused.length);
  const expected = ROLES.filter(role=>!reused.has(role==='build'?'build':role.split('-')[0]));
  assert.deepEqual(parallel.jobs.map(job => job.role).sort(), [...expected].sort(), 'Incomplete parallel jobs');
  const first = parallel.jobs[0];
  for (const job of parallel.jobs) {
    assert.equal(job.fingerprint, fingerprint); assert.equal(job.passed, true);
    for (const key of ['tree', 'input', 'runId', 'attempt', 'environment']) assert.deepEqual(job[key], first[key]);
    assert.deepEqual(job.stages.map(stage => stage.id), roleStages(job.role));
    assert.ok(job.stages.every(stage => stage.code === 0));
  }
  assert.equal(parallel.inputs.version,1);
  validateUnitSegments(profiles.unit,parallel.inputs.unit,maxAge,now);
  const files=Object.keys(parallel.inputs.unit).sort();
  assert.deepEqual([...parallel.unit.fresh,...parallel.unit.reused].sort(),files,'Unit reuse inventory differs');
  for(const file of files)assert.equal(Boolean(profiles.unit.segments[file].origin),parallel.unit.reused.includes(file),'Unit source provenance differs');
  for(const profile of ['hosted','portable','performance']){
    assert.equal(profiles[profile].inputKey,parallel.inputs[profile].key);
    assert.equal(Boolean(profiles[profile].reuse),reused.has(profile));
    if(reused.has(profile))validateReusedProfile(profiles[profile],parallel.inputs[profile],maxAge,now);
  }
  for (const [profile, total] of Object.entries(SHARDS)) {
    const coverage = parallel.coverage[profile]; assert.equal(coverage.shards.length, total);
    const all = coverage.shards.flat(); assert.equal(new Set(all).size, all.length, 'Duplicate shard coverage');
    if (profile === 'unit') {
      assert.deepEqual([...all].sort(), coverage.files, 'Missing unit files');
      assert.deepEqual([...new Set(profiles.unit.tests.map(test => test.file))].sort(), coverage.files);
    } else {
      assert.deepEqual([...all].sort(), coverage.tests.map(test => test.id).sort(), 'Incomplete test inventory');
      assert.deepEqual(profiles[profile].tests.map(({ id, file, name }) => ({ id, file, name })).sort((a,b) => a.id.localeCompare(b.id)),
        coverage.tests.map(({ id, file, name }) => ({ id, file, name })).sort((a,b) => a.id.localeCompare(b.id)), 'Merged test inventory differs');
    }
  }
  assert.equal(parallel.mode,reused.size||parallel.unit.reused.length?'incremental':'full');
}

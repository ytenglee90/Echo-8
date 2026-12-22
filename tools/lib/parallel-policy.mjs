import assert from 'node:assert/strict';

export const SHARDS = Object.freeze({ unit: 2, hosted: 4, portable: 4, performance: 1 });
export const PORTABLE_LATENCY_FILE = 'portable-e2e/editor-input.spec.ts';
export const ROLES = ['quality', 'build', ...Object.entries(SHARDS).flatMap(([profile, total]) =>
  Array.from({ length: total }, (_, index) => `${profile}-${index + 1}`))];
export const roleStages = role => role === 'quality' ? ['catalog', 'architecture:impact', 'typecheck', 'lint', 'engineering', 'registrations', 'audit'] :
  role === 'build' ? ['build', 'build:portable', 'inventory-hosted', 'inventory-portable', 'inventory-performance'] : [role.split('-')[0]];

export function validateParallelEvidence(parallel, profiles, fingerprint, maxAge, now = Date.now()) {
  assert.equal(parallel.version, 1); assert.ok(['full', 'incremental'].includes(parallel.mode));
  assert.deepEqual(parallel.shards, SHARDS);
  const expected = parallel.mode === 'full' ? ROLES : ['quality', 'unit-1', 'unit-2'];
  assert.deepEqual(parallel.jobs.map(job => job.role).sort(), [...expected].sort(), 'Incomplete parallel jobs');
  const first = parallel.jobs[0];
  for (const job of parallel.jobs) {
    assert.equal(job.fingerprint, fingerprint); assert.equal(job.passed, true);
    for (const key of ['tree', 'input', 'runId', 'attempt', 'environment']) assert.deepEqual(job[key], first[key]);
    assert.deepEqual(job.stages.map(stage => stage.id), roleStages(job.role));
    assert.ok(job.stages.every(stage => stage.code === 0));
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
  if (parallel.mode === 'incremental') {
    assert.ok(parallel.reuse?.origin?.artifactId > 0); assert.match(parallel.reuse.origin.digest, /^sha256:[a-f0-9]{64}$/u);
    const age = now - Date.parse(parallel.reuse.acceptedAt);
    assert.ok(age >= 0 && age <= maxAge, 'Incremental baseline expired');
    assert.deepEqual(parallel.reuse.profiles, ['hosted', 'portable', 'performance']);
    assert.match(parallel.reuse.input, /^[a-f0-9]{64}$/u);
  }
}

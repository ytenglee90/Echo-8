import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { matchingInput } from './verification-inputs.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const complete = record => Boolean(record && record.outcome === 'passed' && record.unchanged &&
  (record.profile === 'build' ? /^[a-f0-9]{64}$/u.test(record.htmlSha256) : record.tests?.length && record.tests.every(test => test.status === 'passed')));
export function validAge(acceptedAt, maxAge, now = Date.now()) {
  const age = now - Date.parse(acceptedAt); return Number.isFinite(age) && age >= 0 && age <= maxAge;
}
export function reusableProfile(record, previousInput, currentInput, maxAge, now = Date.now()) {
  return Boolean(complete(record) && matchingInput(previousInput, currentInput) && validAge(record.acceptedAt ?? record.createdAt, maxAge, now));
}
/** Keep immutable source facts; only the current-input attestation gets the new global fingerprint. */
export function reuseProfile(record, { input, fingerprint, origin, maxAge, htmlSha256 = '', now = Date.now() }) {
  assert.ok(complete(record));
  const original = record.reuse?.original ?? record;
  const acceptedAt = record.acceptedAt ?? record.createdAt;
  assert.ok(validAge(acceptedAt, maxAge, now), 'Original profile acceptance expired');
  assert.equal(record.inputKey, input.key, 'Profile input proof differs');
  assert.ok(input.cacheable, 'Opaque profile inputs require fresh execution');
  const reuse = { original, originalSha256: hash(original), origin: record.reuse?.origin ?? origin, acceptedAt,
    ...(htmlSha256 ? { htmlSha256 } : {}) };
  return { ...original, fingerprint, sourceFingerprint: original.fingerprint, inputKey: input.key, acceptedAt, unchanged: true, reuse };
}
export function validateReusedProfile(record, input, maxAge, now = Date.now()) {
  const proof = record.reuse; assert.ok(proof && input.cacheable);
  assert.equal(proof.originalSha256, hash(proof.original), 'Original profile was altered');
  assert.deepEqual(record.tests, proof.original.tests, 'Reused cases differ from their original acceptance');
  assert.equal(record.sourceFingerprint, proof.original.fingerprint); assert.equal(record.inputKey, input.key);
  assert.equal(proof.original.inputKey, input.key); assert.equal(record.acceptedAt, proof.acceptedAt);
  assert.equal(record.acceptedAt, proof.original.acceptedAt ?? proof.original.createdAt, 'Original acceptance cannot be renewed');
  if (record.profile === 'build') assert.equal(record.htmlSha256, proof.original.htmlSha256);
  assert.ok(validAge(record.acceptedAt, maxAge, now)); assert.equal(proof.original.outcome, 'passed'); assert.equal(proof.original.unchanged, true);
  assert.ok(proof.origin.runId > 0 && proof.origin.attempt > 0 && proof.origin.artifactId > 0);
  assert.match(proof.origin.digest, /^sha256:[a-f0-9]{64}$/u);
}
export function unitPlan(inputs, baseline, maxAge, now = Date.now()) {
  const fresh = [], reused = [];
  for (const [file, input] of Object.entries(inputs)) {
    const segment = baseline?.segments?.[file];
    if (segment && segment.cacheable && input.cacheable && segment.inputKey === input.key && segment.tests.length && segment.tests.every(test => test.status === 'passed' && test.file === file) &&
      validAge(segment.acceptedAt, maxAge, now)) reused.push(file); else fresh.push(file);
  }
  return { fresh, reused };
}
export function mergeUnitSegments(inputs, records, baseline, { fingerprint, origin, maxAge, now = Date.now() }) {
  const expected = unitPlan(inputs, baseline, maxAge, now), freshTests = records.flatMap(record => record.tests);
  assert.deepEqual([...new Set(freshTests.map(test => test.file))].sort(), expected.fresh.sort(), 'Fresh unit files omitted or unexpectedly executed');
  assert.ok(freshTests.every(test => test.status === 'passed'), 'Failed or skipped unit case');
  /** @type {Record<string,{inputKey:string,cacheable:boolean,acceptedAt:string,fingerprint:string,tests:Array<{file:string,name:string,status:string}>,origin?:{runId:number,attempt:number,artifactId:number,digest:string}}>} */
  const segments = {};
  for (const [file, input] of Object.entries(inputs)) {
    if (expected.reused.includes(file)) {
      const previous = baseline.segments[file];
      segments[file] = { ...previous, origin: previous.origin ?? origin };
    } else {
      const tests = freshTests.filter(test => test.file === file); assert.ok(tests.length);
      segments[file] = { inputKey: input.key, cacheable: input.cacheable, acceptedAt: new Date(now).toISOString(), fingerprint, tests };
    }
  }
  return { version: 1, profile: 'unit', fingerprint, createdAt: new Date(now).toISOString(), unchanged: true, outcome: 'passed',
    acceptedAt: Object.values(segments).map(segment => segment.acceptedAt).sort()[0], tests: Object.values(segments).flatMap(segment => segment.tests), segments };
}
export function validateUnitSegments(record, inputs, maxAge, now = Date.now()) {
  assert.deepEqual(Object.keys(record.segments).sort(), Object.keys(inputs).sort(), 'Unit input inventory differs');
  assert.deepEqual(record.tests, Object.values(record.segments).flatMap(segment => segment.tests));
  for (const [file, segment] of Object.entries(record.segments)) {
    assert.equal(segment.inputKey, inputs[file].key); assert.ok(segment.tests.length && segment.tests.every(test => test.file === file && test.status === 'passed'));
    assert.ok(validAge(segment.acceptedAt, maxAge, now));
    if (segment.origin) {
      assert.ok(inputs[file].cacheable); assert.ok(segment.origin.runId > 0 && segment.origin.artifactId > 0);
      assert.match(segment.origin.digest, /^sha256:[a-f0-9]{64}$/u);
    } else assert.equal(segment.fingerprint, record.fingerprint, 'A fresh segment requires the current source');
  }
}

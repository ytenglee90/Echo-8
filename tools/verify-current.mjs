import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { sourceFingerprint } from './architecture-evidence.mjs';
import { executeVerificationCommands, validateVerificationWorkflow } from './lib/verification-workflow.mjs';
import { localAcceptance, saveLocalAcceptance, workspaceDigest } from './lib/delivery-evidence.mjs';

const args = process.argv.slice(2);
assert.ok(args.length === 0 || args.length === 1 && args[0] === '--force', 'Only --force is accepted; full verification cannot filter tests');
const config = JSON.parse(readFileSync('docs/project/verification.json', 'utf8'));
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
validateVerificationWorkflow(config, scripts, readFileSync('.github/workflows/verify.yml', 'utf8'));
if (!args.includes('--force') && process.env.GITHUB_ACTIONS !== 'true') {
  try {
    console.log('Reused complete local acceptance: ' + JSON.stringify(localAcceptance()));
    process.exit(0);
  } catch { console.log('No valid complete local acceptance; running all required checks.'); }
}
const fingerprint = sourceFingerprint();
const input = workspaceDigest();
const report = { version: 1, fingerprint, input, startedAt: new Date().toISOString(), passed: false, unchanged: true, stages: [] };
const save = () => { mkdirSync('test-results/architecture', { recursive: true }); writeFileSync('test-results/architecture/workflow.json', JSON.stringify(report, null, 2)); };
save();
try {
  await executeVerificationCommands(config.commands, {
    resolveCommand: ([name, ...args]) => {
      assert.equal(sourceFingerprint(), fingerprint, 'Source changed during the verification workflow');
      assert.equal(workspaceDigest(), input, 'Working inputs changed during the verification workflow');
      console.log(`\nVerifying: ${name} ${args.join(' ')}`);
      if (name === 'node') return [process.execPath, ...args];
      assert.equal(name, 'pnpm');
      assert.ok(process.env.npm_execpath && /pnpm/i.test(process.env.npm_execpath), 'Run this workflow through pnpm run verify:current');
      return [process.execPath, process.env.npm_execpath, ...args];
    },
    onResult: (id, code) => {
      report.stages.push({ id, code }); report.unchanged = sourceFingerprint() === fingerprint && workspaceDigest() === input; save();
      assert.ok(report.unchanged, 'Source changed during ' + id);
    },
  });
  report.passed = true;
} catch (error) { report.error = String(error); process.exitCode = 1; console.error(error); }
finally {
  report.finishedAt = new Date().toISOString(); report.unchanged = sourceFingerprint() === fingerprint && workspaceDigest() === input;
  if (!report.unchanged) { report.passed = false; process.exitCode = 1; } save();
  if (report.passed && report.unchanged) saveLocalAcceptance();
}

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { parse } from 'yaml';

export const VERIFICATION_CHECKS = ['catalog', 'architecture:impact', 'typecheck', 'lint', 'test', 'test:e2e',
  'test:performance-browser', 'build', 'build:portable', 'test:portable', 'test:architecture:report'];

export function validateVerificationWorkflow(config, scripts, workflowText) {
  assert.deepEqual(config.required_checks, VERIFICATION_CHECKS, 'Keep every required delivery check in order');
  assert.deepEqual(config.commands.map(command => command.id), VERIFICATION_CHECKS);
  for (const command of config.commands) {
    assert.deepEqual(command.argv, command.id === 'catalog' ? ['node', '--experimental-strip-types', 'tools/echo8-catalog.mjs'] : ['pnpm', 'run', command.id]);
    if (command.id !== 'catalog') assert.ok(scripts[command.id], 'Missing script: ' + command.id);
  }
  assert.equal(scripts['verify:current'], 'node tools/verify-current.mjs');
  assert.equal(scripts.verify, 'pnpm audit --prod && pnpm run verify:current', 'Keep dependency audit and one local verification workflow');
  const job = parse(workflowText).jobs['architecture-and-ui'];
  assert.ok(job && !job['continue-on-error'] && !job.if);
  const validation = job.steps.filter(step => step.run === 'pnpm run verify');
  assert.equal(validation.length, 1, 'CI must invoke the canonical verification workflow once');
  assert.ok(!validation[0]['continue-on-error'] && !validation[0].if, 'CI verification cannot be optional');
  assert.ok(job.steps.some(step => step.uses?.startsWith('actions/checkout@') && step.with?.['fetch-depth'] === 0), 'Impact analysis needs checkout history');
  assert.equal(job.steps.filter(step => step.run?.startsWith('pnpm exec playwright install')).length, 1);
  assert.ok(job.steps.some(step => step.run === 'pnpm exec playwright install --with-deps chromium'));
}

/** No shell interpolation; the caller supplies only validated argument arrays. */
export async function executeVerificationCommands(commands, { resolveCommand, cwd = process.cwd(), env = process.env, onResult = (id, code) => { void id; void code; } }) {
  for (const command of commands) {
    const [file, ...args] = resolveCommand(command.argv);
    const code = await new Promise((resolve, reject) => {
      const child = spawn(file, args, { cwd, env, shell: false, stdio: 'inherit', windowsHide: true });
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(signal ? 1 : code ?? 1));
    });
    await onResult(command.id, code);
    if (code !== 0) throw new Error(`Verification stopped at ${command.id} (exit ${code})`);
  }
}

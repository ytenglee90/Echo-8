import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { parse } from 'yaml';

export const VERIFICATION_CHECKS = ['catalog', 'architecture:impact', 'typecheck', 'lint', 'test', 'test:e2e',
  'test:performance-browser', 'build', 'build:portable', 'test:portable', 'test:architecture:report'];

export function validateVerificationWorkflow(config, scripts, workflowText) {
  assert.equal(config.delivery.version, 1);
  assert.deepEqual(config.delivery.outputs, ['artifacts/Echo-8.html', 'artifacts/Echo-8-text-assist-rules.txt', 'artifacts/SHA256SUMS.txt']);
  assert.ok(config.delivery.max_age_ms > 0 && config.delivery.max_age_ms <= 86400000, 'Reuse cannot outlive its accepted window');
  for (const [profile, minimum] of Object.entries({ unit: 1719, hosted: 457, portable: 243, performance: 4 }))
    assert.ok(config.delivery.minimum_cases[profile] >= minimum, 'Existing coverage cannot be reduced');
  assert.deepEqual(config.required_checks, VERIFICATION_CHECKS, 'Keep every required delivery check in order');
  assert.deepEqual(config.commands.map(command => command.id), VERIFICATION_CHECKS);
  for (const command of config.commands) {
    assert.deepEqual(command.argv, command.id === 'catalog' ? ['node', '--experimental-strip-types', 'tools/echo8-catalog.mjs'] : ['pnpm', 'run', command.id]);
    if (command.id !== 'catalog') assert.ok(scripts[command.id], 'Missing script: ' + command.id);
  }
  assert.equal(scripts['verify:current'], 'node tools/verify-current.mjs');
  assert.equal(scripts.verify, 'pnpm audit --prod && node tools/verify-current.mjs --force', 'Keep dependency audit and force complete CI verification');
  assert.equal(scripts['deploy:cloudflare'], 'node tools/release-current.mjs --deploy', 'Deploy the verified build without rebuilding');
  const workflow = parse(workflowText), full = "steps.acceptance.outputs.mode == 'full'", reused = "steps.acceptance.outputs.mode == 'reused'";
  assert.deepEqual(workflow.on.push.branches, ['main'], 'Branch pushes must not duplicate PR verification');
  assert.ok(Object.hasOwn(workflow.on, 'pull_request') && Object.hasOwn(workflow.on, 'workflow_dispatch'));
  assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push', 'workflow_dispatch']);
  assert.deepEqual(workflow.permissions, { contents: 'read', actions: 'read', 'pull-requests': 'read' }, 'Verification uses read-only permissions');
  assert.equal(workflow.concurrency.group, 'verify-${{ github.event.pull_request.number || github.ref }}');
  assert.equal(workflow.concurrency['cancel-in-progress'], "${{ github.event_name == 'pull_request' }}");
  const job = workflow.jobs['architecture-and-ui'];
  assert.ok(job && !job['continue-on-error'] && !job.if);
  assert.equal(job['runs-on'], 'ubuntu-latest');
  assert.equal(job.steps.find(step => step.uses?.startsWith('actions/setup-node@'))?.with?.['node-version'], '22.13.0');
  assert.equal(job.steps.find(step => step.uses?.startsWith('pnpm/action-setup@'))?.with?.version, '11.19.0');
  assert.equal(job.steps.find(step => step.uses?.startsWith('actions/setup-python@'))?.with?.['python-version'], '3.12');
  assert.ok(job.steps.every(step => !step['continue-on-error']), 'Gate steps cannot be optional');
  const validation = job.steps.filter(step => step.run === 'pnpm run verify');
  assert.equal(validation.length, 1, 'CI must invoke the canonical verification workflow once');
  assert.equal(validation[0].if, full, 'Full verification may only use the validated full/reuse decision');
  const select = job.steps.find(step => step.id === 'acceptance');
  assert.ok(select && !select.if && select.run === 'node tools/ci-delivery.mjs select');
  for (const command of ['node tools/ci-delivery.mjs pack', 'pnpm exec playwright install --with-deps chromium'])
    assert.equal(job.steps.find(step => step.run === command)?.if, full);
  const upload = job.steps.find(step => step.id === 'delivery');
  assert.ok(upload?.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(upload.if, full); assert.equal(upload.with['include-hidden-files'], true);
  assert.equal(upload.with.path, 'test-results/delivery/'); assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(job.steps.find(step => step.run === 'pnpm audit --prod')?.if, reused, 'Reused results still require a fresh audit');
  const record = job.steps.find(step => step.run === 'node tools/ci-delivery.mjs record');
  assert.ok(record && !record.if && job.steps.indexOf(record) > job.steps.indexOf(upload), 'The required gate must record validated provenance');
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

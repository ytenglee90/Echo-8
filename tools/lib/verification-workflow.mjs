import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { SHARDS } from './parallel-policy.mjs';

export const VERIFICATION_CHECKS = ['catalog', 'architecture:impact', 'typecheck', 'lint', 'test', 'test:e2e',
  'test:performance-browser', 'build', 'build:portable', 'test:portable', 'test:architecture:report'];

export function validateVerificationWorkflow(config, scripts, workflowText) {
  assert.equal(config.delivery.version, 2);
  assert.deepEqual(config.delivery.outputs, ['artifacts/Echo-8.html', 'artifacts/Echo-8-text-assist-rules.txt', 'artifacts/SHA256SUMS.txt']);
  assert.ok(config.delivery.max_age_ms > 0 && config.delivery.max_age_ms <= 86400000, 'Reuse cannot outlive its accepted window');
  for (const [profile, minimum] of Object.entries({ unit: 1740, hosted: 457, portable: 243, performance: 4 }))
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
  const workflow = parse(workflowText);
  assert.deepEqual(workflow.on.push.branches, ['main'], 'Branch pushes must not duplicate PR verification');
  assert.ok(Object.hasOwn(workflow.on, 'pull_request') && Object.hasOwn(workflow.on, 'workflow_dispatch'));
  assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push', 'workflow_dispatch']);
  assert.deepEqual(workflow.permissions, { contents: 'read', actions: 'read', 'pull-requests': 'read' }, 'Verification uses read-only permissions');
  assert.equal(workflow.concurrency.group, 'verify-${{ github.event.pull_request.number || github.ref }}');
  assert.equal(workflow.concurrency['cancel-in-progress'], "${{ github.event_name == 'pull_request' }}");
  const roles = ['plan', 'quality', 'unit', 'build', 'hosted', 'portable', 'performance', 'architecture-and-ui'];
  assert.deepEqual(Object.keys(workflow.jobs).sort(), [...roles].sort(), 'Every parallel verification role is mandatory');
  for (const [role, value] of Object.entries(workflow.jobs)) {
    assert.equal(value['runs-on'], 'ubuntu-latest');
    assert.ok(!value['continue-on-error'] && value.steps.every(step => !step['continue-on-error']), 'Gate jobs and steps cannot be optional');
    assert.ok(value['timeout-minutes'] > 0 && value['timeout-minutes'] <= 60, 'Keep bounded execution');
    assert.ok(value.steps.some(step => step.uses === 'actions/checkout@v4' && step.with?.['fetch-depth'] === 0), 'Impact analysis needs checkout history');
    assert.ok(value.steps.some(step => step.uses === './.github/actions/setup' && !step.if), 'Use one pinned environment');
    if (role !== 'architecture-and-ui' && role !== 'plan') {
      assert.deepEqual(value.needs, role === 'portable' ? ['plan', 'build'] : 'plan');
      assert.equal(value.if, ['quality', 'unit'].includes(role) ? "needs.plan.outputs.mode != 'reused'" : role === 'portable' ?
        "always() && needs.plan.result == 'success' && (needs.plan.outputs.portable == 'run' || needs.build.outputs.portable == 'run')" : `needs.plan.outputs.${role} == 'run'`);
      const suffix = ['unit', 'hosted', 'portable'].includes(role) ? '-${{ matrix.shard }}' : role === 'performance' ? '-1' : '';
      assert.ok(value.steps.some(step => step.run === `pnpm run ci:parallel job ${role}${suffix}` && !step.if), 'Missing actual job command');
      assert.equal(value.steps.find(step=>step.run===`pnpm run ci:parallel job ${role}${suffix}`).env.GITHUB_TOKEN,'${{ github.token }}');
    }
  }
  for (const role of ['unit','hosted','portable']) {
    const shards = Array.from({length: SHARDS[role]}, (_,index)=>index+1);
    assert.deepEqual(workflow.jobs[role].strategy.matrix, { shard: shards }, 'Shard coverage cannot be reduced');
    assert.equal(workflow.jobs[role].strategy['fail-fast'], false, 'Preserve independent shard evidence');
  }
  for (const role of ['hosted', 'portable', 'performance']) {
    const steps = workflow.jobs[role].steps;
    assert.equal(steps.find(step => step.uses === './.github/actions/setup').with.browser, 'true');
    assert.equal(steps.find(step => step.uses === './.github/actions/test-evidence')?.if, 'always()');
  }
  const plan = workflow.jobs.plan;
  assert.ok(!plan.if && !plan.needs);
  assert.ok(plan.steps.some(step => step.id === 'plan' && step.run === 'pnpm run ci:parallel plan' && !step.if));
  assert.equal(plan.outputs.mode, '${{ steps.plan.outputs.mode }}');
  for (const profile of ['build','hosted','portable','performance']) assert.equal(plan.outputs[profile], '${{ steps.plan.outputs.'+profile+' }}');
  assert.equal(workflow.jobs.build.outputs.portable, '${{ steps.build.outputs.portable }}');
  assert.equal(workflow.jobs.build.steps.find(step=>step.id==='build')?.run, 'pnpm run ci:parallel job build');
  assert.ok(!workflow.env.GITHUB_TOKEN,'Credentials must not be exposed to install/build setup');
  const baseline = plan.steps.find(step => step.with?.name === 'ci-baseline-${{ github.run_id }}-${{ github.run_attempt }}');
  assert.equal(baseline?.if, "steps.plan.outputs.baseline == 'true'"); assert.equal(baseline?.with?.['include-hidden-files'], true);
  const job = workflow.jobs['architecture-and-ui'];
  assert.equal(job.if, 'always()', 'The required gate must run when a dependency fails');
  assert.deepEqual(job.needs, roles.filter(role => role !== 'architecture-and-ui'));
  const aggregate = job.steps.find(step => step.run === 'pnpm run ci:parallel aggregate');
  assert.ok(aggregate && !aggregate.if); assert.equal(aggregate.env.CI_NEEDS, '${{ toJSON(needs) }}');
  assert.equal(job.steps.find(step => step.run === 'node tools/ci-delivery.mjs pack')?.if, "needs.plan.outputs.mode != 'reused'");
  const upload = job.steps.find(step => step.id === 'delivery');
  assert.ok(upload?.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(upload.if, "needs.plan.outputs.mode != 'reused'"); assert.equal(upload.with['include-hidden-files'], true);
  assert.equal(upload.with.path, 'test-results/delivery/'); assert.equal(upload.with['if-no-files-found'], 'error');
  const record = job.steps.find(step => step.run === 'node tools/ci-delivery.mjs record');
  assert.ok(record && !record.if && job.steps.indexOf(record) > job.steps.indexOf(upload), 'The required gate must record validated provenance');
  assert.equal(scripts['ci:parallel'], 'node tools/ci-parallel.mjs');
  assert.equal(scripts['deliver:current'], 'node tools/deliver-current.mjs');
  validateSetupAction(readFileSync('.github/actions/setup/action.yml', 'utf8'));
  validateNotificationWorkflow(readFileSync('.github/workflows/notify.yml', 'utf8'));
}

export function validateSetupAction(text) {
  const action = parse(text), steps = action.runs.steps;
  assert.equal(action.runs.using, 'composite'); assert.ok(steps.every(step => !step['continue-on-error']));
  assert.equal(steps.find(step => step.uses === 'actions/setup-node@v4')?.with?.['node-version'], '22.13.0');
  assert.equal(steps.find(step => step.uses === 'actions/setup-node@v4')?.with?.cache, 'pnpm');
  assert.equal(steps.find(step => step.uses === 'pnpm/action-setup@v4')?.with?.version, '11.19.0');
  assert.equal(steps.find(step => step.uses === 'actions/setup-python@v5')?.with?.['python-version'], '3.12');
  assert.ok(steps.some(step => step.run === 'pnpm install --frozen-lockfile' && !step.if));
  assert.ok(steps.some(step => step.run === 'pnpm exec playwright install --with-deps chromium' && step.if === "inputs.browser == 'true'"));
  const cache = steps.find(step => step.id === 'chromium');
  assert.equal(cache?.uses, 'actions/cache@v4'); assert.equal(cache.with.path, '~/.cache/ms-playwright');
  assert.equal(cache.with.key, "chromium-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('pnpm-lock.yaml') }}");
  assert.ok(!cache.with['restore-keys'], 'Browser cache must match its pinned dependencies');
}

export function validateNotificationWorkflow(text) {
  const workflow = parse(text);
  assert.deepEqual(workflow.on.workflow_run, { workflows: ['verify'], types: ['completed'] });
  assert.deepEqual(workflow.permissions, {});
  const job = workflow.jobs.notify;
  assert.deepEqual(job.permissions, { contents: 'read', actions: 'read', 'pull-requests': 'write' });
  assert.equal(job.steps.length, 1); assert.equal(job.steps[0].uses, 'actions/github-script@v7');
  const script = job.steps[0].with.script;
  assert.ok(!/checkout|downloadArtifact|exec\(|require\(|import\(/u.test(script), 'Notification never executes or downloads PR code');
  for (const guard of ['run.status !== \'completed\'', 'run.head_repository.full_name !== fullName', 'pr.head.sha === run.head_sha',
    "comment.user?.login === 'github-actions[bot]'", 'issues.updateComment', 'issues.createComment']) assert.ok(script.includes(guard), 'Notification guard missing');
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

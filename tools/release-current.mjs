import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { githubClient } from './lib/github-delivery.mjs';
import { git, readJson, sha256 } from './lib/delivery-evidence.mjs';
import { downloadArtifact, downloadBundle } from './lib/delivery-download.mjs';
import { validateProtection } from './lib/delivery-operation.mjs';

const args = process.argv.slice(2);
const publish = args.includes('--publish'), deploy = args.includes('--deploy');
const flags = new Map();
for (let index = 0; index < args.length; index++) {
  const name = args[index];
  if (['--publish', '--deploy'].includes(name)) continue;
  assert.ok(['--run', '--tag', '--operation'].includes(name) && args[index + 1] && !flags.has(name), 'Use --run ID, --tag TAG, --operation FILE, --publish and/or --deploy');
  flags.set(name, args[++index]);
}
const tag = flags.get('--tag');
const operationFile=flags.get('--operation')?path.resolve(flags.get('--operation')):undefined;
if(operationFile)assert.ok(operationFile.startsWith(path.resolve('test-results/delivery-operations')+path.sep)&&operationFile.endsWith('.json'),'Release operation must remain in its workspace journal');
const previous=operationFile&&fs.existsSync(operationFile)?readJson(operationFile):undefined;
if (publish) assert.ok(tag && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u.test(tag), 'Publishing requires a valid --tag');
assert.equal(git('status', '--porcelain'), '', 'Release requires a clean working tree');
const repo = git('remote', 'get-url', 'origin').replace(/\.git$/u, '').match(/github\.com[:/]([^/]+\/[^/]+)$/u)?.[1]; assert.ok(repo);
const base = `/repos/${repo}`, client = githubClient();
const main = await client.api(`${base}/git/ref/heads/main`);
assert.equal(git('rev-parse', 'HEAD'), main.object.sha, 'Checkout current main before preparing a release');
const runs = await client.api(`${base}/actions/workflows/verify.yml/runs?head_sha=${main.object.sha}&per_page=30`);
const run = runs.workflow_runs.find(run => run.head_branch === 'main' && ['push', 'workflow_dispatch'].includes(run.event));
assert.ok(run && run.status === 'completed' && run.conclusion === 'success', 'Latest current-main gate has not passed');
if (flags.has('--run')) assert.equal(String(run.id), flags.get('--run'), 'Only the latest current-main gate can authorize release');
assert.equal(run.repository.full_name, repo); assert.equal(run.head_repository.full_name, repo);
assert.equal(run.path, '.github/workflows/verify.yml');
const protection = await client.api(`${base}/branches/main/protection`);
validateProtection(protection);
const artifacts = await client.api(`${base}/actions/runs/${run.id}/artifacts?per_page=100`);
const gateArtifact = artifacts.artifacts.find(artifact => artifact.name === `architecture-acceptance-${run.id}-${run.run_attempt}` && !artifact.expired); assert.ok(gateArtifact);
fs.mkdirSync('test-results', { recursive: true });
const directory = fs.mkdtempSync('test-results/release-current-');
await downloadArtifact(client, repo, gateArtifact, path.join(directory, 'gate'));
const gate = readJson(path.join(directory, 'gate/delivery.json')), tree = git('rev-parse', 'HEAD^{tree}');
assert.equal(gate.version, 1); assert.equal(gate.tree, tree); assert.equal(gate.commit, main.object.sha);
assert.equal(gate.repository, repo); assert.equal(gate.runId, run.id);
assert.equal(gate.attempt, run.run_attempt);
const originRun = await client.api(`${base}/actions/runs/${gate.origin.runId}`);
const originArtifact = await client.api(`${base}/actions/artifacts/${gate.origin.artifactId}`);
assert.equal(originArtifact.digest, gate.origin.digest); assert.equal(originRun.run_attempt, gate.origin.attempt);
const bundle = path.join(directory, 'bundle');
const { receipt, summary } = await downloadBundle(client, repo, originRun, originArtifact, tree, bundle);
assert.equal(receipt.fingerprint, readJson(path.join(directory, 'gate/workflow.json')).fingerprint);
assert.equal(summary.htmlSha256, gate.htmlSha256);
const plan = { version: 1, commit: main.object.sha, tree, run: run.id, url: run.html_url, origin: gate.origin,
  bundle: path.resolve(bundle), tag, summary, publish, deploy };
const savePlan=()=>{fs.writeFileSync('test-results/release-plan.json',JSON.stringify(plan,null,2));if(operationFile)fs.writeFileSync(operationFile,JSON.stringify(plan,null,2));};
if(previous){assert.equal(previous.commit,plan.commit,'Release operation source changed');assert.deepEqual(previous.origin,plan.origin,'Release operation artifact changed');assert.equal(previous.tag,plan.tag);if(previous.deployment)plan.deployment=previous.deployment;}
savePlan(); console.log(JSON.stringify(plan));

// Fresh dependency audit without rebuilding, replacing or modifying the accepted artifact.
const pnpm = process.env.npm_execpath; assert.ok(pnpm && /pnpm/iu.test(pnpm), 'Use pnpm run release:current');
const execute = values => execFileSync(process.execPath, [pnpm, ...values], { stdio: 'inherit', windowsHide: true });
execute(['audit', '--prod']);
assert.equal((await client.api(`${base}/git/ref/heads/main`)).object.sha, main.object.sha, 'Main moved while preparing the release');
if (deploy) {
  const config = readJson(path.join(bundle, 'dist/server/wrangler.json'));
  assert.equal(config.name, 'echo8'); assert.equal(config.vars.PUBLIC_APP_ORIGIN, 'https://echo8.ytenglee90.workers.dev');
  if(!plan.deployment){
    assert.ok(!previous?.deploymentStartedAt,'A previous deployment has an unknown outcome; inspect it before another upload');
    plan.deploymentStartedAt=new Date().toISOString();savePlan();
    execute(['exec', 'vinext-cloudflare', 'deploy', '--skip-build', '--config', path.join(bundle, 'dist/server/wrangler.json')]);
    plan.deployment={completedAt:new Date().toISOString(),commit:plan.commit,artifactDigest:gate.origin.digest};savePlan();
  }else{assert.equal(plan.deployment.commit,plan.commit);assert.equal(plan.deployment.artifactDigest,gate.origin.digest);}
  execFileSync(process.execPath, ['tools/production-smoke.mjs', bundle], { stdio: 'inherit', windowsHide: true });
  plan.productionSmoke=readJson('test-results/production-smoke.json');savePlan();
}
if (publish) {
  let tagRef;
  try { tagRef = await client.api(`${base}/git/ref/tags/${encodeURIComponent(tag)}`); }
  catch (error) { if (!error.message.includes('HTTP 404')) throw error; }
  if (tagRef) assert.equal(tagRef.object.sha, main.object.sha, 'Existing tag does not identify current main');
  const releases = await client.api(`${base}/releases?per_page=100`);
  let release = releases.find(release => release.tag_name === tag);
  if (release) assert.equal(release.draft, true, 'A published release is immutable; choose a new tag');
  else release = await client.api(`${base}/releases`, 'POST', { tag_name: tag, target_commitish: main.object.sha, name: `Echo-8 ${tag}`, draft: true });
  const acceptanceFile = path.join(directory, 'release-acceptance.json');
  fs.writeFileSync(acceptanceFile, JSON.stringify({ ...plan, bundle: undefined, receipt, verifiedAt: receipt.finishedAt,
    production: deploy ? readJson('test-results/production-smoke.json') : undefined }, null, 2));
  for (const [file, type] of [['artifacts/Echo-8.html', 'text/html'], ['artifacts/Echo-8-text-assist-rules.txt', 'text/plain'], ['artifacts/SHA256SUMS.txt', 'text/plain'], ['release-acceptance.json', 'application/json']]) {
    const name = path.basename(file), bytes = fs.readFileSync(file === 'release-acceptance.json' ? acceptanceFile : path.join(bundle, file));
    const existing = release.assets.find(asset => asset.name === name);
    if (existing) { assert.equal(existing.digest, 'sha256:' + sha256(bytes), 'Draft asset differs; inspect it instead of overwriting'); continue; }
    const response = await client.request(release.upload_url.replace(/\{.*$/u, '') + '?name=' + encodeURIComponent(name), { method: 'POST', body: bytes, headers: { 'Content-Type': type } });
    const asset = await response.json(); assert.equal(asset.size, bytes.length); assert.equal(asset.digest, 'sha256:' + sha256(bytes));
  }
  release = await client.api(`${base}/releases/${release.id}`, 'PATCH', { draft: false,
    body: `Chromium/current version only.\n\nVerified once, published without rebuilding.\n\nCI: ${run.html_url}\n\n${summary.stages} stages; ${summary.goals} goals; ${summary.modules} modules. Cases: ${JSON.stringify(summary.cases)}.\n\nHTML SHA-256: ${summary.htmlSha256}\n\nExact source and artifact provenance are in release-acceptance.json.` });
  for (const asset of release.assets) {
    const response = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(60_000) }); assert.equal(response.status, 200);
    assert.equal('sha256:' + sha256(Buffer.from(await response.arrayBuffer())), asset.digest);
  }
  console.log(JSON.stringify({ published: true, url: release.html_url, verifiedAssets: release.assets.length }));
}

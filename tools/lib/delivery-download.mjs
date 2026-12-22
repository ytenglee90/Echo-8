import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sha256, validateBundle } from './delivery-evidence.mjs';
import { validateOrigin } from './delivery-origin.mjs';

export async function downloadArtifact(client, repo, artifact, destination, { cacheRoot = 'test-results/github-archives' } = {}) {
  assert.equal(artifact.expired, false, 'Delivery artifact expired');
  assert.match(artifact.digest, /^sha256:[a-f0-9]{64}$/u, 'Missing GitHub artifact digest');
  assert.match(repo, /^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9][a-zA-Z0-9_.-]*$/u);
  assert.ok(Number.isSafeInteger(artifact.id) && artifact.id > 0);
  const root=path.resolve(cacheRoot), folder=path.join(root,...repo.split('/'));
  fs.mkdirSync(folder,{recursive:true});
  if(cacheRoot==='test-results/github-archives')assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(process.cwd())+path.sep),'Default archive cache leaves workspace');
  assert.ok(fs.realpathSync(folder).startsWith(fs.realpathSync(root)+path.sep),'Archive cache leaves its root');
  const archive=path.join(folder,`${artifact.id}-${artifact.digest.slice(7)}.zip`);
  if(fs.existsSync(archive))assert.ok(!fs.lstatSync(archive).isSymbolicLink(),'Archive cache cannot be a symlink');
  let bytes=fs.existsSync(archive)?fs.readFileSync(archive):undefined;
  const cached=bytes&&'sha256:'+sha256(bytes)===artifact.digest;
  if(!cached)bytes=await client.download(`/repos/${repo}/actions/artifacts/${artifact.id}/zip`);
  assert.equal('sha256:' + sha256(bytes), artifact.digest, 'GitHub archive digest mismatch');
  if(!cached){
    const pending=archive+`.${process.pid}.${Date.now()}.pending`;
    fs.writeFileSync(pending,bytes,{flag:'wx'});
    if(fs.existsSync(archive)){assert.ok(!fs.lstatSync(archive).isSymbolicLink());fs.rmSync(archive);}
    fs.renameSync(pending,archive);
  }
  // Rehash the original archive and re-extract; never trust a previously expanded mutable folder.
  execFileSync(process.env.ECHO8_PYTHON || 'python', ['tools/extract-delivery.py', archive, destination], { stdio: 'pipe', windowsHide: true });
  return {cached:Boolean(cached),bytes:bytes.length};
}
export async function downloadBundle(client, repo, run, artifact, tree, destination) {
  await downloadArtifact(client, repo, artifact, destination);
  const result = validateBundle(destination, tree);
  validateOrigin({ run, artifact, receipt: result.receipt, repo, tree }); return result;
}

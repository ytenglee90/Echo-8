import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const root = process.cwd();
export const relativeFile = file => path.relative(root, file).replaceAll('\\', '/');
export function sourceFingerprint() {
  const hash = createHash('sha256');
  const files = ['AGENTS.md', '.gitattributes', '.agents/workflows/develop-echo-8.md', '.agents/workflows/verify-echo-8.md',
    'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'portable.html',
    'tsconfig.json',
    'docs/project/architecture-acceptance.json', 'docs/project/module-acceptance.json',
    'docs/project/module-catalog.json', 'docs/project/verification.json', 'docs/project/verification-inputs.json', 'docs/project/code-cleanup.json'];
  for (const folder of ['src', 'app', 'cloud', 'tests', 'e2e', 'portable-e2e', 'browser-performance', 'scripts', 'tools']) {
    files.push(...readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && /\.(?:[cm]?[jt]sx?|json|css|sql|py)$/u.test(entry.name))
      .map(entry => path.join(entry.parentPath, entry.name)));
  }
  files.push(...readdirSync('.github', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(?:ya?ml|[cm]?js|sh)$/u.test(entry.name))
    .map(entry => path.join(entry.parentPath, entry.name)));
  files.push(...readdirSync(root).filter(name => /(?:\.config\.(?:ts|mjs)|^wrangler.*\.jsonc)$/u.test(name)));
  files.push(...readdirSync('public', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name)));
  for (const file of files.sort()) hash.update(relativeFile(path.resolve(file)) + '\0').update(readFileSync(file));
  return hash.digest('hex');
}
export function writeEvidence(profile, fingerprint, tests, outcome, metadata = {}) {
  const finalFingerprint = sourceFingerprint();
  mkdirSync('test-results/architecture', { recursive: true });
  writeFileSync(`test-results/architecture/${profile}.json`, JSON.stringify({
    version: 1, profile, createdAt: new Date().toISOString(), fingerprint,
    unchanged: fingerprint === finalFingerprint, outcome, tests, ...metadata,
  }, null, 2));
}

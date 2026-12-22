import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

export function githubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  assert.ok(!process.env.CI, 'CI requires its scoped GITHUB_TOKEN');
  const credential = spawnSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' }, timeout: 15_000, windowsHide: true });
  const token = /^password=(.+)$/mu.exec(credential.stdout || '')?.[1]?.trim();
  assert.ok(token, 'GitHub credential unavailable; credential output is suppressed'); return token;
}
export function githubClient(token = githubToken()) {
  const request = async (resource, { method = 'GET', body, headers = {}, redirect = 'follow' } = {}) => {
    const url = new URL(resource, 'https://api.github.com');
    assert.ok(['api.github.com', 'uploads.github.com'].includes(url.hostname) && url.protocol === 'https:', 'Unapproved GitHub API origin');
    const response = await fetch(url, { method, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Echo8-delivery', ...headers }, body, redirect, signal: AbortSignal.timeout(30_000) });
    assert.ok(response.ok || response.status === 302 || method === 'GET' && headers['If-None-Match'] && response.status === 304, `GitHub API HTTP ${response.status}`); return response;
  };
  return {
    request,
    api: async (resource, method = 'GET', value) => (await request(resource, { method,
      ...(value === undefined ? {} : { body: JSON.stringify(value), headers: { 'Content-Type': 'application/json' } }) })).json(),
    download: async resource => {
      const redirect = await request(resource, { redirect: 'manual' });
      assert.equal(redirect.status, 302); const url = new URL(redirect.headers.get('location'));
      assert.equal(url.protocol, 'https:');
      // Signed storage URL is followed without forwarding the GitHub credential.
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      assert.equal(response.status, 200); return Buffer.from(await response.arrayBuffer());
    },
  };
}

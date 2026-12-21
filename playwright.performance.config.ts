import { defineConfig, devices } from '@playwright/test';

const externalServer = process.env.PLAYWRIGHT_EXTERNAL_SERVER === 'true';
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);

export default defineConfig({
  testDir: './browser-performance',
  outputDir: './test-results/performance',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [[process.env.CI ? 'github' : 'list'], ['./tools/architecture-playwright-reporter.ts', { profile: 'performance' }]],
  use: {
    baseURL: `http://localhost:${port}`,
    // DOM snapshots and continuous screen capture perturb measured layout/CPU.
    // Keep call traces and capture a still image only after a failure.
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false },
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium-performance',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: externalServer ? undefined : {
    command: `node node_modules/vinext/dist/cli.js dev --port ${port}`,
    env: {
      PLAYWRIGHT_TEST: 'true',
    },
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

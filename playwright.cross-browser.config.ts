import { defineConfig, devices } from '@playwright/test';
import {firefoxTestOptions} from './scripts/lib/firefox-test-options.ts';

const externalServer = process.env.PLAYWRIGHT_EXTERNAL_SERVER === 'true';
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/cross-browser',
  fullyParallel: false,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], launchOptions: { timeout: 20_000,...firefoxTestOptions() } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], launchOptions: { timeout: 20_000 } },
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

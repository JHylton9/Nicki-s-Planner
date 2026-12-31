import { defineConfig, devices } from '@playwright/test';

/** Runs against the production build with an empty Convex server on this computer and the deployed security headers. */
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: { actionTimeout: 5_000, baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure', ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
  webServer: { command: 'node scripts/e2e.ts', url: 'http://127.0.0.1:4173', reuseExistingServer: false, timeout: 120_000 },
});

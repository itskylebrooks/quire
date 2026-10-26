import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against the app and the local Supabase stack (see docs/testing.md).
// Locally they reuse a running `pnpm dev`; in CI they start one.
// E2E_PROD=1 builds nothing itself but starts `next start` on its own port, so the tests run
// against the production build (`pnpm test:e2e:prod`); otherwise they share `pnpm dev`.
const prod = !!process.env.E2E_PROD;
const baseURL =
  process.env.E2E_BASE_URL ?? (prod ? 'http://localhost:3100' : 'http://localhost:3000');

export default defineConfig({
  testDir: 'tests/e2e',
  // Stops the run, saying how to fix it, when the local database is missing a migration.
  globalSetup: './scripts/check-migrations.mjs',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: process.env.CI ? 1 : 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 45_000,
  },
  // Full Chromium in new headless mode: the lighter headless shell can't show notifications.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
  webServer: {
    command: prod ? 'pnpm start -p 3100' : 'pnpm dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI && !prod,
    timeout: 180_000,
  },
});

import { defineConfig, devices } from '@playwright/test';

// Runs against `wrangler dev` with a local D1 seeded by `npm run e2e:seed`, with E2E=1 so the
// worker reveals the right tile ids to the test (never set E2E in production).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  use: { baseURL: 'http://127.0.0.1:8787', trace: 'off' },
  webServer: {
    command: 'npm run build && npx wrangler dev --port 8787 --local --var E2E:1',
    url: 'http://127.0.0.1:8787/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});

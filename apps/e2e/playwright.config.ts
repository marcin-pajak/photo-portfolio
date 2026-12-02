import {defineConfig, devices} from '@playwright/test';

const WEB_URL = 'http://127.0.0.1:4399';
const ADMIN_URL = 'http://127.0.0.1:4319';
process.env.ADMIN_URL ??= ADMIN_URL;

/**
 * Two systems under test:
 *   web    the production build of the public site, served as static files
 *   admin  the back panel, started against a throwaway content directory
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI runners have two cores; use both rather than Playwright's default of one.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', {open: 'never'}]] : [['list']],
  use: {trace: 'retain-on-failure', screenshot: 'only-on-failure'},
  projects: [
    {name: 'web', testDir: './tests/web', use: {...devices['Desktop Chrome'], baseURL: WEB_URL, locale: 'en-GB'}},
    {name: 'web-mobile', testDir: './tests/web', testMatch: /(a11y|mobile)\.spec\.ts/, use: {...devices['Pixel 7'], baseURL: WEB_URL, locale: 'en-GB'}},
    {name: 'admin', testMatch: /admin\.spec\.ts/, use: {...devices['Desktop Chrome'], baseURL: ADMIN_URL}},
  ],
  webServer: [
    {command: 'node serve-dist.mjs 4399', url: `${WEB_URL}/en/`, reuseExistingServer: !process.env.CI, timeout: 30_000},
    {
      command: 'pnpm --filter @portfolio/admin dev:test',
      url: `${ADMIN_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});

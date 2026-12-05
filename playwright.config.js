import { defineConfig } from '@playwright/test';

/* Visual browser tests — run in CI (browsers installed there):
 *   npx playwright install --with-deps chromium && npx playwright test
 * Screenshots land in screenshots/<project>/<step>.png and are uploaded
 * as CI artifacts. */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  retries: 0,
  workers: 2,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://127.0.0.1:8123',
    browserName: 'chromium',
  },
  webServer: {
    command: 'python3 -m http.server 8123 --bind 127.0.0.1',
    url: 'http://127.0.0.1:8123',
    reuseExistingServer: true,
    timeout: 15_000,
  },
  projects: [
    { name: 'phone-portrait', use: { viewport: { width: 390, height: 844 } } },
    { name: 'phone-landscape', use: { viewport: { width: 844, height: 390 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
});

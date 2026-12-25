import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const baseURL = 'http://127.0.0.1:3487';
// Per-run credential shared only by this process, its workers and the local server.
process.env.E2E_SESSION_KEY ??= randomBytes(32).toString('base64url');

export default defineConfig({
  testDir: './e2e',
  forbidOnly: true,
  retries: 0,
  workers: 1, // Each case resets the isolated provider state.
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['./e2e/required-reporter.ts'], ['list'], ['html', { open: 'never' }]],
  updateSnapshots: 'none',
  use: {
    baseURL, browserName: 'chromium', serviceWorkers: 'block', reducedMotion: 'reduce',
    timezoneId: 'America/Chicago', locale: 'en-US', trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'booking', testMatch: ['booking.pw.ts', 'admin.pw.ts'] },
    { name: 'accessibility', testMatch: ['accessibility.pw.ts', 'admin-axe.pw.ts'] },
    { name: 'visual', testMatch: 'visual.pw.ts' },
    ...(['firefox', 'webkit'] as const).map(browserName => ({
      name: browserName, testMatch: ['booking.pw.ts', 'accessibility.pw.ts', 'admin.pw.ts', 'admin-axe.pw.ts'], use: { browserName },
    })),
  ],
  webServer: {
    command: 'node e2e/server.mjs', url: baseURL + '/_fixture',
    reuseExistingServer: false, timeout: 60_000, stdout: 'pipe', stderr: 'pipe',
  },
});

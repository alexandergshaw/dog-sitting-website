import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const baseURL = 'http://127.0.0.1:3487';
const projects = process.argv.filter(arg => arg.startsWith('--project='));
const webkit = !projects.length || projects.includes('--project=webkit');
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
    { name: 'booking', testMatch: ['booking.pw.ts', 'rebook.pw.ts', 'motion.pw.ts', 'admin.pw.ts'] },
    { name: 'accessibility', testMatch: ['accessibility.pw.ts', 'admin-axe.pw.ts'] },
    { name: 'visual', testMatch: ['visual.pw.ts', 'admin-visual.pw.ts', 'customer-visual.pw.ts', 'email-visual.pw.ts'] },
    ...(['firefox', 'webkit'] as const).map(browserName => ({
      name: browserName, testMatch: ['booking.pw.ts', 'rebook.pw.ts', 'motion.pw.ts', 'accessibility.pw.ts', 'admin.pw.ts', 'admin-axe.pw.ts'],
      use: browserName === 'webkit'
        ? { browserName, baseURL: 'https://127.0.0.1:3488', ignoreHTTPSErrors: true }
        : { browserName },
    })),
  ],
  webServer: {
    command: 'node e2e/server.mjs' + (webkit ? ' --tls' : ''), url: baseURL + '/_fixture',
    reuseExistingServer: false, timeout: 60_000, stdout: 'pipe', stderr: 'pipe',
  },
});

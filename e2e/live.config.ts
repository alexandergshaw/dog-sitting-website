import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.', testMatch: 'smoke.pw.ts', forbidOnly: true, retries: 0, workers: 1,
  timeout: 90_000, reporter: 'list',
  use: {
    baseURL: 'https://omahadogden.com/', serviceWorkers: 'block', reducedMotion: 'reduce',
    screenshot: 'off', trace: 'off', video: 'off',
  },
});

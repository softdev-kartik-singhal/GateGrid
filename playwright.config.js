import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'apps/api/e2e',
  outputDir: '.local/playwright',
  workers: 1,
  timeout: 60000,
  use: { channel: 'chrome' },
});

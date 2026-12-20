import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./apps/api/tests/global-setup.ts'],
    maxWorkers: 2,
  },
});

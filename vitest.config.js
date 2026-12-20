import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/api/tests/**/*.test.ts'],
    globalSetup: ['./apps/api/tests/global-setup.ts'],
    maxWorkers: 2,
  },
});

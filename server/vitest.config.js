import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/globalSetup.js',
    setupFiles: './tests/setupEnv.js',
    fileParallelism: false,
    // Real passwords are slow to check on purpose, so a busy computer can need longer than the usual 5 seconds
    testTimeout: 30_000,
  },
});

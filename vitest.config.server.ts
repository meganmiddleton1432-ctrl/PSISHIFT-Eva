import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    include: [
      'server/tests/**/*.test.ts',
      'client/src/**/__tests__/**/*.test.ts',
    ],
    environment: 'node',
    globals: false,
    testTimeout: 15000,
    pool: 'forks',
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@': path.resolve(__dirname, 'client/src'),
    },
  },
});

import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    include: [
      'server/tests/**/*.test.ts',
      'client/src/**/__tests__/**/*.test.ts',
      'client/src/**/__tests__/**/*.test.tsx',
    ],
    environment: 'node',
    // Per-file `// @vitest-environment jsdom` pragmas opt UI tests into a DOM
    // environment without forcing every test (e.g. server/, pure-logic specs)
    // to pay the jsdom startup cost.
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
  // The TSX UI tests use the new JSX transform (no `import React`); vite/esbuild
  // needs to be told to emit `jsx-runtime` calls instead of `React.createElement`.
  esbuild: {
    jsx: 'automatic',
  },
});

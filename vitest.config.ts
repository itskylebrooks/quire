import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    // Unit tests only; tests/api and tests/e2e need the local stack (see docs/testing.md).
    include: ['tests/*.test.ts'],
  },
  resolve: {
    alias: {
      '@features': path.resolve(__dirname, './src/features'),
      '@shared': path.resolve(__dirname, './src/shared'),
      '@i18n': path.resolve(__dirname, './src/i18n'),
      // Server modules guard against client bundles; tests run them on the server anyway.
      'server-only': path.resolve(__dirname, './tests/api/server-only.ts'),
    },
  },
});

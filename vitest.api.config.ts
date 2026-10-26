import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// API tests: the REST and Storage APIs exactly as a browser (or an attacker) sees them, against
// the local Supabase stack. Files run one at a time; each creates and deletes its own users.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/api/**/*.test.ts'],
    setupFiles: ['tests/api/setup.ts'],
    // Stops the run, saying how to fix it, when the local database is missing a migration.
    globalSetup: ['scripts/check-migrations.mjs'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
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

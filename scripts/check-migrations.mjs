#!/usr/bin/env node
/**
 * Is the local database missing migrations from supabase/migrations? A database one migration
 * behind fails far from the cause: a function the app calls with a newer signature isn't found,
 * the action ignores the error, and a test sees a view count stay at 0. This says so up front.
 *
 * The API and browser tests run it as their global setup and `pnpm test:db` runs it first: they
 * stop when a migration is missing or the database can't be reached. `pnpm dev` runs it with
 * --warn: it only mentions missing migrations, and says nothing when the Supabase it's pointed at
 * isn't the local one or isn't running yet (the app says so itself).
 *
 * The applied versions are read from `supabase_migrations.schema_migrations` through pg-meta,
 * which the local Supabase serves at /pg/ on its API address for Studio. PostgREST doesn't
 * expose that schema, and this way needs no Postgres driver or Supabase CLI, and checks the
 * database at the address the tests use.
 *
 * Node built-ins only, like setup.mjs.
 */
import { existsSync, readdirSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
// The local Supabase's API address (supabase/config.toml) when .env.local doesn't give one.
const LOCAL_API = 'http://127.0.0.1:54321';

/**
 * Null when the database has every migration; otherwise what's wrong: `missing` migrations,
 * `unreachable` (no answer at all), or `unchecked` (it answered, but not with the versions).
 */
async function problem() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || LOCAL_API;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const files = readdirSync(MIGRATIONS).filter((name) => /^\d+_.*\.sql$/.test(name));
  let response;
  try {
    response = await fetch(`${url}/pg/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(key && { apikey: key, authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify({ query: 'select version from supabase_migrations.schema_migrations' }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    return {
      kind: 'unreachable',
      message:
        `Can't reach the local Supabase at ${url} (${error.cause?.code ?? error.message}).\n` +
        'Start it with `supabase start`, or set everything up with `pnpm bootstrap`.',
    };
  }
  if (!response.ok) {
    return {
      kind: 'unchecked',
      message:
        `Couldn't check which migrations ${url} has applied (${url}/pg/query answered ` +
        `${response.status}); carrying on without.`,
    };
  }

  const applied = new Set((await response.json()).map((row) => row.version));
  const missing = files.filter((name) => !applied.has(name.split('_')[0]));
  if (missing.length === 0) return null;
  const newest = [...applied].sort().at(-1) ?? '';
  const fix = missing.some((name) => name.split('_')[0] < newest)
    ? '`supabase migration up --include-all` (`pnpm bootstrap` refuses migrations older than ' +
      'the newest one applied)'
    : '`pnpm bootstrap` (or `supabase migration up`)';
  const count = `${missing.length} migration${missing.length === 1 ? '' : 's'}`;
  return {
    kind: 'missing',
    message:
      `The local database at ${url} is missing ${count} from supabase/migrations:\n` +
      missing.map((name) => `  ${name}\n`).join('') +
      `Apply with ${fix}, then run again.`,
  };
}

/**
 * The tests' global setup: throws when a migration is missing or the database can't be reached
 * (every test would fail anyway, less clearly); only warns when it couldn't check.
 */
export default async function checkMigrations() {
  const found = await problem();
  if (found?.kind === 'unchecked') console.warn(`⚠ ${found.message}`);
  else if (found) {
    // No stack: the message is the whole story, and a trace would bury it.
    throw Object.assign(new Error(found.message), { stack: found.message });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--warn')) {
    const found = await problem();
    if (found?.kind === 'missing') console.warn(`\n⚠ ${found.message}\n`);
  } else {
    await checkMigrations().catch((error) => {
      console.error(`\n✗ ${error.message}\n`);
      process.exit(1);
    });
  }
}

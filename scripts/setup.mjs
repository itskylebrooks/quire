#!/usr/bin/env node
/**
 * One command from a fresh clone to a running local Quire: `pnpm bootstrap`.
 *
 * Checks the tools, installs dependencies, starts the local Supabase (in Docker), writes
 * .env.local, applies any new migrations and loads the sample blogs. Safe to run again: it never
 * wipes the database or overwrites a value already in .env.local, it only fills in what's missing
 * (the local Supabase address and keys are kept in step with `supabase status`).
 *
 * Node built-ins only, so it runs before `pnpm install`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const ENV_FILE = '.env.local';

const step = (text) => console.log(`\n▸ ${text}`);
const fail = (text) => {
  console.error(`\n✗ ${text}`);
  process.exit(1);
};
const works = (command, args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) fail(`\`${command} ${args.join(' ')}\` didn't finish.`);
};
const read = (command, args) => execFileSync(command, args, { encoding: 'utf8' });
const secret = () => randomBytes(32).toString('base64url');

step('Checking the tools');
const node = Number(process.versions.node.split('.')[0]);
if (node < 24) fail(`Quire needs Node 24 or newer; this is Node ${process.versions.node}.`);
if (!works('supabase', ['--version'])) {
  fail('The Supabase CLI is missing. Install it with: brew install supabase/tap/supabase');
}
if (!works('docker', ['info'])) {
  fail(
    "Docker isn't running (the local Supabase runs in it). Start Docker Desktop, or:\n" +
      '  brew install colima docker && colima start --cpu 2 --memory 4',
  );
}

step('Installing dependencies');
run('pnpm', ['install']);

step('Starting the local Supabase (the first time downloads its images: a few minutes)');
run('supabase', ['start']);
const supabase = Object.fromEntries(
  read('supabase', ['status', '-o', 'env'])
    .split('\n')
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]),
);

step(`Writing ${ENV_FILE}`);
const existing = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
const has = (key) => new RegExp(`^${key}=.+`, 'm').test(existing);
// The local Supabase: always its current address and keys.
const synced = {
  NEXT_PUBLIC_SUPABASE_URL: supabase.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: supabase.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: supabase.SERVICE_ROLE_KEY,
};
// Everything else: filled in only when missing. Email goes to Mailpit, Supabase's mail catcher.
const defaults = {
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  VIEW_HASH_SECRET: secret(),
  CRON_SECRET: secret(),
  SMTP_URL: 'smtp://127.0.0.1:54325',
  EMAIL_FROM: 'Quire <hello@quire.test>',
  EMAIL_SECRET: secret(),
  // No daily budget against Mailpit: the tests send as much as they need.
  EMAIL_DAILY_LIMIT: '0',
  VAPID_SUBJECT: 'mailto:hello@quire.test',
  // Lets the browser tests switch hidden features on for themselves (src/shared/lib/features.ts).
  FEATURES_FROM_COOKIE: '1',
};
if (!has('NEXT_PUBLIC_VAPID_PUBLIC_KEY') || !has('VAPID_PRIVATE_KEY')) {
  const keys = JSON.parse(read('pnpm', ['exec', 'web-push', 'generate-vapid-keys', '--json']));
  defaults.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
  defaults.VAPID_PRIVATE_KEY = keys.privateKey;
}
for (const [key, value] of Object.entries(synced)) {
  if (!value) fail(`\`supabase status\` gave no ${key}; is the local Supabase running?`);
}

let env = existing;
const changed = [];
const set = (key, value) => {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  if (pattern.test(env)) env = env.replace(pattern, line);
  else env += `${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`;
  changed.push(key);
};
for (const [key, value] of Object.entries(synced)) {
  if (!new RegExp(`^${key}=${value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`, 'm').test(env)) {
    set(key, value);
  }
}
for (const [key, value] of Object.entries(defaults)) if (!has(key)) set(key, value);
if (changed.length > 0) {
  writeFileSync(ENV_FILE, env);
  console.log(`  ${existing ? 'Updated' : 'Created'}: ${changed.join(', ')}`);
} else {
  console.log('  Already complete.');
}

step('Applying new migrations (a fresh database already has them all)');
run('supabase', ['migration', 'up']);

step('Loading the sample blogs (adds what is missing, keeps the rest)');
run('pnpm', ['seed']);

console.log(`
✓ Ready. Start it with:  pnpm dev   →  http://localhost:3000

  Sign in as mira@quire.test (or tomas, lena-reads, anya, sam-k, noor @quire.test);
  sign-in codes and every other email arrive in Mailpit: ${supabase.INBUCKET_URL ?? supabase.MAILPIT_URL ?? 'http://127.0.0.1:54324'}
  Supabase Studio (the database): ${supabase.STUDIO_URL ?? 'http://127.0.0.1:54323'}
`);

import { existsSync } from 'node:fs';

// The local stack's URL and keys (see .env.example). CI provides them as environment variables.
if (existsSync('.env.local')) process.loadEnvFile('.env.local');

for (const name of [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
]) {
  if (!process.env[name]) throw new Error(`${name} is not set: start Supabase and fill .env.local`);
}

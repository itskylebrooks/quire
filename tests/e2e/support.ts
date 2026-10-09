import { existsSync } from 'node:fs';

import { type BrowserContext, test as base, expect } from '@playwright/test';
import { createServerClient } from '@supabase/ssr';
import { type SupabaseClient, createClient } from '@supabase/supabase-js';

import type { Database } from '../../src/shared/lib/supabase/database.types';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** The service role, for setting up and inspecting test data only. */
export const admin = (): SupabaseClient<Database> =>
  createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, NO_SESSION);

export type Person = { id: string; handle: string; email: string; password: string };

let counter = 0;
const unique = (name: string) =>
  `${name}-${Date.now().toString(36)}${(counter++).toString(36)}`.toLowerCase().slice(0, 32);

/** A real, established account with a chosen-looking handle. */
export async function createPerson(name: string, { ageDays = 30 } = {}): Promise<Person> {
  const handle = unique(name);
  const email = `${handle}@e2e.quire.test`;
  const password = `pw-${crypto.randomUUID()}`;
  const db = admin();
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error('createUser failed');
  const { error: profileError } = await db
    .from('profiles')
    .update({ handle, created_at: new Date(Date.now() - ageDays * 86_400_000).toISOString() })
    .eq('id', data.user.id);
  if (profileError) throw profileError;
  return { id: data.user.id, handle, email, password };
}

/** Sign a person in for this browser context: the same cookies the app sets after sign-in. */
export async function signIn(context: BrowserContext, person: Person, baseURL: string) {
  const jar = new Map<string, string>();
  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({
    email: person.email,
    password: person.password,
  });
  if (error) throw error;
  const { hostname } = new URL(baseURL);
  await context.addCookies(
    [...jar].map(([name, value]) => ({
      name,
      value,
      domain: hostname,
      path: '/',
      sameSite: 'Lax' as const,
    })),
  );
}

/** A post in a given state, created directly ('friends': published, for the friends list). */
export async function createPost(
  author: Person,
  {
    slug = unique('post'),
    title = 'A test post',
    status = 'published' as 'draft' | 'published' | 'friends',
    text = 'Hello there, reader. This is a test.',
  } = {},
) {
  const db = admin();
  const { data, error } = await db
    .from('posts')
    .insert({
      author_id: author.id,
      slug,
      title,
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
    })
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('createPost failed');
  if (status !== 'draft') {
    await db
      .from('posts')
      .update(status === 'friends' ? { status: 'published', audience: 'friends' } : { status })
      .eq('id', data.id);
  }
  return { id: data.id, slug, title };
}

/** The six-digit code from the newest sign-in email to this address (local Mailpit). */
export async function latestCode(email: string): Promise<string> {
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(
      `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages } = (await search.json()) as { messages: Array<{ ID: string }> };
    if (messages?.[0]) {
      const message = await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`);
      const { Text, HTML } = (await message.json()) as { Text: string; HTML: string };
      const code = /\b(\d{6})\b/.exec(Text || HTML)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${email}`);
}

/**
 * Test fixture: `people.create(name)` makes accounts that are deleted after the test, and
 * `people.signIn(context, person)` signs one in.
 */
export const test = base.extend<{
  people: {
    create: (name: string, options?: { ageDays?: number }) => Promise<Person>;
    signIn: (context: BrowserContext, person: Person) => Promise<void>;
    track: (email: string) => void;
  };
}>({
  // (Playwright's fixture callback, named so React's hook lint rule doesn't mistake it for use().)
  people: async ({ baseURL }, provide) => {
    const ids: string[] = [];
    const emails: string[] = [];
    await provide({
      create: async (name, options) => {
        const person = await createPerson(name, options);
        ids.push(person.id);
        return person;
      },
      signIn: (context, person) => signIn(context, person, baseURL!),
      track: (email) => emails.push(email),
    });
    const db = admin();
    if (emails.length > 0) {
      // Accounts the test signed up through the app itself.
      const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
      for (const email of emails) {
        const match = data.users.find((user) => user.email === email);
        if (match) ids.push(match.id);
      }
    }
    for (const id of ids) await db.auth.admin.deleteUser(id);
  },
});

export { expect };

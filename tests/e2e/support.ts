import crypto from 'node:crypto';
import { existsSync } from 'node:fs';

import { type BrowserContext, test as base, expect } from '@playwright/test';
import { createServerClient } from '@supabase/ssr';
import { type SupabaseClient, createClient } from '@supabase/supabase-js';

import { TERMS_VERSION } from '../../src/features/legal/operator';
import { FEATURE_COOKIE, type Feature } from '../../src/shared/lib/features';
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
    .update({
      handle,
      created_at: new Date(Date.now() - ageDays * 86_400_000).toISOString(),
      terms_version: TERMS_VERSION,
    })
    .eq('id', data.user.id);
  if (profileError) throw profileError;
  return { id: data.user.id, handle, email, password };
}

/** A working invite link of this person, made directly: the path to open. */
export async function createInvite(person: Person): Promise<string> {
  const token = crypto.randomBytes(16).toString('base64url');
  const { error } = await admin()
    .from('invite_links')
    .upsert({
      profile_id: person.id,
      token_hash: crypto.createHash('sha256').update(`quire-invite:${token}`).digest('hex'),
      token_enc: 'made-by-a-test',
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      uses: 0,
    });
  if (error) throw error;
  return `/invite/${token}`;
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

/** Every feature that can be hidden, for tests of all of Quire at once. */
export const ALL_FEATURES: Feature[] = ['topics', 'trending', 'explore', 'stats'];

type FeatureSwitch = Feature | `!${Feature}`;

/**
 * Test fixture: `people.create(name)` makes accounts that are deleted after the test, and
 * `people.signIn(context, person)` signs one in.
 *
 * Tests see Quire as the server is configured (at launch, with Topics, Trending, Explore and Stats
 * hidden). A test of a hidden feature switches it on for its browsers with
 * `test.use({ features: ['topics'] })`: every context it opens carries the cookie the server
 * honors in development and test runs (FEATURES_FROM_COOKIE=1, never production).
 */
export const test = base.extend<{
  people: {
    create: (name: string, options?: { ageDays?: number }) => Promise<Person>;
    signIn: (context: BrowserContext, person: Person) => Promise<void>;
    track: (email: string) => void;
    /** A working invite link of this person, as a path to open. */
    invite: (person: Person) => Promise<string>;
  };
  /** Features to switch on (`topics`) or off (`!topics`) for this test's browsers. */
  features: FeatureSwitch[];
  switchFeatures: void;
}>({
  features: [[], { option: true }],
  context: async ({ context, features, baseURL }, provide) => {
    if (features.length > 0) {
      await context.addCookies([
        { name: FEATURE_COOKIE, value: features.join(','), url: baseURL! },
      ]);
    }
    await provide(context);
  },
  // Contexts a test opens itself (browser.newContext, browser.newPage) get the cookie too.
  switchFeatures: [
    async ({ browser, features, baseURL }, provide) => {
      if (features.length === 0) return provide();
      const cookie = { name: FEATURE_COOKIE, value: features.join(','), url: baseURL! };
      const original = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const created = await original(options);
        await created.addCookies([cookie]);
        return created;
      };
      await provide();
      browser.newContext = original;
    },
    { auto: true },
  ],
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
      invite: createInvite,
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

/** `test`, with these features switched on for its browsers (as if FEATURE_<NAME>=on). */
export const testWith = (...features: FeatureSwitch[]) => test.extend({ features });

export { expect };

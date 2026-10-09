import { type SupabaseClient, createClient } from '@supabase/supabase-js';

import type { Database } from '@shared/lib/supabase/database.types';

export type Client = SupabaseClient<Database>;

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const NO_SESSION = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** The service role: sets up and tears down test data (never used for the checks themselves). */
export const admin = (): Client =>
  createClient<Database>(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, NO_SESSION);

/** A signed-out visitor. */
export const anon = (): Client => createClient<Database>(url(), anonKey(), NO_SESSION);

export type TestUser = {
  id: string;
  handle: string;
  email: string;
  password: string;
  client: Client;
};

const RUN = Date.now().toString(36);
const created: string[] = [];

/** A real account, signed in through the auth API. Established (30 days old) unless told otherwise. */
export async function createUser(name: string, { ageDays = 30 } = {}): Promise<TestUser> {
  const handle = `${name}-${RUN}`.toLowerCase().slice(0, 32);
  const email = `${handle}@api.quire.test`;
  const password = `pw-${crypto.randomUUID()}`;
  const db = admin();
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error('createUser failed');
  created.push(data.user.id);
  const { error: profileError } = await db
    .from('profiles')
    .update({ handle, created_at: new Date(Date.now() - ageDays * 86_400_000).toISOString() })
    .eq('id', data.user.id);
  if (profileError) throw profileError;
  const client = createClient<Database>(url(), anonKey(), NO_SESSION);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, handle, email, password, client };
}

/** A post in a given state, created directly (the service role skips publishing limits). */
export async function createPost(
  author: TestUser,
  slug: string,
  /** 'friends': published, for the writer's friends list only. */
  status: 'draft' | 'published' | 'friends' = 'published',
): Promise<string> {
  const db = admin();
  const { data, error } = await db
    .from('posts')
    .insert({
      author_id: author.id,
      slug,
      title: `Post ${slug}`,
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello there, reader.' }] }],
      },
    })
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('createPost failed');
  if (status !== 'draft') {
    const { error: statusError } = await db
      .from('posts')
      .update(status === 'friends' ? { status: 'published', audience: 'friends' } : { status })
      .eq('id', data.id);
    if (statusError) throw statusError;
  }
  return data.id;
}

/** Delete every account this file created (their posts, comments and so on go with them). */
export async function deleteUsers(): Promise<void> {
  const db = admin();
  for (const id of created.splice(0)) await db.auth.admin.deleteUser(id);
}

/** True when PostgREST refused for lack of privilege (or row-level security on a write). */
export const denied = (error: { code?: string } | null) => error?.code === '42501';

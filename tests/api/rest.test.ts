import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type TestUser, admin, anon, createPost, createUser, deleteUsers, denied } from './support';

// What the public REST API allows, checked the way a browser (or an attacker) would call it.

let writer: TestUser;
let reader: TestUser;
let posts: { published: string; draft: string; friends: string };
const slug = (name: string) => `${name}-${Date.now().toString(36)}`;
const friendsSlug = slug('friends-only');

beforeAll(async () => {
  writer = await createUser('api-writer');
  reader = await createUser('api-reader');
  posts = {
    published: await createPost(writer, slug('public')),
    draft: await createPost(writer, slug('draft'), 'draft'),
    friends: await createPost(writer, friendsSlug, 'friends'),
  };
  await admin()
    .from('post_drafts')
    .insert({
      post_id: posts.published,
      author_id: writer.id,
      title: 'Unpublished edits',
      content: { type: 'doc', content: [] },
    });
  await admin()
    .from('comments')
    .insert({ post_id: posts.friends, author_id: writer.id, body: 'On the Friends post' });
});

afterAll(deleteUsers);

describe('signed out', () => {
  it('reads public posts, never drafts or Friends posts', async () => {
    const { data } = await anon().from('posts').select('id').eq('author_id', writer.id);
    expect(data?.map((row) => row.id)).toEqual([posts.published]);
  });

  it('cannot read private tables at all', async () => {
    for (const table of [
      'post_drafts',
      'notifications',
      'moderators',
      'moderation_actions',
      'suspensions',
      'suspended_signups',
      'retired_handles',
      'reports',
      'post_view_events',
    ] as const) {
      const { error } = await anon().from(table).select('*').limit(1);
      expect(denied(error), table).toBe(true);
    }
  });

  it('sees nothing private in tables it may query', async () => {
    const { data: blocks } = await anon().from('blocks').select('*');
    const { data: follows } = await anon().from('topic_follows').select('*');
    expect(blocks).toEqual([]);
    expect(follows).toEqual([]);
  });

  it('cannot write anything', async () => {
    const attempts = [
      anon().from('posts').insert({ author_id: writer.id, slug: 'x', title: 'x' }),
      anon().from('comments').insert({ post_id: posts.published, author_id: writer.id, body: 'x' }),
      anon().from('follows').insert({ follower_id: reader.id, followee_id: writer.id }),
      anon()
        .from('reactions')
        .insert({ post_id: posts.published, user_id: reader.id, emoji: '👍' }),
      anon().from('reports').insert({
        reporter_id: reader.id,
        target_type: 'post',
        target_id: posts.published,
        reason: 'spam',
      }),
      anon().from('profiles').update({ bio: 'x' }).eq('id', writer.id),
      anon().from('posts').delete().eq('id', posts.published),
    ];
    for (const attempt of attempts) expect(denied((await attempt).error)).toBe(true);
  });

  it('cannot write through views', async () => {
    // topic_stats joins its counts, so Postgres refuses any write before it checks rights.
    const { error } = await anon()
      .from('topic_stats')
      .update({ name: 'Spam' } as never)
      .eq('slug', 'books');
    expect(error?.code).toBe('55000');
  });

  it('cannot call member or moderator functions', async () => {
    const calls = [
      anon().rpc('topics_feed', {}),
      anon().rpc('following_feed', {}),
      anon().rpc('moderation_queue', {}),
      anon().rpc('moderate_post', { p_post: posts.published, p_hide: true }),
      anon().rpc('delete_comment', { p_comment_id: 1 }),
      anon().rpc('delete_account', { p_user: writer.id }),
      anon().rpc('record_view', { p_post_id: posts.published, p_viewer: 'u:x' }),
    ];
    for (const call of calls) expect((await call).error).not.toBeNull();
  });

  it('cannot ask who blocked whom', async () => {
    const { error } = await anon().rpc(
      'is_blocked' as never,
      { p_blocker: writer.id, p_blocked: reader.id } as never,
    );
    expect(error).not.toBeNull();
  });

  it('never opens a Friends post or its comments, by address or by listing', async () => {
    const { data: post } = await anon().rpc('get_post_by_slug', {
      p_author_id: writer.id,
      p_slug: friendsSlug,
    });
    expect(post).toEqual([]);
    const { data: comments } = await anon()
      .from('comments')
      .select('body')
      .eq('post_id', posts.friends);
    expect(comments).toEqual([]);
    const { data: listed } = await anon().from('comments').select('post_id').limit(1000);
    expect(listed?.some((row) => row.post_id === posts.friends)).toBe(false);
  });

  it('cannot reach hidden comments through an embedded select', async () => {
    const { data } = await anon()
      .from('profiles')
      .select('id, comments:comments!comments_author_id_fkey(body)')
      .eq('id', reader.id)
      .single();
    expect(data?.comments ?? []).toEqual([]);
  });
});

describe('signed in', () => {
  it("cannot read someone else's drafts or pending edits", async () => {
    const { data: draft } = await reader.client.from('posts').select('id').eq('id', posts.draft);
    const { data: edits } = await reader.client
      .from('post_drafts')
      .select('*')
      .eq('post_id', posts.published);
    expect(draft).toEqual([]);
    expect(edits).toEqual([]);
  });

  it("cannot change or delete someone else's post", async () => {
    const { data: updated } = await reader.client
      .from('posts')
      .update({ title: 'Hacked' })
      .eq('id', posts.published)
      .select('id');
    const { data: deleted } = await reader.client
      .from('posts')
      .delete()
      .eq('id', posts.published)
      .select('id');
    expect(updated).toEqual([]);
    expect(deleted).toEqual([]);
    const { data } = await admin().from('posts').select('title').eq('id', posts.published).single();
    expect(data?.title).not.toBe('Hacked');
  });

  it('cannot set what only the database decides', async () => {
    const attempts = [
      writer.client
        .from('posts')
        .update({ view_count: 1_000_000 } as never)
        .eq('id', posts.published),
      writer.client
        .from('posts')
        .update({ moderation: 'visible' } as never)
        .eq('id', posts.published),
      writer.client
        .from('posts')
        .update({ published_at: '2000-01-01T00:00:00Z' } as never)
        .eq('id', posts.published),
      writer.client
        .from('profiles')
        .update({ created_at: '2000-01-01T00:00:00Z' } as never)
        .eq('id', writer.id),
      writer.client.from('comments').insert({
        post_id: posts.published,
        author_id: writer.id,
        body: 'x',
        created_at: '2000-01-01T00:00:00Z',
      } as never),
    ];
    for (const attempt of attempts) expect(denied((await attempt).error)).toBe(true);
  });

  it('cannot act as someone else', async () => {
    const attempts = [
      reader.client
        .from('comments')
        .insert({ post_id: posts.published, author_id: writer.id, body: 'x' }),
      reader.client.from('follows').insert({ follower_id: writer.id, followee_id: reader.id }),
      reader.client
        .from('reactions')
        .insert({ post_id: posts.published, user_id: writer.id, emoji: '👍' }),
      reader.client.from('blocks').insert({ blocker_id: writer.id, blocked_id: reader.id }),
    ];
    for (const attempt of attempts) expect(denied((await attempt).error)).toBe(true);
  });

  it("cannot read someone else's notifications or blocks", async () => {
    await admin().from('follows').insert({ follower_id: reader.id, followee_id: writer.id });
    const { data: theirs } = await reader.client
      .from('notifications')
      .select('id')
      .eq('recipient_id', writer.id);
    const { data: mine } = await writer.client
      .from('notifications')
      .select('id')
      .eq('recipient_id', writer.id);
    expect(theirs).toEqual([]);
    expect(mine?.length).toBeGreaterThan(0);
  });

  it('cannot use moderator tools', async () => {
    const { error } = await reader.client.rpc('moderate_post', {
      p_post: posts.published,
      p_hide: true,
    });
    expect(error?.code).toBe('42501');
    const { data } = await admin()
      .from('posts')
      .select('moderation')
      .eq('id', posts.published)
      .single();
    expect(data?.moderation).toBe('visible');
  });
});

describe('storage', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('uploads only into your own folder', async () => {
    const own = await writer.client.storage
      .from('images')
      .upload(`${writer.id}/own.png`, png, { contentType: 'image/png' });
    expect(own.error).toBeNull();
    const other = await reader.client.storage
      .from('images')
      .upload(`${writer.id}/planted.png`, png, { contentType: 'image/png' });
    expect(other.error).not.toBeNull();
  });

  it("never deletes someone else's images", async () => {
    await reader.client.storage.from('images').remove([`${writer.id}/own.png`]);
    const { data } = await admin().storage.from('images').list(writer.id);
    expect(data?.some((file) => file.name === 'own.png')).toBe(true);
    await admin()
      .storage.from('images')
      .remove([`${writer.id}/own.png`]);
  });

  it("refuses files that aren't images", async () => {
    const { error } = await writer.client.storage
      .from('images')
      .upload(`${writer.id}/page.html`, new TextEncoder().encode('<script>alert(1)</script>'), {
        contentType: 'text/html',
      });
    expect(error).not.toBeNull();
  });
});

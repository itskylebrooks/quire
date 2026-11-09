// Loads the sample blogs (seed-content.ts and seed-everyday.ts) into a local Supabase. Safe to run
// again: accounts and posts that already exist are left as they are, and only what's missing is
// added. `pnpm db:reset` starts over from an empty database.

import { existsSync } from 'node:fs';
import path from 'node:path';

import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

import { docFromPhotoPost } from '../src/features/editor/photo-doc';
import { ensureAnchors } from '../src/features/posts/anchors';
import { buildExcerpt } from '../src/features/posts/excerpt';
import { variantUrl, variantWidthsFor } from '../src/shared/lib/image-variants';
import { mediaUrl } from '../src/shared/lib/media-path';
import type { Database } from '../src/shared/lib/supabase/database.types';
import { docToJson } from '../src/shared/lib/supabase/json';

import { type SeedPost, seedFollows, seedPosts, seedProfiles, seedSections } from './seed-content';
import { everydayFollows, everydayPosts, everydayProfiles } from './seed-everyday';
import { friendsPosts, seedConversations, seedFriendships } from './seed-friends';
import { seedPhotoSvg } from './seed-photos';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local');
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error(`Refusing to seed a non-local Supabase (${url}).`);
}

// The service role bypasses row-level security, so it can write as every sample user.
const db = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });

const must = <R extends { data: unknown; error: { message: string } | null }>(
  result: R,
  what: string,
): NonNullable<R['data']> => {
  if (result.error || result.data === null) {
    throw new Error(`${what}: ${result.error?.message ?? 'no data'}`);
  }
  return result.data as NonNullable<R['data']>;
};

const profiles = [...seedProfiles, ...everydayProfiles];
const posts: SeedPost[] = [...seedPosts, ...everydayPosts, ...friendsPosts];
// Friends follow each other, as accepting a request makes them.
const follows: Array<[string, string]> = [
  ...seedFollows,
  ...everydayFollows,
  ...seedFriendships.flatMap(([a, b]): Array<[string, string]> => [
    [a, b],
    [b, a],
  ]),
];

const ids = new Map<string, string>();
const created = new Set<string>();

for (const profile of profiles) {
  const { data: existing } = await db
    .from('profiles')
    .select('id')
    .eq('handle', profile.handle)
    .maybeSingle();
  if (existing) {
    ids.set(profile.handle, existing.id);
    continue;
  }
  const email = `${profile.handle}@quire.test`;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(`Creating ${email}: ${error.message}`);
  ids.set(profile.handle, data.user.id);
  created.add(profile.handle);
  // The sign-up trigger created a placeholder profile; give it the sample identity.
  must(
    await db
      .from('profiles')
      .update({
        handle: profile.handle,
        display_name: profile.displayName,
        bio: profile.bio,
        links: profile.links ?? [],
      })
      .eq('id', data.user.id)
      .select('id'),
    `profile ${profile.handle}`,
  );
}

const id = (handle: string) => {
  const value = ids.get(handle);
  if (!value) throw new Error(`Unknown seed handle ${handle}`);
  return value;
};

// Sections and menu links only for blogs made just now; existing ones keep theirs.
const sectionIds = new Map<string, string>();
for (const [handle, sections] of Object.entries(seedSections)) {
  if (created.has(handle)) {
    must(
      await db
        .from('sections')
        .insert(sections.map((s, position) => ({ owner_id: id(handle), position, ...s })))
        .select('id'),
      `sections for ${handle}`,
    );
  }
  const rows = must(
    await db.from('sections').select('id, slug').eq('owner_id', id(handle)),
    `sections of ${handle}`,
  );
  for (const row of rows) sectionIds.set(`${handle}/${row.slug}`, row.id);
}

must(
  await db
    .from('follows')
    .upsert(
      follows.map(([a, b]) => ({ follower_id: id(a), followee_id: id(b) })),
      { onConflict: 'follower_id,followee_id', ignoreDuplicates: true },
    )
    .select('follower_id'),
  'follows',
);

// One row per pair is enough: the database mirrors it (friends_mirror), as accepting does.
must(
  await db
    .from('friends')
    .upsert(
      seedFriendships.map(([a, b]) => ({ owner_id: id(a), friend_id: id(b) })),
      { onConflict: 'owner_id,friend_id', ignoreDuplicates: true },
    )
    .select('owner_id'),
  'friendships',
);

/**
 * A sample photo, uploaded the way the app uploads one: the full image plus 640px and 1280px
 * copies, JPEG, no metadata. A real photo in scripts/seed-photos/<name>.jpg is used when there.
 * Into the public bucket, or the private one for a Friends post (features/media/settle.ts).
 */
const PHOTO_DIR = path.join(import.meta.dirname, 'seed-photos');
async function uploadPhoto(handle: string, name: string, alt: string, bucket: string) {
  const own = ['jpg', 'jpeg', 'png', 'webp']
    .map((ext) => path.join(PHOTO_DIR, `${name}.${ext}`))
    .find((file) => existsSync(file));
  const source = own
    ? sharp(own)
        .rotate()
        .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
    : sharp(Buffer.from(seedPhotoSvg(name).svg));
  const full = await source.jpeg({ quality: 84 }).toBuffer({ resolveWithObject: true });
  const { width, height } = full.info;
  const at = `${id(handle)}/seed-${name}.jpg`;
  const put = async (where: string, body: Buffer) => {
    const { error } = await db.storage
      .from(bucket)
      .upload(where, body, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
    if (error) throw new Error(`Uploading ${where}: ${error.message}`);
  };
  await put(at, full.data);
  const variants = variantWidthsFor(width);
  for (const w of variants) {
    await put(
      variantUrl(at, w),
      await sharp(full.data).resize({ width: w }).jpeg({ quality: 82 }).toBuffer(),
    );
  }
  return {
    key: name,
    src: mediaUrl(at),
    alt,
    width,
    height,
    variants,
  };
}

let added = 0;
for (const post of posts) {
  const { data: existing } = await db
    .from('posts')
    .select('id')
    .eq('author_id', id(post.author))
    .eq('slug', post.slug)
    .maybeSingle();
  if (existing) {
    // Posts from an earlier seed pick up topics added since.
    if (post.topics?.length) {
      must(
        await db
          .from('post_topics')
          .upsert(
            post.topics.map((topic) => ({ post_id: existing.id, topic })),
            { onConflict: 'post_id,topic', ignoreDuplicates: true },
          )
          .select('post_id'),
        `topics of ${post.slug}`,
      );
    }
    continue;
  }

  const photos = post.photos
    ? await Promise.all(
        post.photos.map((photo) =>
          uploadPhoto(
            post.author,
            photo.name,
            photo.alt,
            post.audience === 'friends' ? 'post-images' : 'images',
          ),
        ),
      )
    : null;
  const content = photos
    ? docFromPhotoPost({ description: post.description ?? '', photos })
    : ensureAnchors(post.content ?? { type: 'doc', content: [{ type: 'paragraph' }] });
  const publishedAt = new Date(Date.now() - post.daysAgo * 86_400_000).toISOString();
  const row = must(
    await db
      .from('posts')
      .insert({
        author_id: id(post.author),
        slug: post.slug,
        title: post.title,
        format: photos ? 'photo' : 'text',
        content: docToJson(content),
        excerpt: buildExcerpt(content),
        status: 'published',
        audience: post.audience ?? 'public',
        published_at: publishedAt,
        view_count: post.views,
        pinned: post.pinned ?? false,
        pin_color: post.pinColor ?? null,
      })
      .select('id')
      .single(),
    `post ${post.slug}`,
  );
  added++;

  if (post.sections?.length) {
    must(
      await db
        .from('post_sections')
        .insert(
          post.sections.map((slug) => ({
            post_id: row.id,
            section_id: sectionIds.get(`${post.author}/${slug}`)!,
          })),
        )
        .select('post_id'),
      `sections of ${post.slug}`,
    );
  }

  if (post.topics?.length) {
    must(
      await db
        .from('post_topics')
        .insert(post.topics.map((topic) => ({ post_id: row.id, topic })))
        .select('post_id'),
      `topics of ${post.slug}`,
    );
  }

  for (const comment of post.comments ?? []) {
    const top = must(
      await db
        .from('comments')
        .insert({ post_id: row.id, author_id: id(comment.author), body: comment.body })
        .select('id')
        .single(),
      'comment',
    );
    for (const reply of comment.replies ?? []) {
      must(
        await db
          .from('comments')
          .insert({
            post_id: row.id,
            author_id: id(reply.author),
            body: reply.body,
            parent_id: top.id,
          })
          .select('id'),
        'reply',
      );
    }
  }

  if (post.reactions?.length) {
    must(
      await db
        .from('reactions')
        .insert(
          post.reactions.map((r) => ({ post_id: row.id, user_id: id(r.author), emoji: r.emoji })),
        )
        .select('post_id'),
      `reactions on ${post.slug}`,
    );
  }
}

// Conversations between friends, with their messages dated as if they happened. One that exists
// is left alone, so running the seed again adds nothing to it.
let talks = 0;
for (const talk of seedConversations) {
  const [a, b] = talk.between.map(id).sort() as [string, string];
  const { data: existing } = await db
    .from('conversations')
    .select('id')
    .eq('user_a', a)
    .eq('user_b', b)
    .maybeSingle();
  if (existing) continue;
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const oldest = Math.max(...talk.messages.map((m) => m.minutesAgo));
  const newest = Math.min(...talk.messages.map((m) => m.minutesAgo));
  const conversation = must(
    await db
      .from('conversations')
      .insert({ user_a: a, user_b: b, created_at: at(oldest), last_message_at: at(newest) })
      .select('id')
      .single(),
    `conversation ${talk.between.join('/')}`,
  );
  for (const message of talk.messages) {
    must(
      await db
        .from('messages')
        .insert({
          conversation_id: conversation.id,
          sender_id: id(message.from),
          body: message.body,
          created_at: at(message.minutesAgo),
        })
        .select('id'),
      'message',
    );
  }
  // Each has read it up to now, except the one who hasn't opened it since the last message:
  // they read up to their own last word.
  must(
    await db
      .from('conversation_reads')
      .insert(
        talk.between.map((handle) => {
          const own = talk.messages.filter((m) => m.from === handle);
          const readAt =
            handle === talk.unreadFor
              ? at(own.length ? Math.min(...own.map((m) => m.minutesAgo)) : oldest)
              : new Date().toISOString();
          return { conversation_id: conversation.id, user_id: id(handle), read_at: readAt };
        }),
      )
      .select('conversation_id'),
    'reads',
  );
  talks++;
}

console.log(
  `Seed: ${created.size} new blogs (${profiles.length} in all), ${added} new posts (${posts.length} in all, ${friendsPosts.length} for friends), ${seedFriendships.length} friendships, ${talks} new conversations. Sample accounts sign in as <handle>@quire.test (codes arrive in Mailpit).`,
);

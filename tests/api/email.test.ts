import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dispatchEmail } from '@features/email/dispatch';

import { POST as oneClick } from '../../src/app/api/email/unsubscribe/route';
import { type TestUser, admin, createPost, createUser, deleteUsers } from './support';

// New-post emails and weekly digests, end to end: the real queue, the real sender and real
// SMTP, delivered to the local mail catcher (Mailpit), then read back from its API.

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

type Summary = { ID: string; Subject: string };

async function inbox(email: string): Promise<Summary[]> {
  const response = await fetch(
    `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
  );
  return ((await response.json()) as { messages: Summary[] | null }).messages ?? [];
}

/** Wait for a message to `email` whose subject matches, and return it in full. */
async function arrival(email: string, subject: RegExp) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const match = (await inbox(email)).find((message) => subject.test(message.Subject));
    if (match) {
      const [full, headers] = await Promise.all([
        fetch(`${MAILPIT}/api/v1/message/${match.ID}`).then((r) => r.json()),
        fetch(`${MAILPIT}/api/v1/message/${match.ID}/headers`).then((r) => r.json()),
      ]);
      return {
        ...(full as { Subject: string; Text: string; HTML: string }),
        headers: headers as Record<string, string[]>,
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email matching ${subject} reached ${email}`);
}

let writer: TestUser;
let reader: TestUser;

beforeAll(async () => {
  if (!process.env.SMTP_URL)
    throw new Error('SMTP_URL is not set (Mailpit: smtp://127.0.0.1:54325)');
  writer = await createUser('mail-writer');
  reader = await createUser('mail-reader');
  await reader.client.from('follows').insert({ follower_id: reader.id, followee_id: writer.id });
  await reader.client.from('account_settings').update({ locale: 'ru' }).eq('user_id', reader.id);
  // Anything already waiting in this database isn't part of these tests.
  await dispatchEmail({ limit: 500 });
});

afterAll(deleteUsers);

describe('new posts', () => {
  let unsubscribeUrl = '';

  it('reach followers by email, in their language, with a way out', async () => {
    const slug = `mail-news-${Date.now().toString(36)}`;
    await createPost(writer, slug);
    const result = await dispatchEmail();
    expect(result.sent).toBeGreaterThanOrEqual(1);

    const mail = await arrival(reader.email, new RegExp(`Post ${slug}`));
    expect(mail.Subject).toBe(`@${writer.handle}: «Post ${slug}»`);
    expect(mail.Text).toContain('опубликовал(а) новый пост');
    expect(mail.HTML).toContain(`/@${writer.handle}/${slug}`);
    // A whole document in the reader's language, which mail filters expect.
    expect(mail.HTML).toContain('<html lang="ru">');
    // Mail apps get a one-click unsubscribe (RFC 8058); the footer links to a confirm page.
    expect(mail.headers['List-Unsubscribe-Post']).toEqual(['List-Unsubscribe=One-Click']);
    unsubscribeUrl = /<([^>]+)>/.exec(mail.headers['List-Unsubscribe']![0]!)![1]!;
    expect(unsubscribeUrl).toMatch(/\/api\/email\/unsubscribe\?u=.+&s=posts&t=.+/);
    expect(mail.Text).toMatch(/\/email\/unsubscribe\?u=/);
  });

  it('go out once, however often the sender runs', async () => {
    const before = (await inbox(reader.email)).length;
    await dispatchEmail();
    await dispatchEmail();
    expect((await inbox(reader.email)).length).toBe(before);
  });

  it('stop after one-click unsubscribe, and forged links do nothing', async () => {
    const forged = new URL(unsubscribeUrl);
    forged.searchParams.set('s', 'digest');
    expect((await oneClick(new Request(forged, { method: 'POST' }))).status).toBe(400);

    expect((await oneClick(new Request(unsubscribeUrl, { method: 'POST' }))).status).toBe(200);
    const { data } = await reader.client
      .from('account_settings')
      .select('email_new_posts')
      .eq('user_id', reader.id)
      .single();
    expect(data).toEqual({ email_new_posts: false });

    const slug = `mail-quiet-${Date.now().toString(36)}`;
    await createPost(writer, slug);
    await dispatchEmail();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await inbox(reader.email)).some((m) => m.Subject.includes(slug))).toBe(false);
    await reader.client
      .from('account_settings')
      .update({ email_new_posts: true })
      .eq('user_id', reader.id);
  });

  it('are never sent for Friends posts to followers who aren’t friends', async () => {
    const id = await createPost(writer, `mail-friends-${Date.now().toString(36)}`, 'friends');
    const { count } = await admin()
      .from('post_email_queue')
      .select('id', { count: 'exact', head: true })
      .eq('post_id', id);
    expect(count).toBe(0);
  });
});

describe('the weekly digest', () => {
  it('arrives when due, with the week’s posts, once', async () => {
    const slug = `mail-week-${Date.now().toString(36)}`;
    await createPost(writer, slug);
    await reader.client
      .from('account_settings')
      .update({ email_new_posts: false, digest_following: true })
      .eq('user_id', reader.id);
    // It's Monday morning (as far as the database knows).
    await admin()
      .from('account_settings')
      .update({ digest_next_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('user_id', reader.id);

    const result = await dispatchEmail();
    expect(result.digests).toBeGreaterThanOrEqual(1);
    const mail = await arrival(reader.email, /Ваша неделя в Quire/);
    expect(mail.HTML).toContain(`Post ${slug}`);
    expect(mail.Text).toContain('НОВОЕ В ВАШИХ ПОДПИСКАХ');
    expect(mail.headers['List-Unsubscribe']![0]).toMatch(/s=digest/);

    const digests = async () =>
      (await inbox(reader.email)).filter((m) => m.Subject === 'Ваша неделя в Quire').length;
    const count = await digests();
    await dispatchEmail();
    expect(await digests()).toBe(count);
  });
});

describe('the replies email', () => {
  it('sends one daily email about unread replies', async () => {
    await writer.client
      .from('account_settings')
      .update({ email_activity: true, activity_emailed_at: null })
      .eq('user_id', writer.id);
    const post = await createPost(writer, `mail-replies-${Date.now().toString(36)}`);
    await reader.client
      .from('comments')
      .insert({ post_id: post, author_id: reader.id, body: 'What a view.' });
    // Fresh replies wait a quarter of an hour (the writer may be reading along).
    await admin()
      .from('notifications')
      .update({ visible_at: new Date(Date.now() - 20 * 60_000).toISOString() })
      .eq('recipient_id', writer.id)
      .eq('kind', 'comment');
    const result = await dispatchEmail();
    expect(result.activity).toBeGreaterThanOrEqual(1);
    const mail = await arrival(writer.email, /new repl/);
    expect(mail.Text).toContain(`@${reader.handle} commented on`);
    expect(mail.Text).not.toContain('What a view.');
    expect(mail.headers['List-Unsubscribe']![0]).toContain('s=activity');
  });
});

describe('the messages email', () => {
  it('names who wrote, once per unread stretch, only for those who turned it on', async () => {
    const db = admin();
    // Friends, so the reader can write to the writer.
    await db.from('follows').insert([
      { follower_id: reader.id, followee_id: writer.id },
      { follower_id: writer.id, followee_id: reader.id },
    ]);
    await db.from('friends').insert({ owner_id: reader.id, friend_id: writer.id });
    // The switch is the writer's own; the watermark is the server's.
    await writer.client
      .from('account_settings')
      .update({ email_messages: true })
      .eq('user_id', writer.id);
    await db
      .from('account_settings')
      .update({ messages_emailed_at: null })
      .eq('user_id', writer.id);
    const { error } = await reader.client.rpc('send_message', {
      p_to: writer.id,
      p_body: 'Are the stairs still there?',
    });
    expect(error).toBeNull();
    // A fresh notice waits a quarter of an hour (the writer may be reading along).
    await db
      .from('notifications')
      .update({ visible_at: new Date(Date.now() - 20 * 60_000).toISOString() })
      .eq('recipient_id', writer.id)
      .eq('kind', 'message');
    const result = await dispatchEmail();
    expect(result.messages).toBeGreaterThanOrEqual(1);
    const mail = await arrival(writer.email, /sent you a message/);
    expect(mail.Text).toContain(`@${reader.handle} sent you a message`);
    expect(mail.Text).toContain(`/messages/${reader.handle}`);
    expect(mail.Text).not.toContain('stairs');
    expect(mail.headers['List-Unsubscribe']![0]).toContain('s=messages');
    // Not again until something new arrives after the thread was opened.
    const again = await dispatchEmail();
    expect(again.messages).toBe(0);
  });
});

describe('keeping notifications', () => {
  it('forgets them after 30 days, moderators\u2019 notices after a year', async () => {
    const reader = await createUser('mail-old-notes');
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const db = admin();
    const { data } = await db
      .from('notifications')
      .insert([
        { recipient_id: writer.id, actor_id: reader.id, kind: 'follow', created_at: ago(29) },
        { recipient_id: writer.id, actor_id: reader.id, kind: 'follow', created_at: ago(31) },
        {
          recipient_id: writer.id,
          actor_id: reader.id,
          kind: 'account_restored',
          created_at: ago(200),
        },
        {
          recipient_id: writer.id,
          actor_id: reader.id,
          kind: 'account_restored',
          created_at: ago(400),
        },
      ])
      .select('id, created_at');
    await dispatchEmail();
    const { data: kept } = await db
      .from('notifications')
      .select('id')
      .in(
        'id',
        data!.map((row) => row.id),
      );
    expect(kept!.map((row) => row.id).sort()).toEqual([data![0]!.id, data![2]!.id].sort());
  });
});

describe('the daily budget', () => {
  it('holds email back once the day’s budget is spent, and sends it when there is room', async () => {
    const db = admin();
    const today = new Date().toISOString().slice(0, 10);
    await reader.client
      .from('account_settings')
      .update({ email_new_posts: true })
      .eq('user_id', reader.id);
    const saved = process.env.EMAIL_DAILY_LIMIT;
    try {
      process.env.EMAIL_DAILY_LIMIT = '5';
      await db.from('email_budget').upsert({ day: today, sent: 5 });
      const slug = `mail-budget-${Date.now().toString(36)}`;
      const id = await createPost(writer, slug);

      const held = await dispatchEmail();
      expect(held.sent).toBe(0);
      const { data: waiting } = await db
        .from('post_email_queue')
        .select('sent_at')
        .eq('post_id', id)
        .eq('recipient_id', reader.id)
        .single();
      expect(waiting).toEqual({ sent_at: null });

      await db.from('email_budget').upsert({ day: today, sent: 0 });
      const result = await dispatchEmail();
      expect(result.sent).toBeGreaterThanOrEqual(1);
      await arrival(reader.email, new RegExp(`Post ${slug}`));
      // What it sent was taken from the budget; what it didn't need went back.
      const { data: spent } = await db
        .from('email_budget')
        .select('sent')
        .eq('day', today)
        .single();
      expect(spent?.sent).toBe(result.sent + result.activity + result.messages + result.digests);
    } finally {
      if (saved === undefined) delete process.env.EMAIL_DAILY_LIMIT;
      else process.env.EMAIL_DAILY_LIMIT = saved;
    }
  });
});

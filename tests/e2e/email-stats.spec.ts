import { admin, createPost, expect, test } from './support';

// Choosing emails, leaving them from an email, and the writer's stats page.

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

/** The text of the newest email to this address (local Mailpit), once one arrives. */
async function newestEmail(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages } = (await search.json()) as { messages: Array<{ ID: string }> | null };
    if (messages?.[0]) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      return ((await message.json()) as { Text: string }).Text;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No email reached ${email}`);
}

const settingsOf = async (userId: string) =>
  (
    await admin()
      .from('account_settings')
      .select(
        'email_new_posts, email_activity, email_mentions, digest_following, digest_trending, digest_next_at',
      )
      .eq('user_id', userId)
      .single()
  ).data;

test('choose emails in Settings: a weekly digest instead of one email per post', async ({
  browser,
  people,
}) => {
  const person = await people.create('mail-prefs');
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings/notifications');

  const perPost = page.getByRole('checkbox', { name: 'New posts from blogs you follow: email' });
  await expect(perPost).toBeChecked();
  await perPost.uncheck();
  // Mentions and comments are separate rows now.
  await page.getByRole('checkbox', { name: 'Mentions: email' }).uncheck();
  await expect(page.getByRole('checkbox', { name: 'Comments and replies: email' })).toBeChecked();
  // The digest's halves are On | Off rows.
  await page
    .getByRole('radiogroup', { name: /New posts from blogs I follow/ })
    .getByRole('radio', { name: 'On' })
    .click();
  await expect(page.getByText(/^Next digest: Monday/)).toBeVisible();
  await expect
    .poll(() => settingsOf(person.id))
    .toMatchObject({
      email_new_posts: false,
      email_mentions: false,
      email_activity: true,
      digest_following: true,
      digest_trending: false,
    });
  expect((await settingsOf(person.id))?.digest_next_at).toBeTruthy();
  await context.close();
});

test('stop one blog’s emails from its page, and start them again in Settings', async ({
  browser,
  people,
}) => {
  const writer = await people.create('mail-blog');
  const reader = await people.create('mail-fan');
  await admin().from('follows').insert({ follower_id: reader.id, followee_id: writer.id });
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto(`/@${writer.handle}`);

  const envelope = page.getByRole('button', { name: 'Email me new posts from this blog' });
  await expect(envelope).toHaveAttribute('aria-pressed', 'true');
  await envelope.click();
  await expect(envelope).toHaveAttribute('aria-pressed', 'false');
  const muted = async () =>
    (await admin().from('email_muted_blogs').select('author_id').eq('user_id', reader.id)).data;
  await expect.poll(muted).toEqual([{ author_id: writer.id }]);

  await page.goto('/settings/notifications');
  await expect(page.getByText('No emails from these blogs:')).toBeVisible();
  await page.getByRole('button', { name: 'Email me again' }).click();
  await expect.poll(muted).toEqual([]);
  await context.close();
});

test('an email’s unsubscribe link asks first, then stops those emails', async ({
  browser,
  people,
  request,
}) => {
  const writer = await people.create('mail-sender');
  const reader = await people.create('mail-leaver');
  await admin().from('follows').insert({ follower_id: reader.id, followee_id: writer.id });
  const post = await createPost(writer, { title: 'News from the harbour' });
  // The cron's job: send what's due.
  const dispatch = await request.get('/api/email/dispatch', {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  expect(dispatch.ok()).toBe(true);

  const mail = await newestEmail(reader.email);
  expect(mail).toContain(post.title);
  const link = /https?:\/\/\S+\/email\/unsubscribe\?\S+/.exec(mail)![0];

  // Opening the link (as mail scanners do) changes nothing; the button does.
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const path = new URL(link).pathname + new URL(link).search;
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Unsubscribe?' })).toBeVisible();
  await expect(page.getByText(`emails about new posts from @${writer.handle}`)).toBeVisible();
  const muted = async () =>
    (await admin().from('email_muted_blogs').select('author_id').eq('user_id', reader.id)).data;
  expect(await muted()).toEqual([]);
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByRole('heading', { name: 'You’re unsubscribed' })).toBeVisible();
  expect(await muted()).toEqual([{ author_id: writer.id }]);

  // A tampered link is refused.
  await page.goto(path.replace(/t=[^&]+/, 't=forged'));
  await expect(page.getByRole('heading', { name: 'This link doesn’t work' })).toBeVisible();
  await context.close();
});

test('writers see their stats; nobody else does', async ({ browser, people }) => {
  const writer = await people.create('stats-writer');
  const post = await createPost(writer, { title: 'Counting readers' });

  // A reader opens the post.
  const readerContext = await browser.newContext();
  const reader = await readerContext.newPage();
  await reader.goto(`/@${writer.handle}/${post.slug}`);
  await expect(reader.getByRole('heading', { name: 'Counting readers' })).toBeVisible();
  await expect
    .poll(
      async () =>
        (await admin().from('post_view_events').select('post_id').eq('post_id', post.id)).data
          ?.length,
    )
    .toBe(1);
  await reader.goto('/stats');
  await expect(reader).toHaveURL(/\/login\?next=\/stats/);
  await readerContext.close();

  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, writer);
  const page = await context.newPage();
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: 'Stats', level: 1 })).toBeVisible();
  const row = page.getByRole('row', { name: /Counting readers/ });
  await expect(row.getByRole('cell').nth(1)).toHaveText('1');
  await expect(page.getByRole('img', { name: '1 view in the last 30 days' })).toBeVisible();
  await page.getByRole('link', { name: '7 days' }).click();
  await expect(page).toHaveURL(/days=7/);
  await expect(page.getByRole('img', { name: '1 view in the last 7 days' })).toBeVisible();
  await context.close();
});

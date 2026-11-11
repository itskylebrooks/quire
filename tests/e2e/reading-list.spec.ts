import { admin, createPost, expect, test, testWith } from './support';

// The reading list, grouped notifications, a home page without suggestions, and Settings in
// sections.

const withExplore = testWith('explore');

test('put a post aside to read later, find it in Read later, and take it off again', async ({
  browser,
  people,
}) => {
  const writer = await people.create('rl-writer');
  const reader = await people.create('rl-reader');
  const post = await createPost(writer, { title: 'Worth keeping' });
  // A Friends post the reader may see: they're on the writer's list.
  const linkOnly = await createPost(writer, { title: 'Only by link', status: 'friends' });
  await admin().from('friends').insert({ owner_id: writer.id, friend_id: reader.id });

  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();

  await page.goto('/saved');
  await expect(page.getByRole('heading', { level: 1, name: 'Read later' })).toBeVisible();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();

  for (const { slug } of [post, linkOnly]) {
    await page.goto(`/@${writer.handle}/${slug}`);
    const saved = page.getByRole('button', { name: 'Read later' });
    await saved.click();
    await expect(saved).toHaveAttribute('aria-pressed', 'true');
    // The button shows the change at once; it unlocks when the server has it.
    await expect(saved).toBeEnabled();
  }
  // Still saved after a reload.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Read later' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.goto('/saved');
  await expect(page.getByRole('link', { name: 'Worth keeping' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Only by link' })).toBeVisible();

  await page.goto(`/@${writer.handle}/${post.slug}`);
  await page.getByRole('button', { name: 'Read later' }).click();
  await expect(page.getByRole('button', { name: 'Read later' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect
    .poll(
      async () =>
        (await admin().from('saved_posts').select('post_id').eq('user_id', reader.id)).data,
    )
    .toEqual([{ post_id: linkOnly.id }]);

  // Writers don't get a Read later button on their own posts.
  const own = await browser.newContext();
  await people.signIn(own, writer);
  const ownPage = await own.newPage();
  await ownPage.goto(`/@${writer.handle}/${post.slug}`);
  await expect(ownPage.getByRole('heading', { name: 'Worth keeping' })).toBeVisible();
  await expect(ownPage.getByRole('button', { name: 'Read later' })).toHaveCount(0);

  await context.close();
  await own.close();
});

test('reactions from several people make one notification, with tabs to narrow', async ({
  browser,
  people,
}) => {
  const writer = await people.create('rl-inbox');
  const fans = [
    await people.create('rl-fan-a'),
    await people.create('rl-fan-b'),
    await people.create('rl-fan-c'),
  ];
  const post = await createPost(writer, { title: 'Liked a lot' });
  const db = admin();
  for (const [i, fan] of fans.entries()) {
    await db
      .from('reactions')
      .insert({ post_id: post.id, user_id: fan.id, emoji: ['❤️', '🔥', '❤️'][i]! });
  }
  await db.from('follows').insert({ follower_id: fans[0]!.id, followee_id: writer.id });

  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();
  await page.goto('/');
  // Reactions don't count towards the bell; the follow does.
  await expect(page.getByRole('button', { name: 'Notifications, 1 unread' })).toBeVisible();

  // /notifications (the replies email links there) opens the bell's panel; there's no page.
  await page.goto('/notifications');
  await expect(page).toHaveURL(/\/$/);
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  const [newest, second] = [fans[2]!, fans[1]!];
  const grouped = panel.getByText(
    `@${newest.handle}, @${second.handle} and 1 other reacted to Liked a lot`,
  );
  await expect(grouped).toBeVisible();
  await expect(panel.getByText(/reacted/)).toHaveCount(1);
  await expect(panel.getByText(`@${fans[0]!.handle} started following you`)).toBeVisible();

  await panel.getByRole('button', { name: 'Reactions' }).click();
  await expect(grouped).toBeVisible();
  await expect(panel.getByText(/started following you/)).toHaveCount(0);

  await panel.getByRole('button', { name: 'Comments' }).click();
  await expect(panel.getByText('Nothing here yet.')).toBeVisible();

  await panel.getByRole('button', { name: 'Followers' }).click();
  await expect(panel.getByText(`@${fans[0]!.handle} started following you`)).toBeVisible();
  await expect(panel.getByText(/reacted/)).toHaveCount(0);

  await context.close();
});

withExplore(
  'home is your feed: people to follow appear only while Following is empty',
  async ({ browser, people }) => {
    const newcomer = await people.create('rl-new');
    const writer = await people.create('rl-followed');
    await createPost(writer, { title: 'From someone I follow' });
    // Someone left to suggest once the newcomer follows the writer.
    await createPost(await people.create('rl-other'), { title: 'Elsewhere' });

    const context = await browser.newContext();
    await people.signIn(context, newcomer);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'People you might like' })).toBeVisible();

    await admin().from('follows').insert({ follower_id: newcomer.id, followee_id: writer.id });
    await page.reload();
    await expect(page.getByText('From someone I follow')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'People you might like' })).toHaveCount(0);

    // Suggestions live on Explore instead.
    await page.goto('/explore');
    await expect(page.getByRole('heading', { name: 'People you might like' })).toBeVisible();
    await context.close();
  },
);

test('beside the feed: Read later and your latest drafts, each in a frame', async ({
  browser,
  people,
}) => {
  const reader = await people.create('rl-side');
  const writer = await people.create('rl-side-writer');
  const post = await createPost(writer, { title: 'Waiting to be read' });
  await admin().from('saved_posts').insert({ user_id: reader.id, post_id: post.id });
  await createPost(reader, { title: 'Half a thought', status: 'draft' });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto('/');
  const block = (name: string) =>
    page.locator('section', { has: page.getByRole('heading', { level: 2, name }) });

  // Who wrote it and when, in its own frame.
  const saved = block('Read later').getByRole('link', { name: /Waiting to be read/ });
  await expect(saved).toContainText(`@${writer.handle}`);
  await expect(saved).toContainText('Today');
  // Only what the reader chose: no topics here.
  await expect(page.getByRole('heading', { level: 2, name: 'Your topics' })).toHaveCount(0);
  // Back to the draft, in the editor.
  await block('Continue writing')
    .getByRole('link', { name: /Half a thought/ })
    .click();
  await expect(page).toHaveURL(/\/write\//);
  await context.close();
});

test('Settings on a phone: a list of sections, each on its own page', async ({
  browser,
  people,
}) => {
  const person = await people.create('rl-phone');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();

  // On | Off settings save on their own.
  const search = page.getByRole('radiogroup', { name: 'Show my page in search engines' });
  await expect(search.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  await search.getByRole('radio', { name: 'Off' }).click();
  await expect
    .poll(
      async () =>
        (await admin().from('profiles').select('searchable').eq('id', person.id).single()).data
          ?.searchable,
    )
    .toBe(false);
  // Comments and reactions are chosen per post, when publishing; not here.
  await expect(page.getByRole('radiogroup', { name: 'Allow comments' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);

  // Links in older emails pointed at /settings#email (opened fresh, from the email).
  await page.goto('/about');
  await page.goto('/settings#email');
  await expect(page).toHaveURL(/\/settings\/notifications#email$/);
  await context.close();
});

test('reaching the end of a post counts as a read, once, and never for its writer', async ({
  browser,
  people,
}) => {
  const writer = await people.create('rd-writer');
  const reader = await people.create('rd-reader');
  const post = await createPost(writer, { title: 'A short one' });
  const counts = async () =>
    (await admin().from('posts').select('view_count, read_count').eq('id', post.id).single()).data;

  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1200, height: 500 },
  });
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto(`/@${writer.handle}/${post.slug}`);
  // The view is at once; the read after about half the reading time (a few seconds here).
  await expect.poll(counts).toEqual({ view_count: 1, read_count: 0 });
  await page.getByRole('heading', { level: 1, name: 'A short one' }).scrollIntoViewIfNeeded();
  await expect.poll(counts, { timeout: 15_000 }).toEqual({ view_count: 1, read_count: 1 });
  await page.reload();
  await page.waitForTimeout(6_000);
  expect(await counts()).toEqual({ view_count: 1, read_count: 1 });
  await context.close();

  // The writer's own visits count for nothing.
  const own = await browser.newContext({ locale: 'en-US' });
  await people.signIn(own, writer);
  const ownPage = await own.newPage();
  await ownPage.goto(`/@${writer.handle}/${post.slug}`);
  await ownPage.waitForTimeout(6_000);
  expect(await counts()).toEqual({ view_count: 1, read_count: 1 });
  await own.close();
});

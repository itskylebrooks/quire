import { admin, createPost, expect, test, testWith } from './support';

// Writing: a draft becomes a post; edits to a live post stay private until "Update".

const withTopics = testWith('topics');

withTopics('write, publish with a topic, then update a live post', async ({ browser, people }) => {
  const writer = await people.create('wr-writer');
  const writerContext = await browser.newContext();
  await people.signIn(writerContext, writer);
  const page = await writerContext.newPage();

  // A new draft.
  await page.goto('/write');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  // Not published yet is simply a draft: nothing says so up front. An essay's pictures go in its
  // text (the image button), so there's no carousel to add photos to.
  await expect(page.getByText('Draft', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add photos' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Insert an image' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Title' }).fill('Notes from the harbour');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('The boats came in late, and the gulls followed them all the way.');
  // Formatting is in the top bar. (Select-all rather than Shift+Home, which doesn't select a
  // line on macOS.)
  await page.keyboard.press('ControlOrMeta+A');
  await page.getByRole('button', { name: 'Italic' }).click();
  await expect(page.locator('.ProseMirror em')).toHaveText(
    'The boats came in late, and the gulls followed them all the way.',
  );
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Draft saved')).toBeVisible();

  // Publish, with a topic. Publishing publishes: now or later (Schedule, beside the button),
  // never "as a draft". The page behind the dialog stays put.
  await page.getByRole('button', { name: 'Publish' }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('button', { name: 'Schedule' })).toBeVisible();
  await expect(panel.getByText('Draft', { exact: true })).toHaveCount(0);
  await expect(panel.getByText('Show share buttons')).toHaveCount(0);
  // A short post is shown whole in feeds: no link, card or link preview to set up.
  await expect(panel.getByRole('textbox', { name: 'Post link' })).toHaveCount(0);
  await expect(panel.getByText('Feed preview')).toHaveCount(0);
  await expect(panel.getByText('Social preview')).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
    'hidden',
  );
  await panel.getByRole('button', { name: 'Travel' }).click();
  await panel.getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/[A-Za-z0-9_-]+$`));
  const postUrl = page.url();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Notes from the harbour' }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Topics' }).getByRole('link', { name: 'Travel' }),
  ).toBeVisible();

  // Readers see it.
  const reader = await browser.newPage();
  await reader.goto(postUrl);
  await expect(reader.getByText('The boats came in late')).toBeVisible();

  // Edit the live post: readers keep seeing the published version until Update.
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Notes from the harbour, revised');
  await expect(page.getByText('Changes saved — not live until you update')).toBeVisible();
  await reader.reload();
  await expect(
    reader.getByRole('heading', { level: 1, name: 'Notes from the harbour' }),
  ).toBeVisible();

  // A live post stays out: no choice of when.
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Schedule' })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Update' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Notes from the harbour, revised' }),
  ).toBeVisible();
  await reader.reload();
  await expect(
    reader.getByRole('heading', { level: 1, name: 'Notes from the harbour, revised' }),
  ).toBeVisible();

  await writerContext.close();
  await reader.close();
});

test('Friends posts stay with friends; scheduled posts wait', async ({ browser, people }) => {
  const writer = await people.create('wr-hider');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();

  await page.goto('/write');
  await page.getByRole('textbox', { name: 'Title' }).fill('For a few friends');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Not for the front page.');
  // Public or Friends: chosen when publishing, side by side.
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('radio', { name: 'Friends' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByText('Friends only')).toBeVisible();
  const hiddenUrl = page.url();

  const visitor = await browser.newPage();
  await visitor.goto(`/@${writer.handle}`);
  await expect(visitor.getByText('For a few friends')).toHaveCount(0);
  expect((await visitor.goto(hiddenUrl))?.status()).toBe(404);

  // Schedule another one for tomorrow: it appears in the author's Scheduled list only.
  await page.goto('/write');
  await page.getByRole('textbox', { name: 'Title' }).fill("Tomorrow's news");
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Wait for it.');
  await page.getByRole('button', { name: 'Publish' }).click();
  // Schedule (beside Publish now) opens a picker rising from it: a few likely times, or any.
  // Picking one shows it on that button, and the main button becomes Schedule.
  const settings = page.getByRole('dialog', { name: 'Post settings' });
  await settings.getByRole('button', { name: 'Schedule' }).click();
  const picker = settings.getByRole('dialog');
  await expect(picker.getByLabel('Publish at')).toBeVisible();
  await picker.getByRole('button', { name: /Tomorrow morning/ }).click();
  await expect(picker).toHaveCount(0);
  await expect(settings.getByRole('button', { name: /^Scheduled for/ })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Publish now' })).toHaveCount(0);
  await settings.getByRole('button', { name: 'Schedule', exact: true }).click();
  // Saved once the dialog closes (leaving sooner would cancel the save).
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Drafts are a tab of the writer's own blog; scheduled posts sit at the top of it (the old
  // address leads there).
  await page.goto(`/@${writer.handle}/my/scheduled`);
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/my/drafts#scheduled$`));
  await expect(
    page
      .getByRole('navigation', { name: 'Posts and recommendations' })
      .getByRole('link', { name: 'Drafts' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(
    page.getByRole('region', { name: 'Scheduled' }).getByText("Tomorrow's news"),
  ).toBeVisible();
  await visitor.goto(`/@${writer.handle}`);
  await expect(visitor.getByText("Tomorrow's news")).toHaveCount(0);

  const { data } = await admin()
    .from('posts')
    .select('id, status')
    .eq('author_id', writer.id)
    .eq('title', "Tomorrow's news")
    .single();
  expect(data?.status).toBe('scheduled');

  // Changed their mind: back to the drafts, nothing goes out.
  await page.goto(`/write/${data!.id}`);
  await page.getByRole('button', { name: 'Publish' }).click();
  await settings.getByRole('button', { name: /^Scheduled for/ }).click();
  await settings.getByRole('dialog').getByRole('button', { name: 'Back to drafts' }).click();
  await expect(page.getByText('Moved back to drafts')).toBeVisible();
  await expect
    .poll(
      async () =>
        (await admin().from('posts').select('status').eq('id', data!.id).single()).data?.status,
    )
    .toBe('draft');

  await context.close();
  await visitor.close();
});

test('a new post starts on the audience the last of its kind went to', async ({
  browser,
  people,
}) => {
  const writer = await people.create('wr-circle');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();
  const panel = page.getByRole('dialog');

  // The first post of a kind starts Public; trying Friends without publishing is forgotten.
  await page.goto('/write');
  await page.getByRole('textbox', { name: 'Title' }).fill('Only for us');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('A word for the people who know.');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(panel.getByRole('radio', { name: 'Public' })).toBeChecked();
  await panel.getByRole('radio', { name: 'Friends' }).click();
  await panel.getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByText('Friends only')).toBeVisible();

  // The next written post starts on Friends, as the last one went.
  await page.goto('/write');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(panel.getByRole('radio', { name: 'Friends' })).toBeChecked();
  await page.keyboard.press('Escape');

  // Photos are remembered apart: the first photo post still starts Public.
  await page.goto('/write/photos');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(panel.getByRole('radio', { name: 'Public' })).toBeChecked();

  await context.close();
});

test('a blog leads with up to three pinned posts', async ({ page, people }) => {
  const writer = await people.create('wr-pins');
  const db = admin();
  const posts = [];
  for (const title of ['First pin', 'Second pin', 'Third pin', 'Fourth pin']) {
    posts.push(await createPost(writer, { title }));
  }
  // Pinned one after another: the fourth unpins the first.
  for (const post of posts) await db.from('posts').update({ pinned: true }).eq('id', post.id);
  await page.goto(`/@${writer.handle}`);
  const pinned = page.locator('article', { hasText: 'Pinned' });
  await expect(pinned).toHaveCount(3);
  await expect(pinned.first()).toContainText('Fourth pin');
  await expect(page.locator('article', { hasText: 'First pin' })).not.toContainText('Pinned');
});

test('times are the reader’s own: a scheduled post shows when it goes out where they are', async ({
  browser,
  people,
}) => {
  const writer = await people.create('tz-writer');
  // Tomorrow at 03:00 UTC, which is noon in Tokyo (no daylight saving there, so always +9).
  const at = new Date();
  at.setUTCDate(at.getUTCDate() + 1);
  at.setUTCHours(3, 0, 0, 0);
  const post = await createPost(writer, { title: 'Morning in Tokyo', status: 'draft' });
  await admin()
    .from('posts')
    .update({ status: 'scheduled', scheduled_at: at.toISOString() })
    .eq('id', post.id);

  const context = await browser.newContext({ locale: 'en-US', timezoneId: 'Asia/Tokyo' });
  await people.signIn(context, writer);
  const page = await context.newPage();
  // The first page tells the server the browser's zone (it keeps the host's guess, UTC here);
  // every page after is drawn in it.
  await page.goto('/about');
  await expect
    .poll(async () => (await context.cookies()).find((c) => c.name === 'quire-tz')?.value)
    .toBe('Asia%2FTokyo');
  await page.goto(`/@${writer.handle}/my/drafts`);
  const scheduled = page.getByRole('region', { name: 'Scheduled' });
  await expect(scheduled.getByText(/goes live .*12:00\s?PM/)).toBeVisible();
  await context.close();
});

import { admin, createPost, expect, test } from './support';

// Writing: a draft becomes a post; edits to a live post stay private until "Update".

test('write, publish with a topic, then update a live post', async ({ browser, people }) => {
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
  // Formatting is in the top bar.
  await page.keyboard.press('Shift+Home');
  await page.getByRole('button', { name: 'Italic' }).click();
  await expect(page.locator('.ProseMirror em')).toHaveText(
    'The boats came in late, and the gulls followed them all the way.',
  );
  await page.keyboard.press('End');
  await expect(page.getByText('Draft saved')).toBeVisible();

  // Publish, with a topic. Publishing publishes: now or later, never "as a draft". The page
  // behind the dialog stays put.
  await page.getByRole('button', { name: 'Publish' }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByText('Now', { exact: true })).toBeVisible();
  await expect(panel.getByText('Later', { exact: true })).toBeVisible();
  await expect(panel.getByText('Draft', { exact: true })).toHaveCount(0);
  await expect(panel.getByText('Show share buttons')).toHaveCount(0);
  // A short post is shown whole in feeds: no card or link preview to set up.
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
  await expect(page.getByRole('dialog').getByText('Later', { exact: true })).toHaveCount(0);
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
  await page.getByRole('dialog').getByText('Later', { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Schedule' }).click();
  // Saved once the dialog closes (leaving sooner would cancel the save).
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto(`/@${writer.handle}/my/scheduled`);
  // Drafts and scheduled posts are tabs of one page.
  await expect(
    page.getByRole('navigation', { name: 'Your posts' }).getByRole('link', { name: /Scheduled/ }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText("Tomorrow's news")).toBeVisible();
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
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel scheduling and move back to drafts' })
    .click();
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

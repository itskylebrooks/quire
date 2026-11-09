import { admin, createPost, expect, test } from './support';

// Two people: a writer and a reader, each in their own browser session.

test('follow, comment, react and recommend; the writer hears about it', async ({
  browser,
  people,
}) => {
  const writer = await people.create('so-writer');
  const reader = await people.create('so-reader');
  const post = await createPost(writer, { title: 'On quiet streets' });

  const readerContext = await browser.newContext();
  await people.signIn(readerContext, reader);
  const page = await readerContext.newPage();
  await page.goto(`/@${writer.handle}/${post.slug}`);

  await page.getByRole('button', { name: 'Follow' }).first().click();
  await expect(page.getByRole('button', { name: 'Following' }).first()).toBeVisible();

  await page
    .getByRole('textbox', { name: 'New comment' })
    .fill('Lovely piece. Which street was it?');
  await page.getByRole('button', { name: 'Send comment' }).click();
  await expect(page.getByText('Lovely piece. Which street was it?')).toBeVisible();

  await page.getByRole('button', { name: 'Add a reaction' }).click();
  await page.getByRole('button', { name: 'Funny', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Funny 1' })).toBeVisible();

  await page.getByRole('button', { name: 'Recommend' }).click();
  await page
    .getByRole('textbox', { name: 'Note with your recommendation' })
    .fill('Worth five minutes.');
  await page.getByRole('button', { name: 'Recommend', exact: true }).last().click();
  await expect(page.getByRole('button', { name: /Recommended/ })).toBeVisible();

  // Recommendations are a tab of the reader's blog, beside their own posts.
  await page.goto(`/@${reader.handle}`);
  await page
    .getByRole('navigation', { name: 'Posts and recommendations' })
    .getByRole('link', { name: 'Recommended' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/@${reader.handle}/recommended$`));
  await expect(page.getByText('Worth five minutes.')).toBeVisible();
  await expect(page.getByText('On quiet streets')).toBeVisible();
  // Whose blog it is already says who recommended it: just their note.
  await expect(page.getByText(/Recommended by/)).toHaveCount(0);

  // The writer's notifications.
  const writerContext = await browser.newContext();
  await people.signIn(writerContext, writer);
  const writerPage = await writerContext.newPage();
  await writerPage.goto('/notifications');
  const name = `@${reader.handle}`;
  for (const text of ['started following you', 'commented on', 'reacted', 'recommended']) {
    await expect(writerPage.getByText(new RegExp(`${name}.*${text}`)).first()).toBeVisible();
  }

  await readerContext.close();
  await writerContext.close();
});

test('report a post, then block its writer: they can no longer comment', async ({
  browser,
  people,
}) => {
  const writer = await people.create('so-spammer');
  const reader = await people.create('so-blocker');
  const readersPost = await createPost(reader, { title: "The blocker's own post" });
  const spam = await createPost(writer, { title: 'Buy followers now' });

  const readerContext = await browser.newContext();
  await people.signIn(readerContext, reader);
  const page = await readerContext.newPage();
  await page.goto(`/@${writer.handle}/${spam.slug}`);

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Report post' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('dialog').getByText('Choose a reason.')).toBeVisible();
  await page.getByRole('dialog').getByText('Spam or scam').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('dialog').getByText('Thanks for telling us')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: `Block @${writer.handle}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Block' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // The blocked writer tries to comment on the reader's post.
  const writerContext = await browser.newContext();
  await people.signIn(writerContext, writer);
  const writerPage = await writerContext.newPage();
  await writerPage.goto(`/@${reader.handle}/${readersPost.slug}`);
  await writerPage.getByRole('textbox', { name: 'New comment' }).fill('Hello?');
  await writerPage.getByRole('button', { name: 'Send comment' }).click();
  await expect(writerPage.getByText('You cannot comment on this post.')).toBeVisible();

  await readerContext.close();
  await writerContext.close();
});

test('Settings → Privacy: blocked accounts behind a button; Unblock can be undone', async ({
  browser,
  people,
}) => {
  const reader = await people.create('so-unblocker');
  const pest = await people.create('so-pest');
  await admin().from('blocks').insert({ blocker_id: reader.id, blocked_id: pest.id });

  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto('/settings/privacy');

  await page.getByRole('button', { name: 'Show blocked accounts 1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Blocked accounts' });
  await expect(dialog.getByRole('link', { name: pest.handle })).toBeVisible();

  // Unblocking keeps them in the list, with Undo, until the pop-up closes.
  await dialog.getByRole('button', { name: 'Unblock' }).click();
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await dialog.getByRole('button', { name: 'Unblock' }).click();
  await expect(dialog.getByRole('button', { name: 'Undo' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();

  await expect(page.getByText('You have not blocked anyone.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('You have not blocked anyone.')).toBeVisible();

  await context.close();
});

test('a post recommended by several people you follow shows once, with all of them', async ({
  browser,
  people,
}) => {
  const reader = await people.create('so-feed');
  const kyle = await people.create('so-kyle');
  const anna = await people.create('so-anna');
  const author = await people.create('so-author');
  const post = await createPost(author, { title: 'Worth passing on' });
  const db = admin();
  await db.from('follows').insert([
    { follower_id: reader.id, followee_id: kyle.id },
    { follower_id: reader.id, followee_id: anna.id },
  ]);
  await db.from('reposts').insert({ user_id: kyle.id, post_id: post.id, comment: '' });
  await db
    .from('reposts')
    .insert({ user_id: anna.id, post_id: post.id, comment: 'Read the ending.' });

  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto('/');
  const cards = page.locator('article', { hasText: 'Worth passing on' });
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText(`Recommended by @${anna.handle} and @${kyle.handle}`);
  await expect(cards).toContainText('Read the ending.');

  // Opting out: Settings → Notifications → In Quire.
  await page.goto('/settings/notifications');
  await page
    .getByRole('radiogroup', { name: 'Show posts recommended by people I follow' })
    .getByRole('radio', { name: 'Off' })
    .click();
  await expect
    .poll(
      async () =>
        (
          await db
            .from('account_settings')
            .select('show_recommendations')
            .eq('user_id', reader.id)
            .single()
        ).data?.show_recommendations,
    )
    .toBe(false);
  await page.goto('/');
  await expect(page.locator('article', { hasText: 'Worth passing on' })).toHaveCount(0);
  await context.close();
});

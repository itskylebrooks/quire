import { admin, createPost, expect, test, testWith } from './support';

// A report reaches a moderator, who hides the post (its author sees why), restores it, and
// suspends someone (who sees the notice and can't comment) before lifting it again.

// The Ranking tab is there while Trending or Topics is.
const withRanking = testWith('trending', 'topics');

test('report, hide, restore, suspend and lift', async ({ browser, people }) => {
  const moderator = await people.create('mo-mod');
  const writer = await people.create('mo-writer');
  const reader = await people.create('mo-reader');
  await admin().from('moderators').insert({ user_id: moderator.id, role: 'moderator' });
  const post = await createPost(writer, { title: 'Questionable deals inside' });

  // A reader reports the post.
  const readerContext = await browser.newContext();
  await people.signIn(readerContext, reader);
  const readerPage = await readerContext.newPage();
  await readerPage.goto(`/@${writer.handle}/${post.slug}`);
  await readerPage.getByRole('button', { name: 'More' }).click();
  await readerPage.getByRole('button', { name: 'Report post' }).click();
  await readerPage.getByRole('dialog').getByText('Spam or scam').click();
  await readerPage.getByRole('dialog').getByRole('textbox').fill('Links to a shady shop');
  await readerPage.getByRole('dialog').getByRole('button', { name: 'Send report' }).click();
  await expect(readerPage.getByRole('dialog').getByText('Thanks for telling us')).toBeVisible();

  // The moderator finds it in the queue and hides it.
  const modContext = await browser.newContext();
  await people.signIn(modContext, moderator);
  const modPage = await modContext.newPage();
  await modPage.goto('/moderation');
  const item = modPage.getByRole('listitem').filter({ hasText: 'Questionable deals inside' });
  await expect(item).toContainText('Links to a shady shop');
  await item.getByRole('button', { name: 'Hide post' }).click();
  // A decision that restricts someone names the rule and says why (the statement of reasons).
  await modPage.getByRole('alertdialog').getByRole('button', { name: 'Hide post' }).click();
  await expect(modPage.getByRole('alertdialog').getByRole('alert')).toHaveText(
    'Choose the rule it breaks.',
  );
  await modPage.getByRole('alertdialog').getByText('Spam or scam').click();
  await modPage.getByRole('alertdialog').getByRole('textbox').fill('Undisclosed advertising');
  await modPage.getByRole('alertdialog').getByRole('button', { name: 'Hide post' }).click();
  await expect(item).toHaveCount(0);

  // Readers can't open it; its author can, and sees the rule, the reason and how to appeal.
  expect((await readerPage.goto(`/@${writer.handle}/${post.slug}`))?.status()).toBe(404);
  const writerContext = await browser.newContext();
  await people.signIn(writerContext, writer);
  const writerPage = await writerContext.newPage();
  await writerPage.goto(`/@${writer.handle}/${post.slug}`);
  await expect(writerPage.getByText('Moderators hid this post.')).toBeVisible();
  await expect(writerPage.getByText('Rule: Spam or scam.')).toBeVisible();
  await expect(writerPage.getByText('Undisclosed advertising')).toBeVisible();
  await expect(writerPage.getByText('To appeal, write to hello@quire.blog.')).toBeVisible();
  await writerPage.goto('/notifications');
  await expect(writerPage.getByText('Moderators hid your post')).toBeVisible();
  await expect(writerPage.getByText('Rule: Spam or scam')).toBeVisible();
  // The reporter hears the outcome.
  await readerPage.goto('/notifications');
  await expect(
    readerPage.getByText('Thanks for your report about a post: moderators acted on it'),
  ).toBeVisible();

  // The moderator restores it from the Hidden tab.
  await modPage.goto('/moderation?tab=hidden');
  await modPage
    .getByRole('listitem')
    .filter({ hasText: 'Questionable deals inside' })
    .getByRole('button', { name: 'Restore' })
    .click();
  await modPage.getByRole('alertdialog').getByRole('button', { name: 'Restore' }).click();
  await expect(modPage.getByText('Nothing is hidden.')).toBeVisible();
  expect((await readerPage.goto(`/@${writer.handle}/${post.slug}`))?.status()).toBe(200);

  // Suspend the reader from their blog's menu.
  await modPage.goto(`/@${reader.handle}`);
  await modPage.getByRole('button', { name: 'More' }).click();
  await modPage.getByRole('button', { name: `Suspend @${reader.handle}` }).click();
  await modPage.getByRole('alertdialog').getByText('1 day', { exact: true }).click();
  await modPage.getByRole('alertdialog').getByText('Harassment or bullying').click();
  await modPage.getByRole('alertdialog').getByRole('textbox').fill('Cooling off');
  await modPage.getByRole('alertdialog').getByRole('button', { name: 'Suspend' }).click();
  // Done once the dialog closes (checking only for what's absent would pass before it's saved).
  await expect(modPage.getByRole('alertdialog')).toHaveCount(0);
  // Moderators still see the blog's details, and that its posts are held back (from them too).
  await expect(
    modPage.getByText('This account is suspended, so its posts aren’t shown.'),
  ).toBeVisible();

  await readerPage.goto(`/@${writer.handle}/${post.slug}`);
  await expect(readerPage.getByText('Your account is suspended')).toBeVisible();
  await expect(readerPage.getByText('Rule: Harassment or bullying.')).toBeVisible();
  await expect(readerPage.getByText('Cooling off')).toBeVisible();
  await expect(readerPage.getByText('To appeal, write to hello@quire.blog.')).toBeVisible();
  await readerPage.getByRole('textbox', { name: 'New comment' }).fill('Still here');
  await readerPage.getByRole('button', { name: 'Send comment' }).click();
  await expect(
    readerPage.getByText('Your account is suspended, so you can’t do that right now.'),
  ).toBeVisible();

  // Lift it.
  await modPage.goto('/moderation?tab=suspended');
  await modPage
    .getByRole('listitem')
    .filter({ hasText: reader.handle })
    .getByRole('button', { name: 'Lift' })
    .click();
  await modPage.getByRole('alertdialog').getByRole('button', { name: 'Lift suspension' }).click();
  await expect(modPage.getByText('Nobody is suspended.')).toBeVisible();
  await readerPage.reload();
  await expect(readerPage.getByText('Your account is suspended')).toHaveCount(0);

  // Every step is in the log.
  await modPage.goto('/moderation?tab=log');
  for (const action of [
    'hid a post',
    'restored a post',
    'suspended an account',
    'lifted a suspension',
  ]) {
    await expect(modPage.getByText(action).first()).toBeVisible();
  }

  await readerContext.close();
  await modContext.close();
  await writerContext.close();
});

test("the moderation page doesn't exist for anyone else", async ({ browser, people }) => {
  const reader = await people.create('mo-nobody');
  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();
  expect((await page.goto('/moderation'))?.status()).toBe(404);
  await context.close();
});

withRanking(
  'the Ranking tab: each score in its parts, and a post taken out of the ranked feeds',
  async ({ browser, people }) => {
    const moderator = await people.create('rank-mod');
    await admin().from('moderators').insert({ user_id: moderator.id, role: 'moderator' });
    const writer = await people.create('rank-writer');
    const post = await createPost(writer, { title: 'Suddenly everywhere' });
    // Another post keeps Trending from falling back to the newest posts once this one is out.
    await createPost(await people.create('rank-other'), { title: 'Quietly read' });
    const reason = `A ring of accounts ${Date.now().toString(36)}`;
    await admin().from('post_topics').insert({ post_id: post.id, topic: 'books' });

    const context = await browser.newContext({ locale: 'en-US' });
    await people.signIn(context, moderator);
    const page = await context.newPage();
    await page.goto('/?tab=trending');
    await expect(page.getByRole('link', { name: 'Suddenly everywhere' })).toBeVisible();

    await page.goto('/moderation?tab=ranking');
    const row = page.getByRole('row', { name: /Suddenly everywhere/ });
    await expect(row).toBeVisible();
    await expect(row.getByRole('columnheader')).toHaveCount(0);
    await row.getByRole('button', { name: 'Take out' }).click();
    await page.getByRole('alertdialog').getByRole('textbox').fill(reason);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Take out' }).click();
    await expect(row.getByText('Out of Trending and Topics')).toBeVisible();
    await expect(row.getByRole('button', { name: 'Put back' })).toBeVisible();

    // Gone from Trending, logged, still at its address; the writer hears nothing.
    await page.goto('/?tab=trending');
    await expect(page.getByRole('link', { name: 'Suddenly everywhere' })).toHaveCount(0);
    await page.goto('/moderation?tab=log');
    await expect(page.getByRole('listitem').filter({ hasText: reason })).toContainText(
      'took a post out of Trending and Topics',
    );
    expect((await page.goto(`/@${writer.handle}/${post.slug}`))?.status()).toBe(200);
    expect(
      (await admin().from('notifications').select('id').eq('recipient_id', writer.id)).data,
    ).toEqual([]);
    await context.close();
  },
);

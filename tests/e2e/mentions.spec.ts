import { admin, createPost, expect, test } from './support';

// Mentioning in a comment: the list under @ (friends first), the mark on a picked handle, and
// "Who can mention me" deciding who hears about it.

test('mention a friend from the list; a stranger is not notified by default', async ({
  browser,
  people,
}) => {
  const writer = await people.create('mn-writer');
  const reader = await people.create('mn-reader');
  const friend = await people.create('mn-friend');
  const stranger = await people.create('mn-stranger');
  const db = admin();
  await db.from('friends').insert([
    { owner_id: reader.id, friend_id: friend.id },
    { owner_id: friend.id, friend_id: reader.id },
  ]);
  await db.from('follows').insert([
    { follower_id: reader.id, followee_id: friend.id },
    { follower_id: friend.id, followee_id: reader.id },
  ]);
  const post = await createPost(writer, { title: 'Harbour at dusk' });

  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto(`/@${writer.handle}/${post.slug}`);

  const box = page.getByRole('textbox', { name: 'New comment' });
  await box.click();
  await box.pressSequentially('So good @mn-');
  const list = page.getByRole('listbox', { name: 'People to mention' });
  await expect(list).toBeVisible();
  const first = list.getByRole('option').first();
  await expect(first).toContainText(`@${friend.handle}`);
  await expect(first).toContainText('Friend');

  await box.press('Enter');
  await expect(box).toHaveValue(`So good @${friend.handle} `);
  await expect(list).toBeHidden();

  // A handle typed out in full is found too, without picking it.
  await box.pressSequentially(`and @${stranger.handle}`);
  await expect(list.getByRole('option').first()).toContainText(`@${stranger.handle}`);
  await box.press('Escape');
  await expect(list).toBeHidden();

  await page.getByRole('button', { name: 'Send comment' }).click();
  const comment = page.locator('[id^="c_"]').filter({ hasText: 'So good' });
  await expect(comment.getByRole('link', { name: `@${friend.handle}` })).toBeVisible();
  await expect(comment.getByRole('link', { name: `@${stranger.handle}` })).toBeVisible();

  await expect
    .poll(async () => {
      const { count } = await db
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_id', friend.id)
        .eq('kind', 'mention');
      return count;
    })
    .toBe(1);
  const { count: strangerHeard } = await db
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('recipient_id', stranger.id)
    .eq('kind', 'mention');
  expect(strangerHeard).toBe(0);
  await context.close();
});

test('choose who can mention me in Settings → Privacy', async ({ browser, people }) => {
  const person = await people.create('mn-chooser');
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings/privacy');

  const choice = page.getByRole('radiogroup', { name: 'Who can mention me' });
  await expect(choice.getByRole('radio', { name: 'People I follow' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await choice.getByRole('radio', { name: 'Everyone' }).click();
  await expect
    .poll(async () => {
      const { data } = await admin()
        .from('account_settings')
        .select('mentions_from')
        .eq('user_id', person.id)
        .single();
      return data?.mentions_from;
    })
    .toBe('everyone');
  await page.reload();
  await expect(
    page.getByRole('radiogroup', { name: 'Who can mention me' }).getByRole('radio', {
      name: 'Everyone',
    }),
  ).toHaveAttribute('aria-checked', 'true');
  await context.close();
});

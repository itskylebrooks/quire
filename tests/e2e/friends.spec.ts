import type { Page } from '@playwright/test';

import { admin, expect, test } from './support';

// Public or Friends: a Friends post, its photos included, reaches only the writer's list.

async function jpeg(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 600;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#2f7d5b';
    context.fillRect(0, 0, 900, 600);
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1]!;
  });
  return { name: 'garden.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
}

test('a Friends post and its photos reach the friends list and no one else', async ({
  browser,
  people,
  request,
}) => {
  const writer = await people.create('fr-writer');
  const friend = await people.create('fr-friend');
  const follower = await people.create('fr-follower');
  const db = admin();
  // Both follow the writer; the writer follows them back. Only the list will matter.
  await db.from('follows').insert([
    { follower_id: writer.id, followee_id: friend.id },
    { follower_id: writer.id, followee_id: follower.id },
  ]);
  await db.from('follows').insert([
    { follower_id: friend.id, followee_id: writer.id },
    { follower_id: follower.id, followee_id: writer.id },
  ]);

  const own = await browser.newContext();
  await people.signIn(own, writer);
  const page = await own.newPage();

  // A follow-back offers "Send a friend request?"; nothing happens without a tap.
  await page.goto('/notifications');
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  await expect(panel.getByRole('button', { name: /^Send @.* a friend request\?$/ })).toHaveCount(2);
  // The page behind a panel stays put.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
    'hidden',
  );
  expect((await db.from('friends').select('friend_id').eq('owner_id', writer.id)).data).toEqual([]);
  await panel.getByRole('button', { name: `Send @${friend.handle} a friend request?` }).click();
  await expect(panel.getByRole('button', { name: 'Take the request back' })).toBeVisible();
  await expect
    .poll(
      async () => (await db.from('friend_requests').select('to_id').eq('from_id', writer.id)).data,
    )
    .toEqual([{ to_id: friend.id }]);
  await page.keyboard.press('Escape');

  // Friends are mutual: the friend is asked, and accepts. Then each is on the other's list.
  const friendContext = await browser.newContext();
  await people.signIn(friendContext, friend);
  const friendPage = await friendContext.newPage();
  await friendPage.goto('/notifications');
  const asked = friendPage.getByRole('dialog', { name: 'Notifications' });
  await expect(asked.getByText(`@${writer.handle} wants to be friends`)).toBeVisible();
  await asked.getByRole('button', { name: `Accept @${writer.handle}’s friend request` }).click();
  await expect
    .poll(async () => (await db.from('friends').select('owner_id, friend_id')).data?.length)
    .toBe(2);
  await friendPage.keyboard.press('Escape');
  // The writer hears, and their blog now says Remove from friends (Follow steps aside).
  await page.goto('/notifications');
  await expect(panel.getByText(`@${friend.handle} accepted your friend request`)).toBeVisible();
  await page.keyboard.press('Escape');
  await friendPage.goto(`/@${writer.handle}`);
  await expect(friendPage.getByRole('button', { name: 'Remove from friends' })).toBeVisible();
  await expect(friendPage.getByRole('button', { name: 'Following', exact: true })).toHaveCount(0);

  // A photo post for friends.
  await page.goto('/write/photos');
  await page.getByRole('textbox', { name: 'Title' }).fill('Our garden');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photos' }).click();
  await (await chooser).setFiles(await jpeg(page));
  await expect(page.getByRole('button', { name: 'Photo 1 of 1' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Tomatoes, finally. The whole street smells of them.');
  await expect(page.getByText('Draft saved')).toBeVisible();
  // Who can see it is chosen when publishing.
  await page.getByRole('button', { name: 'Publish' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Friends' }).click();
  await expect(dialog.getByRole('radio', { name: 'Friends' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await dialog.getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/[A-Za-z0-9_-]+$`));
  const postUrl = new URL(page.url()).pathname;
  const { data: post } = await db
    .from('posts')
    .select('id, content')
    .eq('author_id', writer.id)
    .single();
  const src = JSON.stringify(post!.content).match(/\/media\/[^"]+\.jpg/)![0];
  const publicCopy = db.storage.from('images').getPublicUrl(src.replace('/media/', ''))
    .data.publicUrl;

  // Signed out, and a follower who isn't on the list: nothing at all.
  expect((await request.get(postUrl)).status()).toBe(404);
  expect((await request.get(src, { maxRedirects: 0 })).status()).toBe(404);
  expect((await request.get(publicCopy)).ok()).toBe(false);
  const outsider = await browser.newContext();
  await people.signIn(outsider, follower);
  const outsiderPage = await outsider.newPage();
  expect((await outsiderPage.goto(postUrl))?.status()).toBe(404);
  expect((await outsiderPage.request.get(src, { maxRedirects: 0 })).status()).toBe(404);
  await outsiderPage.goto('/');
  await expect(outsiderPage.getByText('Our garden')).toHaveCount(0);

  // The friend: in Following, marked Friends, photo and all.
  await friendPage.goto('/');
  const card = friendPage.locator('article', { hasText: 'Our garden' });
  await expect(card.getByText('Friends')).toBeVisible();
  const photo = card.locator('img').first();
  await expect
    .poll(() => photo.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect((await friendPage.request.get(src)).status()).toBe(200);

  // A Friends-only section: in the menu for the friend (with a lock), unknown to the follower.
  await db
    .from('sections')
    .insert({ owner_id: writer.id, slug: 'garden', title: 'Garden notes', audience: 'friends' });
  await friendPage.goto(`/@${writer.handle}`);
  const shelf = friendPage.getByRole('link', { name: 'Garden notes Friends only' });
  await expect(shelf).toBeVisible();
  await shelf.click();
  await expect(friendPage).toHaveURL(new RegExp(`/@${writer.handle}/s/garden$`));
  await outsiderPage.goto(`/@${writer.handle}`);
  await expect(outsiderPage.getByRole('link', { name: /Garden notes/ })).toHaveCount(0);
  expect((await outsiderPage.goto(`/@${writer.handle}/s/garden`))?.status()).toBe(404);

  // Made public with Update: everyone sees it, photos back on the public bucket.
  await page.goto(postUrl);
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('radio', { name: 'Public' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Update' }).click();
  await expect
    .poll(
      async () =>
        (await db.from('posts').select('audience').eq('id', post!.id).single()).data?.audience,
    )
    .toBe('public');
  await expect.poll(async () => (await request.get(postUrl)).status()).toBe(200);
  await expect.poll(async () => (await request.get(publicCopy)).status()).toBe(200);
  const redirect = await request.get(src, { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);

  // The writer's friends are marked in their own lists, first and with a blue Friend label
  // (the others who follow back say "Follows you"). Settings has no friends list, and nobody
  // else ever sees the label.
  await page.goto('/settings/privacy');
  await expect(page.getByText(/friends list/i)).toHaveCount(0);
  await page.goto(`/@${writer.handle}`);
  await page.getByRole('button', { name: /Following$/ }).click();
  const lists = page.getByRole('dialog');
  await expect(lists.getByRole('tab')).toHaveText(['Followers', 'Following']);
  const rows = lists.getByRole('listitem');
  await expect(rows.first()).toContainText(`@${friend.handle}`);
  await expect(rows.first().getByText('Friend', { exact: true })).toBeVisible();
  await expect(rows.nth(1)).toContainText('Follows you');
  expect((await outsiderPage.goto(`/@${writer.handle}/friends`))?.status()).toBe(404);
  await outsiderPage.goto(`/@${writer.handle}/followers`);
  await expect(outsiderPage.getByRole('tab', { name: 'Followers' })).toBeVisible();
  await expect(outsiderPage.getByRole('dialog').getByText('Friend', { exact: true })).toHaveCount(
    0,
  );
  await own.close();
  await outsider.close();
  await friendContext.close();
});

test('asking to be friends follows too, and the blog says so at once', async ({
  browser,
  people,
}) => {
  const writer = await people.create('fr-asked');
  const asker = await people.create('fr-asker');
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, asker);
  const page = await context.newPage();
  await page.goto(`/@${writer.handle}`);
  await page.getByRole('button', { name: 'Add to friends' }).click();
  await expect(page.getByRole('button', { name: /Request sent/ })).toBeVisible();
  // No reload needed: Follow and the count catch up.
  await expect(page.getByRole('button', { name: 'Following', exact: true })).toBeVisible();
  await expect(page.getByText(/^1\s*Follower$/)).toBeVisible();
  await context.close();
});

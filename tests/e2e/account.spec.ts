import { readFile } from 'node:fs/promises';

import { admin, createPost, expect, test } from './support';

// Your account: changing handle keeps links working, export everything, delete it all.

test('changing your handle keeps old links working', async ({ browser, people }) => {
  const person = await people.create('ac-renamer');
  const post = await createPost(person, { title: 'Still findable' });
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();

  const renamed = `${person.handle.slice(0, 26)}-new`;
  await page.goto('/settings/profile');
  await page.getByRole('textbox', { name: 'Handle' }).fill(renamed);
  await expect(page.getByText(`Links to @${person.handle} will keep working`)).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Saved.')).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto(`/@${person.handle}/${post.slug}`);
  await expect(visitor).toHaveURL(new RegExp(`/@${renamed}/${post.slug}$`));
  await expect(visitor.getByRole('heading', { level: 1, name: 'Still findable' })).toBeVisible();
  const feed = await visitor.request.get(`/@${person.handle}/rss`, { maxRedirects: 0 });
  expect(feed.status()).toBe(307);
  expect(feed.headers().location).toBe(`/@${renamed}/rss`);

  await context.close();
  await visitor.close();
});

test('links under the bio: where else to find you, up to five', async ({ browser, people }) => {
  const person = await people.create('ac-linker');
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();

  // Managed like sections: each one saved as it's added or removed.
  await page.goto('/settings/blog');
  const links = page.locator('section').filter({ hasText: 'Shown under your About text' });
  const field = links.getByRole('textbox', { name: 'New link' });
  const add = links.getByRole('button', { name: 'Add', exact: true });
  await field.fill('not a link');
  await add.click();
  await expect(page.getByText("That doesn't look like a web address.")).toBeVisible();
  // Typed without its start, and with a share link's tail: both tidied.
  await field.fill('instagram.com/linker.walks');
  await add.click();
  await expect(
    links.getByRole('listitem').filter({ hasText: 'instagram.com/linker.walks' }),
  ).toBeVisible();
  await expect(field).toHaveValue('');
  await field.fill('https://www.linker.example/?ref=quire');
  await add.click();
  await expect(links.getByRole('listitem').filter({ hasText: /^linker\.example$/ })).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto(`/@${person.handle}`);
  const instagram = visitor.getByRole('link', { name: /^instagram\.com\/linker\.walks/ });
  await expect(instagram).toHaveAttribute('href', 'https://instagram.com/linker.walks');
  await expect(instagram).toHaveAttribute('target', '_blank');
  await expect(visitor.getByRole('link', { name: /^linker\.example/ })).toHaveAttribute(
    'href',
    'https://www.linker.example/?ref=quire',
  );

  await links.getByRole('button', { name: 'Remove linker.example' }).click();
  await expect(links.getByRole('listitem').filter({ hasText: /^linker\.example$/ })).toHaveCount(0);
  for (const n of [1, 2, 3, 4]) {
    await field.fill(`https://site${n}.example`);
    await add.click();
    await expect(field).toHaveValue('');
  }
  // Five: no room for more.
  await expect(field).toHaveCount(0);
  await page.screenshot({ path: process.env.SHOT ?? 'test-results/links.png', fullPage: true });

  await context.close();
  await visitor.close();
});

test('export your data as JSON', async ({ browser, people }) => {
  const person = await people.create('ac-exporter');
  await createPost(person, { title: 'In the export' });
  await createPost(person, { title: 'A draft in the export', status: 'draft' });
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();

  await page.goto('/settings/account');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download your data' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    new RegExp(`^quire-${person.handle}-\\d{4}-\\d{2}-\\d{2}\\.json$`),
  );
  const data = JSON.parse(await readFile((await download.path())!, 'utf8')) as {
    profile: { handle: string };
    posts: Array<{ title: string; status: string }>;
  };
  expect(data.profile.handle).toBe(person.handle);
  expect(data.posts.map((post) => post.title).sort()).toEqual([
    'A draft in the export',
    'In the export',
  ]);

  await context.close();
});

test('delete your account', async ({ browser, people }) => {
  const person = await people.create('ac-leaver');
  const post = await createPost(person, { title: 'Soon gone' });
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();

  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('alertdialog');
  const confirm = dialog.getByRole('button', { name: 'Delete account' });
  await dialog.getByRole('textbox').fill('not-my-handle');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(person.handle);
  await confirm.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Join' })).toBeVisible();
  // Its addresses say so for 30 days, while its handle rests; the feed tells readers it's gone.
  await page.goto(`/@${person.handle}/${post.slug}`);
  await expect(page.getByText('This account no longer exists.')).toBeVisible();
  await page.goto(`/@${person.handle}`);
  await expect(page.getByText('This account no longer exists.')).toBeVisible();
  expect((await page.request.get(`/@${person.handle}/rss`)).status()).toBe(410);
  const { data } = await admin().auth.admin.getUserById(person.id);
  expect(data.user).toBeNull();

  await context.close();
});

test('a new profile photo is framed before it’s used: dragged, zoomed, saved square', async ({
  browser,
  people,
}) => {
  const person = await people.create('ac-framer');
  const context = await browser.newContext();
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings/profile');
  // A wide photo, drawn in the page.
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 900;
    const draw = canvas.getContext('2d')!;
    draw.fillStyle = '#c0603a';
    draw.fillRect(0, 0, 1600, 900);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload photo' }).click();
  await (
    await chooser
  ).setFiles({ name: 'wide.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') });

  const dialog = page.getByRole('dialog', { name: 'Frame your photo' });
  // The whole photo shows; the circle over it is moved and sized.
  await dialog.getByRole('slider', { name: 'Zoom' }).focus();
  for (let step = 0; step < 40; step++) await page.keyboard.press('ArrowRight');
  await dialog.getByRole('group', { name: /The circle/ }).focus();
  await page.keyboard.press('ArrowLeft');
  await dialog.getByRole('button', { name: 'Use photo' }).click();
  await expect(dialog).toHaveCount(0);

  const photo = page.locator('button[aria-label="Upload photo"] img');
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([512, 512]);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(
      async () =>
        (await admin().from('profiles').select('avatar_url').eq('id', person.id).single()).data
          ?.avatar_url,
    )
    .toBeTruthy();
  await context.close();
});

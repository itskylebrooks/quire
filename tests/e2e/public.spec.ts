import { createPost, expect, test } from './support';

// What a signed-out visitor sees, and what stays out of their reach.

test('home, a post, its blog, RSS and topics work signed out', async ({ page, people }) => {
  const writer = await people.create('pub-writer');
  const post = await createPost(writer, { title: 'Lighthouses at dusk' });

  await page.goto('/?tab=trending');
  await expect(page.getByRole('link', { name: 'Trending' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.goto(`/@${writer.handle}/${post.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Lighthouses at dusk' })).toBeVisible();
  await expect(page.getByText(/min read/)).toBeVisible();

  await page.goto(`/@${writer.handle}`);
  await expect(page.getByRole('link', { name: 'Lighthouses at dusk' })).toBeVisible();

  const rss = await page.request.get(`/@${writer.handle}/rss`);
  expect(rss.headers()['content-type']).toContain('application/rss+xml');
  expect(await rss.text()).toContain('Lighthouses at dusk');

  await page.goto('/topics');
  await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible();
});

test('Friends posts and drafts stay out of every list, RSS and the sitemap', async ({
  page,
  people,
}) => {
  const writer = await people.create('pub-hider');
  const hidden = await createPost(writer, { title: 'Only by link', status: 'friends' });
  const draft = await createPost(writer, { title: 'Not ready', status: 'draft' });

  await page.goto(`/@${writer.handle}`);
  await expect(page.getByText('Only by link')).toHaveCount(0);
  await expect(page.getByText('Not ready')).toHaveCount(0);

  for (const path of [`/@${writer.handle}/rss`, '/sitemap.xml']) {
    const body = await (await page.request.get(path)).text();
    expect(body, path).not.toContain(hidden.slug);
    expect(body, path).not.toContain(draft.slug);
  }

  // Signed out, not even its address opens it.
  expect((await page.goto(`/@${writer.handle}/${hidden.slug}`))?.status()).toBe(404);
  const draftPage = await page.goto(`/@${writer.handle}/${draft.slug}`);
  expect(draftPage?.status()).toBe(404);
});

test('member-only pages turn signed-out visitors away', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)settings$/);
  await page.goto('/write');
  await expect(page).toHaveURL(/\/login/);
  expect((await page.goto('/moderation'))?.status()).toBe(404);
  expect((await page.request.get('/settings/export')).status()).toBe(401);
});

test('search is a popup: results while typing, Enter opens the first', async ({ page, people }) => {
  const writer = await people.create('pub-seeker');
  await createPost(writer, { title: 'Ferrymen of the old harbor' });
  await page.goto('/about');
  await page.getByRole('button', { name: 'Search' }).click();
  const box = page.getByRole('searchbox', { name: 'Search Quire' });
  await expect(box).toBeFocused();
  await box.fill('ferrymen');
  await expect(page.getByRole('option', { name: /Ferrymen of the old harbor/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /See all results/ })).toBeVisible();
  await box.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // ⌘K opens it anywhere; the old address still works for links.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('searchbox', { name: 'Search Quire' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.goto('/search?q=ferrymen');
  await expect(page.getByRole('link', { name: 'Ferrymen of the old harbor' })).toBeVisible();
});

test('sign-in links never send people to another site', async ({ page }) => {
  await page.goto('/auth/callback?error=access_denied&next=//evil.example');
  await expect(page).toHaveURL(/\/login\?error=oauth&next=%2F$/);
  await expect(page.getByText('That sign-in didn’t go through')).toBeVisible();
});

test('the theme is chosen in Settings and remembered', async ({ browser, people }) => {
  const person = await people.create('theme-picker');
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('radiogroup', { name: 'Theme' })).toHaveCount(0);
  await page.goto('/settings/appearance');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await context.close();
});

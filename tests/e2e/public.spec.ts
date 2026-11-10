import { OPERATOR, TERMS_VERSION } from '../../src/features/legal/operator';

import { ALL_FEATURES, admin, createPost, expect, test, testWith } from './support';

// What a signed-out visitor sees, and what stays out of their reach.

const withAll = testWith(...ALL_FEATURES);
/** When the Terms took effect, as the legal pages and the Terms bar show it in English. */
const effectiveDate = new Date(OPERATOR.effective).toLocaleDateString('en', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

withAll('home, a post, its blog, RSS and topics work signed out', async ({ page, people }) => {
  const writer = await people.create('pub-writer');
  const post = await createPost(writer, { title: 'Lighthouses at dusk' });

  // With Trending on, a visitor's home is the feed, Trending first.
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  const feeds = page.getByRole('navigation', { name: 'Feed' });
  await expect(feeds.locator('[aria-current=page]')).toHaveText('Trending');

  await page.goto(`/@${writer.handle}/${post.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Lighthouses at dusk' })).toBeVisible();
  await expect(page.getByText(/min read/)).toBeVisible();

  await page.goto(`/@${writer.handle}`);
  await expect(page.getByRole('link', { name: 'Lighthouses at dusk' })).toBeVisible();
  // Email is for accounts: a blog asks a signed-out visitor for no address.
  await expect(page.locator('input[type="email"]')).toHaveCount(0);

  const rss = await page.request.get(`/@${writer.handle}/rss`);
  expect(rss.headers()['content-type']).toContain('application/rss+xml');
  expect(await rss.text()).toContain('Lighthouses at dusk');

  // Topics are part of Explore; their old address leads there.
  await page.goto('/topics');
  await expect(page).toHaveURL(/\/explore#topics$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Explore' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Topics' })).toBeVisible();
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

withAll(
  'search is on Explore: results while typing, ⌘K from anywhere',
  async ({ page, people }) => {
    const writer = await people.create('pub-seeker');
    await createPost(writer, { title: 'Ferrymen of the old harbor' });
    // No search button in the header: ⌘K opens Explore, its field ready.
    await page.goto('/about');
    await expect(page.getByRole('link', { name: 'Search' })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page).toHaveURL(/\/explore$/);
    const box = page.getByRole('searchbox', { name: 'Search Quire' });
    await expect(box).toBeFocused();
    await box.fill('ferrymen');
    await expect(page).toHaveURL(/\/explore\?q=ferrymen$/);
    // Its own post (earlier runs may have left others of the same name).
    await expect(
      page
        .getByRole('link', { name: 'Ferrymen of the old harbor' })
        .and(page.locator(`[href^="/@${writer.handle}/"]`)),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Pages' }).click();
    await expect(page).toHaveURL(/\/explore\?q=ferrymen&tab=blogs$/);
    // The old address still works for links.
    await page.goto('/search?q=ferrymen');
    await expect(page).toHaveURL(/\/explore\?q=ferrymen$/);
    // Its own post (earlier runs may have left others of the same name).
    await expect(
      page
        .getByRole('link', { name: 'Ferrymen of the old harbor' })
        .and(page.locator(`[href^="/@${writer.handle}/"]`)),
    ).toBeVisible();
  },
);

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

test('Terms, Privacy and Content rules: open to all, linked from sign-in and About', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Terms' })).toBeVisible();
  // Linked to each other, final: the date they took effect, and no draft notice or blanks.
  const legal = page.getByRole('navigation', { name: 'Legal' });
  await legal.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
  await expect(page.getByText(`In effect from ${effectiveDate}`)).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('[');
  await legal.getByRole('link', { name: 'Content rules' }).click();
  await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();

  await page.goto('/about');
  await expect(
    page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Privacy' }),
  ).toHaveAttribute('href', '/privacy');
});

test('the Terms bar: after the Terms change, read them or accept them in one tap', async ({
  browser,
  people,
}) => {
  const person = await people.create('pub-terms');
  // As if they had accepted an earlier version.
  await admin().from('profiles').update({ terms_version: 'earlier' }).eq('id', person.id);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/');
  const bar = page.getByRole('status').filter({ hasText: 'We’ve updated the Terms' });
  await expect(bar).toContainText(`The new version applies from ${effectiveDate}.`);
  await expect(bar.getByRole('link', { name: 'Read the Terms' })).toHaveAttribute('href', '/terms');
  await bar.getByRole('button', { name: 'Accept the Terms' }).click();
  await expect(bar).toHaveCount(0);
  const { data } = await admin()
    .from('profiles')
    .select('terms_version')
    .eq('id', person.id)
    .single();
  expect(data!.terms_version).toBe(TERMS_VERSION);
  await context.close();
});

test('the Impressum: open to all, beside the other legal pages, with what is filled in', async ({
  page,
  browser,
  people,
}) => {
  // From the About page's footer.
  await page.goto('/about');
  await page
    .getByRole('navigation', { name: 'Legal' })
    .getByRole('link', { name: 'Impressum' })
    .click();
  await expect(page).toHaveURL(/\/impressum$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Impressum' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Information according to § 5 DDG' }),
  ).toBeVisible();
  // What features/legal/operator.ts has: the legal name with the public one, the email, the
  // contact form; what it lacks is left out, not shown as a blank.
  await expect(page.getByText('Kirill Bobrov (known as Kyle Brooks)').first()).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('[');
  await expect(page.getByRole('link', { name: 'official@kylebrooks.me' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'contact form' })).toHaveAttribute(
    'href',
    '/contact',
  );
  await expect(page.getByRole('heading', { name: /Digital Services Act/ })).toBeVisible();
  // No "in effect from" date: it isn't an agreement.
  await expect(page.getByText('In effect from')).toHaveCount(0);
  // Linked from the other legal pages, and listed for search engines.
  await page.goto('/terms');
  await expect(
    page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Impressum' }),
  ).toHaveAttribute('href', '/impressum');
  expect(await (await page.request.get('/sitemap.xml')).text()).toContain('/impressum</loc>');

  // From the menu's footer, signed in.
  const person = await people.create('pub-imprint');
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await people.signIn(context, person);
  const own = await context.newPage();
  await own.goto('/');
  await own
    .getByRole('navigation', { name: 'About Quire' })
    .getByRole('link', { name: 'Impressum' })
    .click();
  await expect(own).toHaveURL(/\/impressum$/);
  // On a phone, from the foot of Settings: the account pop-up only leads to About.
  await own.setViewportSize({ width: 390, height: 844 });
  await own.goto('/settings');
  await own
    .getByRole('navigation', { name: 'About Quire' })
    .getByRole('link', { name: 'Impressum' })
    .click();
  await expect(own).toHaveURL(/\/impressum$/);
  await context.close();
});

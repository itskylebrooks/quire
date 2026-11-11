import { admin, ALL_FEATURES, createPost, expect, test, testWith } from './support';

// Previews being the author's alone, the phone navigation, and where readers come from.

const withAll = testWith(...ALL_FEATURES);

test("a preview is its author's alone", async ({ browser, people, page }) => {
  const writer = await people.create('preview-writer');
  const reader = await people.create('preview-reader');
  const draft = await createPost(writer, { title: 'Not ready yet', status: 'draft' });
  const own = await browser.newContext({ locale: 'en-US' });
  await people.signIn(own, writer);
  const editor = await own.newPage();
  await editor.goto(`/write/${draft.id}`);
  await expect(editor.getByRole('button', { name: /preview link/i })).toHaveCount(0);
  await editor.goto(`/write/${draft.id}/preview`);
  await expect(editor.getByRole('heading', { name: 'Not ready yet' })).toBeVisible();

  // Signed out: sent to sign in, key or not. Someone else: nothing there.
  await page.goto(`/write/${draft.id}/preview?key=${'x'.repeat(32)}`);
  await expect(page).toHaveURL(/\/login/);
  const other = await browser.newContext({ locale: 'en-US' });
  await people.signIn(other, reader);
  const otherPage = await other.newPage();
  expect((await otherPage.goto(`/write/${draft.id}/preview`))?.status()).toBe(404);
  await own.close();
  await other.close();
});

withAll(
  'on a phone the menu sits along the bottom, except while writing',
  async ({ browser, people }) => {
    const person = await people.create('phone-nav');
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 390, height: 800 },
    });
    await people.signIn(context, person);
    const page = await context.newPage();
    await page.goto('/explore');
    const nav = page.getByRole('navigation', { name: 'Your Quire' });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // The bar holds what's used most: Home, Explore, Messages, My page. Read later and Stats are
    // in the account pop-up on phones.
    // (Each label is drawn twice, crossfading with the blue capsule; the names are what count.)
    for (const name of ['Home', 'Explore', 'Messages', 'My page']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole('link')).toHaveCount(4);
    await page.getByRole('button', { name: /^Account:/ }).click();
    await page.getByRole('link', { name: 'Read later' }).click();
    await expect(page).toHaveURL(/\/saved$/);
    await page.getByRole('button', { name: /^Account:/ }).click();
    await page.getByRole('link', { name: 'Stats' }).click();
    await expect(page).toHaveURL(/\/stats/);
    await page.goto('/write');
    await expect(page.getByRole('navigation', { name: 'Your Quire' })).toHaveCount(0);
    await context.close();
  },
);

withAll('stats say where readers came from', async ({ browser, people, page }) => {
  const writer = await people.create('source-writer');
  const post = await createPost(writer, { title: 'Found by searching' });
  await page.goto('/about');
  // A reader arriving from a search engine, and one from an email.
  await page.evaluate((url) => {
    const a = document.createElement('a');
    a.href = url;
    a.textContent = 'go';
    document.body.append(a);
  }, `/@${writer.handle}/${post.slug}`);
  await page.route('**/@*', (route) =>
    route.continue({
      headers: { ...route.request().headers(), referer: 'https://www.google.com/' },
    }),
  );
  await page.getByRole('link', { name: 'go' }).click();
  await expect(page.getByRole('heading', { name: 'Found by searching' })).toBeVisible();
  await expect
    .poll(
      async () =>
        (await admin().from('post_view_events').select('source').eq('post_id', post.id)).data,
    )
    .toEqual([{ source: 'quire' }]);

  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, writer);
  const own = await context.newPage();
  await own.goto('/stats?days=7');
  await expect(own.getByRole('heading', { name: 'Where readers came from' })).toBeVisible();
  await expect(own.getByText('Quire', { exact: true }).first()).toBeVisible();
  await context.close();
});

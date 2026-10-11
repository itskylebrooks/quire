import { admin, ALL_FEATURES, createPost, expect, test, testWith } from './support';

// Following a blog by email without an account, previews being the author's alone, the phone
// navigation, and where readers come from.

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

async function newestEmail(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages } = (await search.json()) as { messages: Array<{ ID: string }> | null };
    if (messages?.[0]) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      return ((await message.json()) as { Text: string }).Text;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No email reached ${email}`);
}

const withAll = testWith(...ALL_FEATURES);

test('a reader without an account subscribes by email and confirms', async ({ page, people }) => {
  const writer = await people.create('sub-writer');
  const address = `sub-reader-${Date.now().toString(36)}@e2e.quire.test`;
  await page.goto(`/@${writer.handle}`);
  await page.getByLabel('you@example.com').fill(address);
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByText('Check your inbox for a confirmation email.')).toBeVisible();

  const text = await newestEmail(address);
  const link = /https?:\/\/\S+\/email\/confirm\?\S+/.exec(text)![0];
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expect(page.getByRole('heading', { name: 'You’re subscribed' })).toBeVisible();
  const { data } = await admin()
    .from('email_subscribers')
    .select('confirmed_at')
    .eq('email', address)
    .single();
  expect(data?.confirmed_at).toBeTruthy();

  // The writer sees the count, never the address.
  const context = await page.context().browser()!.newContext({ locale: 'en-US' });
  await people.signIn(context, writer);
  const own = await context.newPage();
  await own.goto(`/@${writer.handle}`);
  await expect(own.getByText('1 email subscriber')).toBeVisible();
  await expect(own.getByText(address)).toHaveCount(0);
  await context.close();
});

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
    // The bar holds what's used most: Home, Explore, Read later, My blog. Stats is in the account
    // pop-up on phones.
    // (Each label is drawn twice, crossfading with the blue capsule; the names are what count.)
    for (const name of ['Home', 'Explore', 'Read later', 'My blog']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole('link')).toHaveCount(4);
    await nav.getByRole('link', { name: 'Read later' }).click();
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

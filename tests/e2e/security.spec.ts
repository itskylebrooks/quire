import { admin, createPost, expect, test } from './support';

// Crossing between accounts through the interface: never someone else's editor, drafts or
// private pages; a Friends post's conversation only for the writer's friends.

test("nobody opens someone else's editor or drafts", async ({ browser, people }) => {
  const writer = await people.create('se-writer');
  const intruder = await people.create('se-intruder');
  const draft = await createPost(writer, { title: 'Private draft', status: 'draft' });

  const context = await browser.newContext();
  await people.signIn(context, intruder);
  const page = await context.newPage();
  expect((await page.goto(`/write/${draft.id}`))?.status()).toBe(404);
  expect((await page.goto(`/@${writer.handle}/${draft.slug}`))?.status()).toBe(404);
  expect((await page.goto(`/@${writer.handle}/my/drafts`))?.status()).toBe(404);
  await context.close();
});

test("a Friends post's comments are for friends only", async ({ browser, people }) => {
  const writer = await people.create('se-host');
  const guest = await people.create('se-guest');
  const hidden = await createPost(writer, { title: 'For the group', status: 'friends' });
  await admin().from('friends').insert({ owner_id: writer.id, friend_id: guest.id });
  await admin()
    .from('comments')
    .insert({ post_id: hidden.id, author_id: guest.id, body: 'See you on Friday' });

  // A friend reads the conversation.
  const friendContext = await browser.newContext();
  await people.signIn(friendContext, guest);
  const friend = await friendContext.newPage();
  await friend.goto(`/@${writer.handle}/${hidden.slug}`);
  await expect(friend.getByText('See you on Friday')).toBeVisible();
  await friendContext.close();

  // Anyone else gets nothing: not the page, not the comments through the public API.
  const visitor = await browser.newPage();
  expect((await visitor.goto(`/@${writer.handle}/${hidden.slug}`))?.status()).toBe(404);
  const rest = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/comments?select=body&post_id=eq.${hidden.id}`;
  const response = await visitor.request.get(rest, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  });
  expect(await response.json()).toEqual([]);
  await visitor.close();
});

test('the export only ever contains your own data', async ({ browser, people }) => {
  const person = await people.create('se-exporter');
  const other = await people.create('se-other');
  await createPost(other, { title: "Someone else's words" });
  const context = await browser.newContext();
  await people.signIn(context, person);
  const response = await context.request.get('/settings/export');
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text).toContain(person.handle);
  expect(text).not.toContain(other.handle);
  expect(text).not.toContain("Someone else's words");
  await context.close();
});

test('every page sends the security headers', async ({ request }) => {
  for (const path of ['/', '/about', '/login', '/explore', '/manifest.webmanifest']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['strict-transport-security'], path).toContain('max-age=');
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy'], path).toContain("object-src 'none'");
    expect(headers['content-security-policy'], path).toMatch(
      /script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/,
    );
    expect(headers['x-powered-by'], path).toBeUndefined();
  }
});

test('the content security policy lets Quire’s own pages run without violations', async ({
  browser,
  people,
}) => {
  const person = await people.create('csp-check');
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, person);
  const page = await context.newPage();
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|CSP/.test(message.text())) violations.push(message.text());
  });
  for (const path of ['/', '/settings', '/write', '/@mira/river-stairs']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  // The embedded player on the sample post is allowed by frame-src; everything else is ours.
  expect(violations).toEqual([]);
  await context.close();
});

test('without a Sentry key, nothing is reported anywhere', async ({ page }) => {
  const reports: string[] = [];
  page.on('request', (request) => {
    if (/\/monitoring|sentry\.io|ingest\./.test(request.url())) reports.push(request.url());
  });
  await page.goto('/');
  await page.goto('/about');
  // A browser error that would be reported if Sentry were on.
  await page.evaluate(() =>
    setTimeout(() => {
      throw new Error('test error');
    }, 0),
  );
  await page.waitForTimeout(1000);
  expect(reports).toEqual([]);
});

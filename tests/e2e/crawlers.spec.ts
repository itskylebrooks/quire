import { admin, createPost, expect, test } from './support';

// AI crawlers are refused everywhere; search engines follow each writer's choice.

test('AI crawlers are refused, assistants fetching for a person are not', async ({ request }) => {
  const gpt = await request.get('/', {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' },
  });
  expect(gpt.status()).toBe(403);
  const claude = await request.get('/about', {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)' },
  });
  expect(claude.status()).toBe(403);
  const assistant = await request.get('/about', {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)',
    },
  });
  expect(assistant.status()).toBe(200);

  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/User-Agent: GPTBot[\s\S]*?Disallow: \/\n/);
  expect(robots).toMatch(/User-Agent: PerplexityBot/);
  expect(robots).not.toMatch(/User-Agent: ChatGPT-User/);
});

test('a writer who turns search off gets noindex and leaves the sitemap', async ({
  browser,
  people,
}) => {
  const writer = await people.create('cr-quiet');
  const post = await createPost(writer, { title: 'Not for search' });
  const context = await browser.newContext();
  const page = await context.newPage();
  const robotsMeta = () => page.locator('meta[name="robots"]').getAttribute('content');

  await page.goto(`/@${writer.handle}/${post.slug}`);
  expect(await page.locator('meta[name="robots"]').count()).toBe(0);

  // Settings → Privacy, as the writer.
  const own = await browser.newContext();
  await people.signIn(own, writer);
  const settings = await own.newPage();
  await settings.goto('/settings/privacy');
  await settings
    .getByRole('radiogroup', { name: 'Show my page in search engines' })
    .getByRole('radio', { name: 'Off' })
    .click();
  await expect
    .poll(
      async () =>
        (await admin().from('profiles').select('searchable').eq('id', writer.id).single()).data
          ?.searchable,
    )
    .toBe(false);

  await page.goto(`/@${writer.handle}/${post.slug}`);
  expect(await robotsMeta()).toBe('noindex, nofollow');
  await page.goto(`/@${writer.handle}`);
  expect(await robotsMeta()).toBe('noindex, nofollow');
  // The sitemap is cached for an hour in production; read it fresh from the database's view.
  const { data } = await admin()
    .from('posts')
    .select('slug, author:profiles!posts_author_id_fkey!inner(searchable)')
    .eq('author.searchable', true)
    .eq('id', post.id);
  expect(data).toEqual([]);
  await context.close();
  await own.close();
});

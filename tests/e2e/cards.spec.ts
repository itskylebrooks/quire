import { admin, createPost, expect, test } from './support';

// Cards show what there is (no zeros), never reading time, and views only to the author.

test('counts appear only when there are any; views are the author’s alone', async ({
  browser,
  people,
}) => {
  const writer = await people.create('cd-writer');
  const reader = await people.create('cd-reader');
  const quiet = await createPost(writer, { title: 'Nobody yet' });
  const talked = await createPost(writer, { title: 'Talked about' });
  const db = admin();
  await db.from('posts').update({ view_count: 12 }).in('id', [quiet.id, talked.id]);
  await db.from('comments').insert({ post_id: talked.id, author_id: reader.id, body: 'Nice.' });

  const readerContext = await browser.newContext();
  await people.signIn(readerContext, reader);
  const page = await readerContext.newPage();
  await page.goto(`/@${writer.handle}`);
  const quietCard = page.locator('article', { hasText: 'Nobody yet' });
  const talkedCard = page.locator('article', { hasText: 'Talked about' });
  await expect(quietCard).toBeVisible();
  await expect(quietCard.getByLabel(/comment|reaction|view/i)).toHaveCount(0);
  await expect(quietCard.getByText(/min read/)).toHaveCount(0);
  // A short post is read whole on its card.
  await expect(quietCard).toContainText('Hello there, reader. This is a test.');
  await expect(talkedCard.getByLabel('1 comment')).toBeVisible();
  await expect(talkedCard.getByLabel(/reaction|view/i)).toHaveCount(0);

  // The post page: reading time at the top, no views for a reader.
  await page.goto(`/@${writer.handle}/${talked.slug}`);
  await expect(page.getByText(/1 min read/)).toBeVisible();
  await expect(page.getByText(/\d+ views?/)).toHaveCount(0);
  // Nor anywhere in what the page sent.
  expect(await page.content()).not.toContain('"viewCount":12');

  const writerContext = await browser.newContext();
  await people.signIn(writerContext, writer);
  const own = await writerContext.newPage();
  await own.goto(`/@${writer.handle}/${talked.slug}`);
  // (The reader's visit counted: 13 now.)
  await expect(own.getByText(/1[23] views/)).toBeVisible();
  await own.goto(`/@${writer.handle}`);
  await expect(
    own.locator('article', { hasText: 'Nobody yet' }).getByLabel('12 views'),
  ).toBeVisible();
  await readerContext.close();
  await writerContext.close();
});

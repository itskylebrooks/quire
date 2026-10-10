import { zipSync } from 'fflate';

import { admin, expect, test } from './support';

// Importing: a page of its own, step by step, from an export file read in the browser.

const encode = (text: string) => new TextEncoder().encode(text);

/** A Substack export as Substack makes it: posts.csv and a body per post. */
function substackExport() {
  const csv = [
    'post_id,post_date,is_published,email_sent_at,inbox_sent_at,type,audience,title,subtitle,podcast_url',
    '201.harbour-notes,2024-03-02T10:00:00.000Z,true,,,newsletter,everyone,Harbour notes,,',
    '202.bridges,2024-02-01T10:00:00.000Z,true,,,newsletter,everyone,Seven bridges,,',
    '203.unfinished,,false,,,newsletter,everyone,Unfinished,,',
  ].join('\n');
  return Buffer.from(
    zipSync({
      'posts.csv': encode(csv),
      'posts/201.harbour-notes.html': encode(
        '<p>The boats come in at six.</p><p class="button-wrapper"><a href="https://x.substack.com/subscribe"><span>Subscribe now</span></a></p>',
      ),
      'posts/202.bridges.html': encode('<h2>The first</h2><p>Stone, and older than the town.</p>'),
      'posts/203.unfinished.html': encode('<p>Half a thought.</p>'),
    }),
  );
}

test('import from Substack: platform, file, choose, then drafts', async ({ browser, people }) => {
  const writer = await people.create('im-writer');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();

  // Settings leads to the page.
  await page.goto('/settings/blog');
  await page.getByRole('link', { name: 'Import posts' }).click();
  await expect(page).toHaveURL(/\/import$/);

  // 1. Where the posts are, and what will happen to them.
  await expect(page.getByRole('heading', { name: 'Where are your posts now?' })).toBeFocused();
  await expect(page.getByText('Nothing is published or emailed')).toBeVisible();
  await page.getByRole('button', { name: /^Substack/ }).click();

  // 2. How to get the export, then the file. Something else is refused, kindly.
  await expect(
    page.getByRole('heading', { name: 'Download your posts from Substack' }),
  ).toBeVisible();
  await expect(page.getByText('Under Import / Export, choose New export.')).toBeVisible();
  const file = page.locator('input[type=file]');
  await file.setInputFiles({
    name: 'notes.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('nope'),
  });
  await expect(page.getByText(/doesn’t look like a Substack export/)).toBeVisible();
  await file.setInputFiles({
    name: 'export.zip',
    mimeType: 'application/zip',
    buffer: substackExport(),
  });

  // 3. What's in it: published posts chosen, the draft there to add.
  await expect(page.getByRole('heading', { name: 'Choose what to bring over' })).toBeVisible();
  await expect(page.getByText('Found 3 posts, 1 of them a draft.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Harbour notes/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Seven bridges/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Unfinished/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /Seven bridges/ }).uncheck();
  await page.getByRole('button', { name: 'Import 1 post as a draft' }).click();

  // 4. Progress, a line per post, and where they went.
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('1 draft is ready. Nothing was published.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Harbour notes' })).toBeVisible();

  const { data: posts } = await admin()
    .from('posts')
    .select('title, status, imported_from, content')
    .eq('author_id', writer.id);
  expect(posts).toHaveLength(1);
  expect(posts![0]).toMatchObject({
    title: 'Harbour notes',
    status: 'draft',
    imported_from: 'substack:201.harbour-notes',
  });
  expect(JSON.stringify(posts![0].content)).toContain('The boats come in at six.');
  expect(JSON.stringify(posts![0].content)).not.toContain('Subscribe');

  // The same file again: what's here already can't be chosen twice.
  await page.getByRole('button', { name: 'Import more' }).click();
  await page.getByRole('button', { name: /^Substack/ }).click();
  await file.setInputFiles({
    name: 'export.zip',
    mimeType: 'application/zip',
    buffer: substackExport(),
  });
  const done = page.getByRole('checkbox', { name: /Harbour notes/ });
  await expect(done).toBeDisabled();
  await expect(page.getByText('Already imported')).toBeVisible();
  await page.getByRole('link', { name: 'Open drafts' }).waitFor({ state: 'detached' });

  await context.close();
});

test('the import page is for members', async ({ page }) => {
  await page.goto('/import');
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)import$/);
});

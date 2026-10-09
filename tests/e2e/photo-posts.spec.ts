import type { Page } from '@playwright/test';

import { expect, test } from './support';

// Photo posts: started from the camera, and photo posts for good. A title, photos and words before
// they go out.

/** A JPEG drawn in the page, so the test needs no image files. */
async function photo(page: Page, name: string, width: number, height: number, color: string) {
  const base64 = await page.evaluate(
    ({ width, height, color }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL('image/jpeg', 0.8).split(',')[1]!;
    },
    { width, height, color },
  );
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
}

async function addPhotos(page: Page, button: string, files: Parameters<typeof photo>[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(await Promise.all(files.map((args) => photo(...args))));
}

test('a photo post is a carousel you read in the feed', async ({ browser, people }) => {
  const writer = await people.create('ph-writer');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();

  // Two doors: the pen for writing, the camera for photos. The camera asks for the photos first,
  // then opens the new photo post with them.
  await page.goto('/');
  await addPhotos(page, 'New photo post', [
    [page, 'boats.jpg', 1600, 1000, '#c0603a'],
    [page, 'gulls.jpg', 900, 1200, '#3a6cc0'],
  ]);
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Photo 1 of 2', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Title' }).fill('Morning at the harbour');
  // Formatting for the words, no image button: the photos are above.
  await expect(page.getByRole('button', { name: 'Bold' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Insert an image' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add alt text' }).click();
  await page.getByRole('textbox', { name: 'Alt text for photo 1' }).fill('A red fishing boat');
  // The post's text is the photos' description.
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Cold and bright.');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Boats in, gulls after.');
  // A description is text: the / menu offers lists, nothing else (photos go up top).
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  // Bold shows in the description (here, all of it).
  await page.keyboard.press('Shift+Home');
  await page.getByRole('button', { name: 'Bold' }).click();
  await expect(page.locator('.ProseMirror strong').last()).toContainText('Boats in, gulls after.');
  await page.keyboard.press('End');

  // Reorder with the arrows: the gulls go first...
  const order = page.getByRole('list', { name: 'Order of the photos' });
  await order.getByRole('button', { name: 'Photo 2 of 2' }).click();
  await page.getByRole('button', { name: 'Move left' }).click();
  await expect(page.getByText('Photo 1 of 2', { exact: true })).toBeVisible();
  // ...and by dragging, the boat comes back to the front.
  await order.getByRole('listitem').nth(1).dragTo(order.getByRole('listitem').nth(0));
  await expect(order.getByRole('button', { name: 'Photo 1 of 2' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByRole('img', { name: 'A red fishing boat' })).toBeVisible();
  await expect(page.getByText('Draft saved')).toBeVisible();

  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/[A-Za-z0-9_-]+$`));
  const postUrl = page.url();

  // In the feed (here, the blog): title, the photos to swipe, the description, all on the card.
  await page.goto(`/@${writer.handle}`);
  const card = page.locator('article', { hasText: 'Morning at the harbour' });
  const carousel = card.getByRole('region', { name: 'Morning at the harbour' });
  // How many photos: the carousel's counter says it (cards carry no reading time or counts).
  await expect(card.getByText('Boats in, gulls after.')).toBeVisible();
  await expect(card.locator('strong', { hasText: 'Boats in, gulls after.' })).toBeVisible();
  await expect(carousel.getByText('1/2')).toBeVisible();
  const first = carousel.getByRole('img', { name: 'A red fishing boat' });
  await expect
    .poll(() => first.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(first).toHaveAttribute(
    'srcset',
    /-640w\.jpg 640w, .*-1280w\.jpg 1280w, .*\.jpg 1600w$/,
  );
  await carousel.getByRole('button', { name: 'Next photo' }).click();
  await expect(carousel.getByText('2/2')).toBeVisible();
  // Swiping stayed on the blog.
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}$`));

  // A tap on a photo opens it whole; Escape closes it.
  await carousel.getByRole('button', { name: 'Open photo 2 of 2' }).click();
  const viewer = page.getByRole('dialog', { name: 'Photo' });
  await expect(viewer.getByText('Photo 2 of 2')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(viewer.getByText('Photo 1 of 2')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);

  // The title opens the post: the same carousel, larger, and the description.
  await card.getByRole('link', { name: 'Morning at the harbour' }).click();
  await expect(page).toHaveURL(postUrl);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Morning at the harbour' }),
  ).toBeVisible();
  const big = page.getByRole('region', { name: 'Morning at the harbour' });
  await expect(big.getByRole('button', { name: /Open photo/ })).toHaveCount(2);
  await expect(page.getByText('Boats in, gulls after.')).toBeVisible();
  const [photoWidth, textWidth] = await Promise.all([
    big.evaluate((el) => el.getBoundingClientRect().width),
    // The description's paragraph (its bold words alone are only as wide as they are).
    page
      .getByRole('paragraph')
      .filter({ hasText: 'Cold and bright.' })
      .evaluate((el) => el.getBoundingClientRect().width),
  ]);
  // The photos keep to the post's column, like the text.
  expect(Math.abs(photoWidth - textWidth)).toBeLessThan(2);
  await context.close();
});

test('a photo post needs photos and words before it goes out; HEIC gets a clear message', async ({
  browser,
  people,
}) => {
  const writer = await people.create('ph-empty');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();
  await page.goto('/write/photos');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await page.getByRole('textbox', { name: 'Title' }).fill('Nothing yet');
  await expect(page.getByText('Draft saved')).toBeVisible();

  // No photos: not yet. And in the drafts it's marked as a photo post.
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(page.getByRole('dialog').getByText('Add photos first.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto(`/@${writer.handle}/my/drafts`);
  await expect(
    page.locator('article', { hasText: 'Nothing yet' }).getByTitle('Photo post'),
  ).toBeVisible();
  await page
    .locator('article', { hasText: 'Nothing yet' })
    .getByRole('link', { name: 'Nothing yet' })
    .click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);

  // Chromium can't read HEIC: say what to do instead of failing quietly.
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photos' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'IMG_0001.HEIC',
    mimeType: 'image/heic',
    buffer: Buffer.from('not really a photo'),
  });
  await expect(
    page.getByText('This browser can’t read HEIC photos.', { exact: false }),
  ).toBeVisible();

  // A photo, but no words about it: not yet.
  await addPhotos(page, 'Add photos', [[page, 'quiet.jpg', 800, 600, '#777777']]);
  await expect(page.getByText('Photo 1 of 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Draft saved')).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(
    page.getByRole('dialog').getByText('Add a few words about the photos first.'),
  ).toBeVisible();
  await context.close();
});

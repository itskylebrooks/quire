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
  const order = page.getByRole('list', { name: 'Order of the photos' });
  await expect(order.getByRole('button', { name: 'Photo 1 of 2' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  // The composer shows the reader's frame: the first photo's shape (here 16:10), whichever photo
  // is chosen, so moving between them doesn't change its height.
  const frame = page.getByRole('region', { name: 'Photos' }).locator('[style*="aspect-ratio"]');
  const frameHeight = () => frame.first().evaluate((el) => el.getBoundingClientRect().height);
  const firstHeight = await frameHeight();
  await order.getByRole('button', { name: 'Photo 2 of 2' }).click();
  expect(Math.abs((await frameHeight()) - firstHeight)).toBeLessThan(1);
  await order.getByRole('button', { name: 'Photo 1 of 2' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Morning at the harbour');
  // Formatting for the words, no image button: the photos are above.
  await expect(page.getByRole('button', { name: 'Bold' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Insert an image' })).toHaveCount(0);
  // The post's text is the photos' description.
  await page.locator('.ProseMirror').click();
  // Words are optional: nothing counts them or asks for more.
  await page.keyboard.type('Cold and bright.');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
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

  // Reorder with the arrows on the photo: the gulls go first...
  await order.getByRole('button', { name: 'Photo 2 of 2' }).click();
  await page.getByRole('button', { name: 'Move left' }).click();
  await expect(order.getByRole('button', { name: 'Photo 1 of 2' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  // ...and by dragging, the boat comes back to the front.
  await order.getByRole('listitem').nth(1).dragTo(order.getByRole('listitem').nth(0));
  await expect(order.getByRole('button', { name: 'Photo 1 of 2' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByText('Draft saved')).toBeVisible();
  // Nothing about alt text on the photo: it's the last thing in the publish panel, folded away.
  await expect(page.getByRole('textbox', { name: 'Alt text for photo 1' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Publish' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'Alt text' }).click();
  await panel.getByRole('textbox', { name: 'Alt text for photo 1' }).fill('A red fishing boat');
  await panel.getByRole('button', { name: 'Publish now' }).click();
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
  // Drawn in Display P3 where the browser can, and the file says so (its color profile), so a
  // phone's deepest colors aren't flattened to sRGB on the way up.
  const bytes = await page.request.get(await first.evaluate((el) => (el as HTMLImageElement).src));
  expect((await bytes.body()).toString('latin1')).toContain('ICC_PROFILE');
  await carousel.getByRole('button', { name: 'Next photo' }).click();
  await expect(carousel.getByText('2/2')).toBeVisible();
  // Swiping stayed on the blog.
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}$`));

  // A tap on a photo opens nothing: the photos are already whole.
  await carousel.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}$`));

  // The title opens the post: the same carousel, larger, and the description.
  await card.getByRole('link', { name: 'Morning at the harbour' }).click();
  await expect(page).toHaveURL(postUrl);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Morning at the harbour' }),
  ).toBeVisible();
  const big = page.getByRole('region', { name: 'Morning at the harbour' });
  // Both photos (the second has no alt text, so it isn't announced as an image).
  await expect(big.locator('img')).toHaveCount(2);
  await expect(page.getByText('Boats in, gulls after.')).toBeVisible();
  const [photo, text] = await Promise.all([
    big.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    // The description's paragraph (its bold words alone are only as wide as they are).
    page
      .getByRole('paragraph')
      .filter({ hasText: 'Cold and bright.' })
      .evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
  ]);
  // The photos keep to the post's column, like the text: as wide, or narrower and centered when
  // the screen is too short for the first photo's shape at full width.
  expect(photo.width).toBeLessThan(text.width + 1);
  expect(Math.abs(photo.left - text.left - (text.right - photo.right))).toBeLessThan(2);

  // A friend likes it from the feed with a double tap on the photo: a like, never a heart, and a
  // second double tap doesn't take it back.
  const reader = await people.create('ph-reader');
  const readerContext = await browser.newContext();
  await people.signIn(readerContext, reader);
  const feed = await readerContext.newPage();
  await feed.goto(`/@${writer.handle}`);
  const readerCard = feed.locator('article', { hasText: 'Morning at the harbour' });
  const readerPhotos = readerCard.getByRole('region', { name: 'Morning at the harbour' });
  await readerPhotos.dblclick();
  const like = readerCard.getByRole('button', { name: 'Like 1' });
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(readerCard.getByRole('button', { name: 'Love 0' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await readerPhotos.dblclick();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  // Stored, and the same on the post page.
  await feed.goto(postUrl);
  await expect(feed.getByRole('button', { name: 'Like 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await readerContext.close();
  await context.close();
});

test('a photo post needs a title and photos, words are optional; HEIC gets a clear message', async ({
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

  // A photo and a title, no words under it: that's enough to go out.
  await addPhotos(page, 'Add photos', [[page, 'quiet.jpg', 800, 600, '#777777']]);
  await expect(page.getByRole('button', { name: 'Photo 1 of 1' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByText('Draft saved')).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/[A-Za-z0-9_-]+$`));
  await expect(page.getByRole('heading', { name: 'Nothing yet', level: 1 })).toBeVisible();
  await context.close();
});

test('an upload that never gets through stops, says so, and leaves the photo out', async ({
  browser,
  people,
}) => {
  test.setTimeout(90_000);
  const writer = await people.create('ph-stuck');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();
  // Storage takes the request and never answers, like a connection that drops halfway.
  await page.route('**/storage/v1/object/images/**', () => {});
  await page.goto('/write/photos');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await addPhotos(page, 'Add photos', [[page, 'stuck.jpg', 400, 300, '#7a9e7e']]);
  // The preview shows (blurred) while it tries, then gives up in about 20 seconds.
  await expect(page.getByRole('button', { name: 'Photo 1 of 1' })).toBeVisible();
  await expect(
    page.getByText('The upload took too long. Check your connection and try again.'),
  ).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Photo 1 of 1' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add photos' })).toBeVisible();
  await context.close();
});

test('a post can crop its photos to one shape, each placed by dragging; they load over a preview', async ({
  browser,
  people,
}) => {
  const writer = await people.create('ph-frame');
  const context = await browser.newContext();
  await people.signIn(context, writer);
  const page = await context.newPage();
  await page.goto('/write/photos');
  await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
  await page.getByRole('textbox', { name: 'Title' }).fill('Square harbour');
  await addPhotos(page, 'Add photos', [
    [page, 'wide.jpg', 1500, 1000, '#c0603a'],
    [page, 'tall.jpg', 900, 1600, '#3a6cc0'],
  ]);
  const order = page.getByRole('list', { name: 'Order of the photos' });
  await expect(order.getByRole('button', { name: 'Photo 2 of 2' })).not.toHaveAttribute(
    'aria-busy',
    'true',
  );
  const frame = page.getByRole('region', { name: 'Photos' }).locator('[style*="aspect-ratio"]');
  const shape = async () =>
    frame.first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.width / box.height;
    });
  // The first photo's shape to start with; square once chosen, every photo filling it.
  expect(await shape()).toBeCloseTo(1.5, 1);
  const frames = page.getByRole('radiogroup', { name: 'Frame' });
  await frames.getByRole('radio', { name: '1:1' }).click();
  await expect(frames.getByRole('radio', { name: '1:1' })).toHaveAttribute('aria-checked', 'true');
  expect(await shape()).toBeCloseTo(1, 1);

  // Choose what shows: swiping stops, and dragging the photo moves it in the frame.
  await page.getByRole('button', { name: 'Choose what shows' }).click();
  const surface = page.getByRole('application', { name: 'Drag the photo' });
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Draft saved')).toBeVisible();

  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish now' }).click();
  await expect(page).toHaveURL(new RegExp(`/@${writer.handle}/[A-Za-z0-9_-]+$`));

  // Readers get the same square, the first photo moved to its left edge, the second centered.
  const carousel = page.getByRole('region', { name: 'Square harbour' });
  const ratio = await carousel.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width / r.height;
  });
  expect(ratio).toBeCloseTo(1, 1);
  const images = carousel.locator('img');
  await expect(images.nth(0)).toHaveCSS('object-fit', 'cover');
  await expect(images.nth(0)).toHaveCSS('object-position', '0% 50%');
  await expect(images.nth(1)).toHaveCSS('object-position', '50% 50%');
  // Each photo has a few of its pixels stored, painted blurred in its place until it loads.
  await expect(carousel.locator('[style*="data:image/png;base64,"]')).toHaveCount(2);
  // The preview is drawn larger than its photo, but the row still scrolls only sideways, and
  // only as far as its photos: it used to drag past them in every direction.
  const extent = await carousel.locator(':scope > div').evaluate((el) => ({
    over: el.scrollWidth - el.clientWidth * 2,
    down: el.scrollHeight - el.clientHeight,
  }));
  // (Within a pixel: widths are rounded.)
  expect(Math.abs(extent.over)).toBeLessThanOrEqual(1);
  expect(extent.down).toBeLessThanOrEqual(1);
  await context.close();
});

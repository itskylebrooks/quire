import type { Locator } from '@playwright/test';

import { admin, ALL_FEATURES, createPost, expect, test, testWith } from './support';

// Every animated surface: it animates in, stays mounted while animating out, and under
// "reduce motion" only fades. The CSS lives in globals.css (the motion-* classes).

/** The element animates: a transition or an animation with a real duration. */
async function expectAnimated(locator: Locator) {
  const durations = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.transitionDuration, style.animationDuration];
  });
  expect(
    durations.some((d) => d.split(',').some((part) => parseFloat(part) > 0)),
    durations.join(),
  ).toBe(true);
}

/** Opens and closes a surface that uses usePresence (data-state) and checks both directions. */
async function expectPresence(
  surface: Locator,
  open: () => Promise<void>,
  close: () => Promise<void>,
) {
  await open();
  await expect(surface).toHaveAttribute('data-state', 'open');
  await expectAnimated(surface);
  await expect.poll(() => surface.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  await close();
  // Still there, fading out, before it unmounts.
  await expect(surface).toHaveAttribute('data-state', 'closed');
  await expect(surface).toHaveCount(0);
}

// Explore, Stats and the feed's tabs are among the surfaces.
const withAll = testWith(...ALL_FEATURES);

withAll(
  'header panels, dropdowns, dialogs and reveals animate in and out',
  async ({ browser, people }) => {
    const writer = await people.create('motion-writer');
    const reader = await people.create('motion-reader');
    const post = await createPost(writer, { title: 'Moving parts' });
    await admin()
      .from('comments')
      .insert({ post_id: post.id, author_id: writer.id, body: 'First.' });
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 1280, height: 900 },
    });
    await people.signIn(context, reader);
    const page = await context.newPage();

    // Header panels rise over a dimmed page.
    await page.goto('/explore');
    const bell = page.getByRole('button', { name: /^Notifications/ });
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expectPresence(
      panel,
      () => bell.click(),
      () => page.keyboard.press('Escape'),
    );
    const account = page.getByRole('button', { name: /^Account:/ });
    const accountPanel = page.locator('.motion-panel');
    await expectPresence(
      accountPanel,
      () => account.click(),
      () => page.keyboard.press('Escape'),
    );
    await expectAnimated(page.locator('header .unread-dot'));

    // Dropdowns drop in from their trigger.
    await page.goto(`/@${writer.handle}/${post.slug}`);
    // (Share has no menu: it opens the device's share sheet.)
    const recommend = page.getByRole('button', { name: 'Recommend' });
    await expectPresence(
      page.locator('.motion-dropup'),
      () => recommend.click(),
      () => page.keyboard.press('Escape'),
    );
    const more = page.getByRole('button', { name: 'More', exact: true }).first();
    await expectPresence(
      page.locator('.motion-dropdown'),
      () => more.click(),
      () => page.keyboard.press('Escape'),
    );
    // The reaction picker and new chips.
    await page.getByRole('button', { name: 'Add a reaction' }).click();
    await page.getByRole('button', { name: 'Fire', exact: true }).click();
    await expectAnimated(page.getByRole('button', { name: /^Fire 1/ }));

    // Dialogs grow into place, with a dimmed backdrop.
    await more.click();
    await page.getByRole('button', { name: 'Report post' }).click();
    const dialog = page.getByRole('dialog', { name: /Report/ });
    await expect(dialog).toHaveAttribute('data-state', 'open');
    await expectAnimated(dialog);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveAttribute('data-state', 'closed');
    await expect(dialog).toHaveCount(0);

    // The reply box reveals.
    await page.getByRole('button', { name: 'Reply' }).first().click();
    await expectAnimated(page.locator('.motion-reveal').first());

    // Quire's dropdown (Settings → Language) and the inline notice.
    await page.goto('/settings/appearance');
    const picker = page.getByRole('combobox', { name: 'Language' });
    await expectPresence(
      page.locator('.motion-dropdown'),
      () => picker.click(),
      () => page.keyboard.press('Escape'),
    );
    await page.goto('/settings/profile');
    await page.getByRole('button', { name: 'Save' }).click();
    await expectAnimated(page.getByText('Saved.'));

    // The slash menu animates in.
    await page.goto('/write');
    await page.locator('.ProseMirror').click();
    await page.keyboard.type('/');
    await expectAnimated(page.getByRole('listbox'));
    await page.keyboard.press('Escape');
    // And the publish dialog.
    await page.getByRole('button', { name: 'Publish' }).click();
    await expectAnimated(page.getByRole('dialog'));
    await context.close();
  },
);

test('with "reduce motion", surfaces only fade', async ({ browser, people }) => {
  const person = await people.create('motion-still');
  const context = await browser.newContext({ locale: 'en-US', reducedMotion: 'reduce' });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings/appearance');
  await page.getByRole('combobox', { name: 'Language' }).click();
  const menu = page.locator('.motion-dropdown');
  expect(await menu.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('opacity');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => menu.evaluate((el) => getComputedStyle(el).transform).catch(() => 'gone'))
    .toMatch(/none|gone/);
  await page.getByRole('button', { name: /^Account:/ }).click();
  expect(
    await page.locator('.motion-panel').evaluate((el) => getComputedStyle(el).transitionProperty),
  ).toBe('opacity');
  await context.close();
});

withAll(
  'pages and tabs change with a view transition; the header stays out of it',
  async ({ browser, people }) => {
    const person = await people.create('mo-pages');
    const context = await browser.newContext();
    await people.signIn(context, person);
    // Count the view transitions React starts (the browser runs the animation itself).
    await context.addInitScript(() => {
      const w = window as unknown as { __transitions: string[] };
      w.__transitions = [];
      const start = document.startViewTransition?.bind(document);
      if (!start) return;
      document.startViewTransition = ((arg: Parameters<typeof start>[0]) => {
        w.__transitions.push(location.pathname + location.search);
        return start(arg);
      }) as typeof document.startViewTransition;
    });
    const page = await context.newPage();
    const transitions = () =>
      page.evaluate(() => (window as unknown as { __transitions: string[] }).__transitions.length);

    // A tab on a page: the content fades, the underline slides.
    await page.goto('/stats');
    await page.getByRole('link', { name: '7 days' }).click();
    await expect(page).toHaveURL(/days=7/);
    await expect.poll(transitions).toBeGreaterThan(0);

    // Another page.
    let before = await transitions();
    await page.getByRole('link', { name: 'Quire home' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(transitions).toBeGreaterThan(before);

    // Settings sections: the menu stays, its highlight moves.
    await page.goto('/settings/profile');
    before = await transitions();
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: 'Privacy' })
      .click();
    await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();
    await expect.poll(transitions).toBeGreaterThan(before);

    // The header never takes part.
    const headerName = await page
      .locator('header')
      .first()
      .evaluate((el) => getComputedStyle(el).viewTransitionName);
    expect(['none', '']).toContain(headerName);

    // The bell's panel: switching its tabs slides the underline too.
    before = await transitions();
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await page
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('button', { name: 'Followers' })
      .click();
    await expect.poll(transitions).toBeGreaterThan(before);
    await context.close();
  },
);

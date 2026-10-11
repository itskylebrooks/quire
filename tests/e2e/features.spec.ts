import type { Page } from '@playwright/test';

import { ALL_FEATURES, admin, createPost, expect, testWith } from './support';

// Hidden features (src/shared/lib/features.ts): with Topics, Trending, Explore and Stats off, as at
// launch, nothing leads to them, their pages answer 404 and the sitemap leaves them out; switched
// on, every one of those is back. The same checks, both ways.

const STATES = [
  // Off whatever the server's own setting, so this holds where a flag is on locally too.
  { name: 'hidden', on: false, test: testWith('!topics', '!trending', '!explore', '!stats') },
  { name: 'switched on', on: true, test: testWith(...ALL_FEATURES) },
] as const;

/** The labels of the home feed's tabs. */
const tabs = (page: Page) =>
  page.getByRole('navigation', { name: 'Feed' }).getByRole('link').allInnerTexts();

for (const { name, on, test } of STATES) {
  test(`${name}: pages, links, tabs and the sitemap`, async ({ browser, people }) => {
    const writer = await people.create('ft-writer');
    const post = await createPost(writer, { title: 'Walls and gates' });
    await admin().from('post_topics').insert({ post_id: post.id, topic: 'books' });
    const draft = await createPost(writer, { title: 'Half done', status: 'draft' });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await people.signIn(context, writer);
    const page = await context.newPage();

    // Their pages: 404 while hidden.
    for (const path of ['/explore', '/search?q=walls', '/topics', '/topics/books', '/stats']) {
      const status = (await page.goto(path))?.status();
      if (on) expect(status, path).toBeLessThan(400);
      else expect(status, path).toBe(404);
    }

    // Home: Following alone, with no tabs, while Topics and Trending are hidden, even when asked
    // for Trending.
    await page.goto('/?tab=trending');
    if (on) {
      expect(await tabs(page)).toEqual(['Following', 'Topics', 'Trending']);
      const feeds = page.getByRole('navigation', { name: 'Feed' });
      await expect(feeds.locator('[aria-current=page]')).toHaveText('Trending');
    } else {
      await expect(page.getByRole('navigation', { name: 'Feed' })).toHaveCount(0);
    }

    // The menu beside the feed.
    const menu = page.getByRole('navigation', { name: 'Your Quire' });
    await expect(menu.getByRole('link', { name: 'My blog' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Explore' })).toHaveCount(on ? 1 : 0);
    await expect(menu.getByRole('link', { name: 'Stats' })).toHaveCount(on ? 1 : 0);

    // ⌘K goes to Explore only while there is one.
    await page.goto('/');
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('ControlOrMeta+k');
    if (on) await expect(page).toHaveURL(/\/explore$/);
    else {
      await page.waitForTimeout(500);
      await expect(page).toHaveURL(/\/$/);
    }

    // Topic labels, on the post and on its card; the post's views stay its writer's to see.
    await page.goto(`/@${writer.handle}/${post.slug}`);
    await expect(page.getByRole('list', { name: 'Topics' })).toHaveCount(on ? 1 : 0);
    await expect(page.getByText(/\d+ views?/)).toBeVisible();
    await page.goto(`/@${writer.handle}`);
    await expect(page.getByRole('link', { name: 'Books', exact: true })).toHaveCount(on ? 1 : 0);

    // The topic picker when publishing.
    await page.goto(`/write/${draft.id}`);
    await page.getByRole('button', { name: 'Publish' }).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByRole('button', { name: 'Publish now' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Travel' })).toHaveCount(on ? 1 : 0);

    // Trending's half of the weekly digest.
    await page.goto('/settings/notifications');
    await expect(page.getByText('New posts from blogs I follow').first()).toBeVisible();
    await expect(page.getByText('Trending on Quire')).toHaveCount(on ? 1 : 0);

    // The sitemap.
    const sitemap = await (await page.request.get('/sitemap.xml')).text();
    expect(sitemap.includes('/explore</loc>')).toBe(on);
    expect(sitemap.includes('/topics/books</loc>')).toBe(on);

    // On a phone: the bar along the bottom, and Stats in the account pop-up.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/saved');
    const bar = page.getByRole('navigation', { name: 'Your Quire' });
    await expect(bar.getByRole('link', { name: 'Read later', exact: true })).toBeVisible();
    await expect(bar.getByRole('link')).toHaveCount(on ? 4 : 3);
    await page.getByRole('button', { name: /^Account:/ }).click();
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Stats' })).toHaveCount(on ? 1 : 0);
    await context.close();
  });

  test(`${name}: signed out, home and the moderators' Ranking tab`, async ({
    browser,
    page,
    people,
  }) => {
    // Signed out, Trending leads while it's on; otherwise Following, with writers to start with.
    await page.goto('/');
    if (on) expect(await tabs(page)).toEqual(['Trending', 'Following', 'Topics']);
    else await expect(page.getByRole('navigation', { name: 'Feed' })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    if (!on) {
      await expect(page.getByText('Sign in to see posts from blogs you follow.')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Writers you might like' })).toBeVisible();
    }

    // Ranking is about Trending and Topics: no tab while both are hidden.
    const moderator = await people.create('ft-mod');
    await admin().from('moderators').insert({ user_id: moderator.id, role: 'moderator' });
    const context = await browser.newContext();
    await people.signIn(context, moderator);
    const mod = await context.newPage();
    await mod.goto('/moderation?tab=ranking');
    const nav = mod.getByRole('navigation', { name: 'Moderation' });
    await expect(nav.getByRole('link', { name: 'Reports' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ranking' })).toHaveCount(on ? 1 : 0);
    await context.close();
  });
}

import { admin, expect, latestCode, test } from './support';

// The real sign-in: an email code read from the local mail catcher, then the welcome step.

test('a new person signs in with an email code, and must pick a handle, name and topics first', async ({
  page,
  people,
}) => {
  const stamp = Date.now().toString(36);
  const email = `newcomer-${stamp}@e2e.quire.test`;
  people.track(email);

  await page.goto('/login?next=/explore');
  await page.getByPlaceholder('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(`We sent a code to ${email}`)).toBeVisible();

  await page.getByPlaceholder('Code').fill(await latestCode(email));
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('heading', { name: 'Welcome to Quire' })).toBeVisible();
  // No skipping, and nothing else opens until it's done.
  await expect(page.getByRole('link', { name: 'Skip for now' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Account:/ })).toHaveCount(0);
  await page.goto('/saved');
  await expect(page).toHaveURL(/\/welcome\?next=%2Fsaved/);
  // On a phone: no tab bar over the form (its places all lead back here), and the way out
  // can be reached at the bottom.
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(page.getByRole('navigation', { name: 'Your Quire' })).toHaveCount(0);
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 720 });

  const handle = page.getByRole('textbox', { name: /Handle/ });
  await handle.fill('admin');
  await expect(page.getByText('That handle is reserved')).toBeVisible();
  await handle.fill(`new-${stamp}`);
  await expect(page.getByText(`quire.blog/@new-${stamp} is yours to take.`)).toBeVisible();
  // A name and three topics are needed too.
  const go = page.getByRole('button', { name: 'Continue' });
  await expect(go).toBeDisabled();
  await page.getByRole('textbox', { name: 'Name' }).fill('New Person');
  await page.getByRole('button', { name: 'Books' }).click();
  await expect(page.getByText('Pick at least 2 more')).toBeVisible();
  await page.getByRole('button', { name: 'Film & TV' }).click();
  await expect(go).toBeDisabled();
  await page.getByRole('button', { name: 'Travel' }).click();
  // Search engines: on unless they say otherwise.
  const search = page.getByRole('radiogroup', { name: 'Show my blog in search engines' });
  await expect(search.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  await search.getByRole('radio', { name: 'Off' }).click();
  // And the Terms' minimum age, confirmed.
  await expect(go).toBeDisabled();
  await page.getByRole('checkbox', { name: 'I’m at least 16 years old.' }).check();
  await go.click();

  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.getByRole('button', { name: `Account: New Person` })).toBeVisible();
  // The topics picked on the way in are followed.
  await page.goto('/explore');
  const books = page.locator('li', { has: page.getByRole('link', { name: /^Books/ }) });
  await expect(books.getByRole('button', { name: 'Following' })).toBeVisible();
  const { data } = await admin()
    .from('profiles')
    .select('display_name, searchable, age_confirmed_at')
    .eq('handle', `new-${stamp}`)
    .single();
  expect(data).toMatchObject({ display_name: 'New Person', searchable: false });
  expect(data!.age_confirmed_at).not.toBeNull();
});

test('a wrong code is refused', async ({ page, people }) => {
  const email = `wrong-code-${Date.now().toString(36)}@e2e.quire.test`;
  people.track(email);
  await page.goto('/login');
  await page.getByPlaceholder('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByPlaceholder('Code').fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('form p.text-red-500')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

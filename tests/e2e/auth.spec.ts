import { expect, latestCode, test } from './support';

// The real sign-in: an email code read from the local mail catcher, then the welcome step.

test('a new person signs in with an email code and picks a handle and topics', async ({
  page,
  people,
}) => {
  const stamp = Date.now().toString(36);
  const email = `newcomer-${stamp}@e2e.quire.test`;
  people.track(email);

  await page.goto('/login?next=/topics');
  await page.getByPlaceholder('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(`We sent a code to ${email}`)).toBeVisible();

  await page.getByPlaceholder('Code').fill(await latestCode(email));
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('heading', { name: 'Welcome to Quire' })).toBeVisible();

  const handle = page.getByRole('textbox', { name: /Handle/ });
  await handle.fill('admin');
  await expect(page.getByText('That handle is reserved')).toBeVisible();
  await handle.fill(`new-${stamp}`);
  await expect(page.getByText(`quire.blog/@new-${stamp} is yours to take.`)).toBeVisible();
  await page.getByRole('button', { name: 'Books' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/topics$/);
  await expect(page.getByRole('button', { name: `Account: @new-${stamp}` })).toBeVisible();
  // The topic picked on the way in is followed.
  const books = page.locator('li', { has: page.getByRole('link', { name: /^Books/ }) });
  await expect(books.getByRole('button', { name: 'Following' })).toBeVisible();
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

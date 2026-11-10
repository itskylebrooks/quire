import { admin, expect, latestCode, test } from './support';

// Invite links (/invite/<token>): one per account, a week, twenty joins; joining through one
// follows you and asks to be your friend; you accept it like any request.

test('a friend joins through an invite link, and the host accepts', async ({ browser, people }) => {
  const host = await people.create('inv-host');
  await admin().from('profiles').update({ display_name: 'Kyle Host' }).eq('id', host.id);

  // The host finds the link in the account pop-up (and on their blog).
  const own = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await own.grantPermissions(['clipboard-read', 'clipboard-write']);
  await people.signIn(own, host);
  const page = await own.newPage();
  await page.goto('/');
  // (An empty feed offers it too.)
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Invite friends' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^Account:/ }).click();
  await page
    .getByRole('navigation', { name: 'Account' })
    .getByRole('button', { name: 'Invite friends' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Invite friends' });
  const link = dialog.getByRole('textbox', { name: 'Your invite link' });
  await expect(link).toHaveValue(/\/invite\/[A-Za-z0-9_-]{22}$/);
  await expect(dialog.getByText(/Valid until .* · 0 of 20 joins/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/invite\//);
  await dialog.getByRole('button', { name: 'Close' }).click();
  // The same link again on the blog: it isn't remade on every opening.
  await page.goto(`/@${host.handle}`);
  await page.getByRole('complementary').getByRole('button', { name: 'Invite friends' }).click();
  await expect(dialog).toBeVisible();
  await expect(link).toHaveValue(/\/invite\/[A-Za-z0-9_-]{22}$/);
  const invite = await link.inputValue();
  expect(invite).toBe(await page.evaluate(() => navigator.clipboard.readText()));

  // Someone new opens it: who invites, what joining does, the way in.
  const stamp = Date.now().toString(36);
  const email = `invited-${stamp}@e2e.quire.test`;
  people.track(email);
  const guest = await browser.newPage();
  await guest.goto(invite);
  await expect(
    guest.getByRole('heading', { level: 1, name: 'Kyle Host invited you to Quire' }),
  ).toBeVisible();
  await guest.getByRole('button', { name: 'Join Quire' }).click();
  await expect(guest).toHaveURL(/\/login\?next=/);
  await guest.getByPlaceholder('Email').fill(email);
  await guest.getByRole('button', { name: 'Send code' }).click();
  await guest.getByPlaceholder('Code').fill(await latestCode(email));
  await guest.getByRole('button', { name: 'Sign in' }).click();

  // The welcome step says what will happen; then they land on the host's blog, asked.
  await expect(guest).toHaveURL(/\/welcome/);
  await expect(guest.getByText('We’ll ask Kyle Host to be friends.')).toBeVisible();
  await guest.getByRole('textbox', { name: /Handle/ }).fill(`invited-${stamp}`);
  await expect(guest.getByText('is yours to take')).toBeVisible();
  await guest.getByRole('textbox', { name: 'Name' }).fill('June Guest');
  await guest.getByRole('checkbox', { name: /I’m at least 16 years old/ }).check();
  await guest.getByRole('button', { name: 'Continue' }).click();
  // Their own invite link comes next, to pass on or leave for later.
  await expect(guest).toHaveURL(/\/welcome\?step=invite/);
  await guest.getByRole('link', { name: 'Later' }).click();
  // Then topics, optional: on without picking any.
  await expect(guest).toHaveURL(/\/welcome\?step=topics/);
  await guest.getByRole('button', { name: 'Continue' }).click();
  await expect(guest).toHaveURL(new RegExp(`/@${host.handle}$`));
  await expect(guest.getByRole('button', { name: 'Requested' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Following', exact: true })).toBeVisible();

  // The host hears how they came, and decides.
  await page.goto('/notifications');
  const bell = page.getByRole('dialog', { name: 'Notifications' });
  await expect(
    bell.getByText('June Guest joined with your invite and wants to be friends'),
  ).toBeVisible();
  await bell.getByRole('button', { name: /^Accept/ }).click();
  await expect(bell.getByText('You and June Guest are now friends')).toBeVisible();
  await expect
    .poll(
      async () =>
        (await admin().from('friends').select('friend_id').eq('owner_id', host.id)).data?.length,
    )
    .toBe(1);

  await own.close();
  await guest.close();
});

test('an account opening someone’s invite link goes to their blog', async ({ browser, people }) => {
  const host = await people.create('inv-host2');
  const reader = await people.create('inv-reader');
  const context = await browser.newContext();
  await people.signIn(context, reader);
  const page = await context.newPage();
  await page.goto(await people.invite(host));
  await expect(page).toHaveURL(new RegExp(`/@${host.handle}$`));
  await expect(page.getByRole('button', { name: 'Add friend' })).toBeVisible();
  await context.close();
});

test('a link that was replaced, or never existed, says so', async ({ browser, people }) => {
  const host = await people.create('inv-host3');
  const old = await people.invite(host);
  const page = await browser.newPage();
  await page.goto(old);
  await expect(page.getByRole('button', { name: 'Join Quire' })).toBeVisible();
  // A new link replaces the old one.
  await people.invite(host);
  await page.goto(old);
  await expect(
    page.getByRole('heading', { name: 'This invite link no longer works' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join Quire' })).toHaveCount(0);
  await page.goto('/invite/no-such-token-at-all-x');
  await expect(
    page.getByRole('heading', { name: 'This invite link no longer works' }),
  ).toBeVisible();
  await page.close();
});

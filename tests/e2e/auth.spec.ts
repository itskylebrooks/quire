import crypto from 'node:crypto';

import type { Page } from '@playwright/test';

import { type Person, admin, expect, latestCode, test, testWith } from './support';

// The real sign-in: an email code read from the local mail catcher, then the welcome step.

type People = {
  track: (email: string) => void;
  create: (name: string) => Promise<Person>;
  invite: (person: Person) => Promise<string>;
};

/**
 * The welcome's optional step after the handle: the person's own invite link, offered and
 * skipped with Later. Returns the link's token, to check whose it is.
 */
async function skipInvite(page: Page) {
  await expect(page).toHaveURL(/\/welcome\?step=invite/);
  await expect(
    page.getByRole('heading', { name: 'Send this to the people you want here' }),
  ).toBeVisible();
  const link = page.getByRole('textbox', { name: 'Your invite link' });
  await expect(link).toHaveValue(/\/invite\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  const token = (await link.inputValue()).split('/invite/')[1];
  await page.getByRole('link', { name: 'Later' }).click();
  return token;
}

/**
 * Through the sign-in form with a fresh address, to the welcome step, starting at someone's
 * invite link (anyone can sign up, but the invited path is the one with the most to check); the
 * sign-in itself then goes where `next` says.
 */
async function signUp(page: Page, people: People, next = '/saved') {
  const stamp = Date.now().toString(36);
  const email = `newcomer-${stamp}@e2e.quire.test`;
  people.track(email);
  const host = await people.create('host');
  await page.goto(await people.invite(host));
  await page.getByRole('button', { name: 'Join Quire' }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goto(`/login?next=${next}`);
  await page.getByPlaceholder('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(`We sent a code to ${email}`)).toBeVisible();
  await page.getByPlaceholder('Code').fill(await latestCode(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/welcome/);
  return stamp;
}

test('without an invite, a new address signs up and gets to the welcome step', async ({
  page,
  people,
}) => {
  const email = `uninvited-${Date.now().toString(36)}@e2e.quire.test`;
  people.track(email);
  await page.goto('/login');
  // Sign-ups are open: nothing on the way in says otherwise.
  await expect(page.getByText(/invite-only/)).toHaveCount(0);
  await page.getByPlaceholder('Email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText(`We sent a code to ${email}`)).toBeVisible();
  await page.getByPlaceholder('Code').fill(await latestCode(email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.getByRole('heading', { name: 'Welcome to Quire' })).toBeVisible();
  // Nobody invited them, so nobody is asked to be their friend.
  const { data } = await admin().auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email === email);
  expect(user).toBeDefined();
  const { data: profile } = await admin()
    .from('profiles')
    .select('invited_by')
    .eq('id', user!.id)
    .single();
  expect(profile!.invited_by).toBeNull();
});

// With Topics off, the welcome ends at the invite link (the Topics step has its own test below).
testWith('!topics')(
  'a new person signs in with an email code, and must pick a handle and name first',
  async ({ page, people }) => {
    const stamp = await signUp(page, people);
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
    // A name is needed too. Topics are off, so there are none to pick.
    const go = page.getByRole('button', { name: 'Continue' });
    await expect(go).toBeDisabled();
    await page.getByRole('textbox', { name: 'Name' }).fill('New Person');
    await expect(page.getByText('What do you like to read?')).toHaveCount(0);
    // Search engines: on unless they say otherwise.
    const search = page.getByRole('radiogroup', { name: 'Show my page in search engines' });
    await expect(search.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
    await search.getByRole('radio', { name: 'Off' }).click();
    // And the Terms' minimum age, confirmed, with the Terms accepted in the same stroke.
    await expect(go).toBeDisabled();
    await page.getByRole('checkbox', { name: /I’m at least 16 years old/ }).check();
    await go.click();

    // Then, before anything else, their own invite link; Later moves on in one tap.
    const token = await skipInvite(page);
    await expect(page).toHaveURL(/\/saved$/);
    await expect(page.getByRole('button', { name: `Account: New Person` })).toBeVisible();
    const { data } = await admin()
      .from('profiles')
      .select('id, display_name, searchable, age_confirmed_at, terms_version, terms_accepted_at')
      .eq('handle', `new-${stamp}`)
      .single();
    expect(data).toMatchObject({ display_name: 'New Person', searchable: false });
    expect(data!.age_confirmed_at).not.toBeNull();
    expect(data!.terms_version).not.toBeNull();
    expect(data!.terms_accepted_at).not.toBeNull();
    // The link shown was theirs: the database knows it by its hash, under their profile.
    const { data: own } = await admin()
      .from('invite_links')
      .select('token_hash')
      .eq('profile_id', data!.id)
      .single();
    expect(own!.token_hash).toBe(
      crypto.createHash('sha256').update(`quire-invite:${token}`).digest('hex'),
    );
    const { count } = await admin()
      .from('topic_follows')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', data!.id);
    expect(count).toBe(0);
  },
);

testWith('topics')(
  'with Topics on, the welcome step offers them, optional, and follows the ones picked',
  async ({ page, people }) => {
    const stamp = await signUp(page, people);
    await page.getByRole('textbox', { name: /Handle/ }).fill(`topics-${stamp}`);
    await expect(page.getByText(`quire.blog/@topics-${stamp} is yours to take.`)).toBeVisible();
    await page.getByRole('textbox', { name: 'Name' }).fill('Topic Person');
    await page.getByRole('checkbox', { name: /I’m at least 16 years old/ }).check();
    // Topics come after the handle and the invite link, not with them.
    await expect(page.getByText('What do you like to read?')).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue' }).click();
    await skipInvite(page);
    await expect(page).toHaveURL(/\/welcome\?step=topics/);
    await expect(page.getByRole('heading', { name: 'What do you like to read?' })).toBeVisible();
    // Ready without any: they're optional.
    await expect(page.getByText('Optional. Pick any you like, now or later.')).toBeVisible();
    const go = page.getByRole('button', { name: 'Continue' });
    await expect(go).toBeEnabled();
    await page.getByRole('button', { name: 'Books' }).click();
    await page.getByRole('button', { name: 'Travel' }).click();
    await expect(page.getByText('2 picked')).toBeVisible();
    await go.click();

    await expect(page).toHaveURL(/\/saved$/);
    const { data: profile } = await admin()
      .from('profiles')
      .select('id')
      .eq('handle', `topics-${stamp}`)
      .single();
    const { data: follows } = await admin()
      .from('topic_follows')
      .select('topic')
      .eq('user_id', profile!.id);
    expect(follows!.map((row) => row.topic).sort()).toEqual(['books', 'travel']);
  },
);

test('a wrong code is refused', async ({ page, people }) => {
  const person = await people.create('wrong-code');
  await page.goto('/login');
  await page.getByPlaceholder('Email').fill(person.email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByPlaceholder('Code').fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('form p.text-danger')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

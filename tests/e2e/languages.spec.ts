import { admin, createPost, expect, test } from './support';

// Six interface languages: the browser's language by default, the reader's choice once made,
// and a signed-in person's choice everywhere they sign in.

test('signed out: the browser’s language', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'ru-RU' });
  const page = await context.newPage();
  await page.goto('/about');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Фотографии и слова людей, которых вы знаете.',
  );
  await expect(page.getByRole('link', { name: 'Войти' })).toBeVisible();

  // The language is chosen in Settings only.
  await expect(page.getByRole('combobox')).toHaveCount(0);
  // Signed out with Trending hidden, home is About, in the same language.
  await page.goto('/');
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await context.close();
});

test('signed in: the language picked in Settings follows the account', async ({
  browser,
  people,
}) => {
  const person = await people.create('lang-picker');
  const context = await browser.newContext({ locale: 'en-US' });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/settings/appearance');
  // Quire's own dropdown, by mouse: each language named in itself.
  const picker = page.getByRole('combobox', { name: 'Language' });
  await expect(picker).toHaveText('English');
  await picker.click();
  await expect(page.getByRole('option', { name: 'English' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('option', { name: 'Deutsch' }).click();
  await expect(page.getByRole('heading', { name: 'Darstellung', level: 1 })).toBeVisible();
  // And by keyboard: the arrow opens the list on Deutsch, the next one down is Français.
  const sprache = page.getByRole('combobox', { name: 'Sprache' });
  // (The page just reloaded in German; keys work once it has hydrated.)
  await expect(async () => {
    await sprache.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Apparence', level: 1 })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Langue' })).toHaveText('Français');
  await expect
    .poll(
      async () =>
        (await admin().from('account_settings').select('locale').eq('user_id', person.id).single())
          .data?.locale,
    )
    .toBe('fr');

  // Another device, whose browser prefers English: the account's language wins.
  const elsewhere = await browser.newContext({ locale: 'en-US' });
  await people.signIn(elsewhere, person);
  const other = await elsewhere.newPage();
  await other.goto('/settings/blog');
  await expect(other.getByRole('link', { name: 'Confidentialité', exact: true })).toBeVisible();
  await expect(other.locator('html')).toHaveAttribute('lang', 'fr');

  // Errors from the server speak it too.
  const section = other.getByPlaceholder('Nouvelle rubrique');
  await section.fill('Carnets');
  await other.getByRole('button', { name: 'Ajouter' }).first().click();
  await expect(other.getByRole('button', { name: 'Supprimer Carnets' })).toBeVisible();
  await expect(section).toHaveValue('');
  await section.fill('Carnets');
  await other.getByRole('button', { name: 'Ajouter' }).first().click();
  await expect(other.getByText('Vous avez déjà une rubrique de ce nom.')).toBeVisible();
  await context.close();
  await elsewhere.close();
});

test('a new account keeps the language it signed up in', async ({ browser, people }) => {
  const person = await people.create('lang-new');
  await admin().from('account_settings').update({ locale: null }).eq('user_id', person.id);
  const context = await browser.newContext({ locale: 'es-ES' });
  await people.signIn(context, person);
  const page = await context.newPage();
  await page.goto('/');
  await expect(
    page.getByText('Sigue a algunas personas y sus publicaciones nuevas aparecerán aquí.'),
  ).toBeVisible();
  // Saved for the emails it will get.
  await expect
    .poll(
      async () =>
        (await admin().from('account_settings').select('locale').eq('user_id', person.id).single())
          .data?.locale,
    )
    .toBe('es');
  await context.close();
});

test('posts stay in the language they were written in', async ({ browser, people }) => {
  const author = await people.create('lang-author');
  const post = await createPost(author, { title: 'Notes on the harbour' });
  const context = await browser.newContext({ locale: 'it-IT' });
  const page = await context.newPage();
  await page.goto(`/@${author.handle}/${post.slug}`);
  await expect(page.getByRole('heading', { name: 'Notes on the harbour' })).toBeVisible();
  await expect(page.getByText('1 min di lettura')).toBeVisible();
  await context.close();
});

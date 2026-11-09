import { admin, expect, test } from './support';

// Direct messages: friends write to each other, a stranger can't, a reported message reaches a
// moderator (and only that message), and unfriending ends the sending but not the history.

test('friends message each other, report, and part', async ({ browser, people }) => {
  const ana = await people.create('dm-ana');
  const ben = await people.create('dm-ben');
  const stranger = await people.create('dm-cal');
  const moderator = await people.create('dm-mod');
  const db = admin();
  await db.from('moderators').insert({ user_id: moderator.id, role: 'moderator' });
  await db.from('follows').insert([
    { follower_id: ana.id, followee_id: ben.id },
    { follower_id: ben.id, followee_id: ana.id },
  ]);
  // One row; the database mirrors it.
  await db.from('friends').insert({ owner_id: ana.id, friend_id: ben.id });

  // Ana writes from Ben's blog.
  const anaContext = await browser.newContext();
  await people.signIn(anaContext, ana);
  const anaPage = await anaContext.newPage();
  await anaPage.goto(`/@${ben.handle}`);
  await anaPage.getByRole('link', { name: 'Message' }).click();
  await expect(anaPage).toHaveURL(`/messages/${ben.handle}`);
  await anaPage
    .getByRole('textbox', { name: `Message @${ben.handle}` })
    .fill('Hello Ben, are you around?');
  await anaPage.getByRole('button', { name: 'Send' }).click();
  await expect(anaPage.getByRole('button', { name: 'Hello Ben, are you around?' })).toBeVisible();

  // Ben: something new in the list, the thread, an answer (Enter sends with a keyboard).
  const benContext = await browser.newContext();
  await people.signIn(benContext, ben);
  const benPage = await benContext.newPage();
  await benPage.goto('/messages');
  const row = benPage.getByRole('link', { name: /Hello Ben, are you around\?/ });
  await expect(row.getByLabel('Unread', { exact: true })).toBeVisible();
  // Wide, a placeholder stands beside the list until a conversation is chosen; the list stays
  // there with the open one marked.
  await expect(benPage.getByText('Choose a conversation')).toBeVisible();
  await row.click();
  await expect(benPage).toHaveURL(`/messages/${ana.handle}`);
  await expect(row).toHaveAttribute('aria-current', 'page');
  await expect(benPage.getByText('Choose a conversation')).toHaveCount(0);
  await benPage
    .getByRole('textbox', { name: `Message @${ana.handle}` })
    .fill('Here! Come over at six.');
  await benPage.keyboard.press('Enter');
  await expect(benPage.getByRole('button', { name: 'Here! Come over at six.' })).toBeVisible();
  await benPage.goto('/messages');
  await expect(benPage.getByRole('link', { name: /You: Here! Come over at six\./ })).toBeVisible();
  await expect(benPage.getByLabel('Unread', { exact: true })).toHaveCount(0);

  // Ben answers Ana's first line: the reply quotes it, and the quote leads back to it.
  await benPage.goto(`/messages/${ana.handle}`);
  await benPage.getByRole('button', { name: 'Hello Ben, are you around?' }).click();
  await benPage.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(benPage.getByText(`Replying to @${ana.handle}`)).toBeVisible();
  await benPage.getByRole('textbox', { name: `Message @${ana.handle}` }).fill('Yes, right here.');
  await benPage.keyboard.press('Enter');
  const answer = benPage.getByRole('button', { name: /Yes, right here\./ });
  await expect(answer).toBeVisible();
  await expect(answer.getByRole('link', { name: 'Show the message this answers' })).toContainText(
    'Hello Ben, are you around?',
  );
  await expect(benPage.getByText(`Replying to @${ana.handle}`)).toHaveCount(0);

  // Nothing arrives live: Ana's thread looks again when the tab comes back.
  await anaPage.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(anaPage.getByRole('button', { name: 'Here! Come over at six.' })).toBeVisible();

  // A stranger has no Message button, and the thread page offers nothing to write with.
  const strangerContext = await browser.newContext();
  await people.signIn(strangerContext, stranger);
  const strangerPage = await strangerContext.newPage();
  await strangerPage.goto(`/@${ben.handle}`);
  await expect(strangerPage.getByRole('link', { name: 'Message' })).toHaveCount(0);
  await strangerPage.goto(`/messages/${ben.handle}`);
  await expect(strangerPage.getByText('Messages are between friends.')).toBeVisible();
  await expect(strangerPage.getByRole('textbox')).toHaveCount(0);
  await strangerPage.goto('/messages');
  await expect(strangerPage.getByText('No messages yet.')).toBeVisible();

  // Ana reports Ben's message: a tap on it shows when it was sent, and Report.
  await anaPage.getByRole('button', { name: 'Here! Come over at six.' }).click();
  await anaPage.getByRole('button', { name: 'Report' }).click();
  const report = anaPage.getByRole('dialog', { name: 'Report this message' });
  await report.getByText('Harassment or bullying').click();
  await report.getByRole('textbox').fill('Keeps asking me to come over');
  await report.getByRole('button', { name: 'Send report' }).click();
  await expect(anaPage.getByRole('dialog', { name: 'Thanks for telling us' })).toBeVisible();
  await anaPage.keyboard.press('Escape');

  // The moderator sees that message and its sender, nothing else of the conversation.
  const modContext = await browser.newContext();
  await people.signIn(modContext, moderator);
  const modPage = await modContext.newPage();
  await modPage.goto('/moderation');
  const item = modPage.getByRole('listitem').filter({ hasText: 'Here! Come over at six.' });
  await expect(item).toContainText(`@${ben.handle}`);
  await expect(item).toContainText('Keeps asking me to come over');
  await expect(modPage.getByText('Hello Ben, are you around?')).toHaveCount(0);
  await item.getByRole('button', { name: 'Remove message' }).click();
  const decision = modPage.getByRole('alertdialog');
  await decision.getByText('Harassment or bullying').click();
  await decision.getByRole('textbox').fill('Pressing someone who said no');
  await decision.getByRole('button', { name: 'Remove message' }).click();
  await expect(item).toHaveCount(0);

  // Gone from the thread for both; the sender is told why.
  await benPage.goto(`/messages/${ana.handle}`);
  await expect(benPage.getByText('Removed by moderators')).toBeVisible();
  await expect(benPage.getByText('Here! Come over at six.')).toHaveCount(0);
  await benPage.goto('/notifications');
  const bell = benPage.getByRole('dialog', { name: 'Notifications' });
  await expect(bell.getByText('Moderators removed a message you sent')).toBeVisible();
  await expect(bell.getByText('Pressing someone who said no')).toBeVisible();
  await benPage.keyboard.press('Escape');

  // Ben removes Ana from his friends: nothing new can be sent, what was said stays.
  await benPage.goto(`/@${ana.handle}`);
  await benPage.getByRole('button', { name: 'Friends', exact: true }).click();
  await benPage
    .getByRole('alertdialog', { name: `Remove @${ana.handle} from your friends?` })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(benPage.getByRole('button', { name: 'Add friend' })).toBeVisible();
  await anaPage.goto(`/messages/${ben.handle}`);
  await expect(anaPage.getByText(`You and @${ben.handle} aren’t friends anymore`)).toBeVisible();
  await expect(anaPage.getByRole('button', { name: 'Hello Ben, are you around?' })).toBeVisible();
  await expect(anaPage.getByRole('textbox')).toHaveCount(0);
});

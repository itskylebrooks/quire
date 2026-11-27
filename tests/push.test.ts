import { describe, expect, it } from 'vitest';

import { isAllowedPushEndpoint } from '@features/push/endpoints';
import { isModerationNotice } from '@features/push/kinds';
import { pushMessage } from '@features/push/message';

describe('isAllowedPushEndpoint', () => {
  it("accepts the browsers' push services", () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
      'https://web.push.apple.com/QGZ1',
    ]) {
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(true);
    }
  });

  it('refuses anything else', () => {
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com.example/x',
      'https://evil.example/fcm.googleapis.com/',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'http://127.0.0.1:9000/push',
      'http://169.254.169.254/latest/meta-data',
      'not a url',
    ]) {
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(false);
    }
  });

  it('lets tests use a local fake push service when asked', () => {
    expect(isAllowedPushEndpoint('https://127.0.0.1:9000/push', { allowLocal: true })).toBe(true);
    expect(isAllowedPushEndpoint('http://127.0.0.1:9000/push', { allowLocal: true })).toBe(false);
    expect(isAllowedPushEndpoint('https://10.0.0.1/push', { allowLocal: true })).toBe(false);
  });
});

describe('pushMessage', () => {
  const actor = { handle: 'tomas', displayName: 'Tomás Reyes' };
  const post = { slug: 'river', title: 'The forgotten river stairs', authorHandle: 'mira' };
  const base = { actor, post, commentId: 42, emoji: null, postId: 'p1' };

  it('names the person and links to the place', () => {
    expect(pushMessage({ ...base, kind: 'reply' })).toEqual({
      title: 'Tomás Reyes',
      body: 'replied to your comment on “The forgotten river stairs”',
      url: '/@mira/river#c_42',
      tag: 'reply:42',
    });
    expect(pushMessage({ ...base, kind: 'follow', post: null })).toMatchObject({
      body: 'started following you',
      url: '/@tomas',
    });
    expect(pushMessage({ ...base, kind: 'friend_request', post: null })).toMatchObject({
      body: 'wants to be friends',
      url: '/@tomas',
    });
    // A message: who wrote, never what; one per conversation, replacing the one before.
    expect(pushMessage({ ...base, kind: 'message', post: null })).toEqual({
      title: 'Tomás Reyes',
      body: 'sent you a message',
      url: '/messages/tomas',
      tag: 'message:tomas',
    });
    expect(pushMessage({ ...base, kind: 'friend_accepted', post: null })?.body).toBe(
      'accepted your friend request',
    );
  });

  it('falls back to the handle when there is no name', () => {
    expect(
      pushMessage({ ...base, kind: 'repost', actor: { handle: 'tomas', displayName: '' } })?.title,
    ).toBe('@tomas');
  });

  it('collapses reactions per post', () => {
    expect(pushMessage({ ...base, kind: 'reaction', emoji: '🔥' })).toMatchObject({
      body: 'reacted 🔥 to “The forgotten river stairs”',
      tag: 'reaction:p1',
    });
  });

  it('tells the sender when moderators remove or restore a message', () => {
    expect(pushMessage({ ...base, kind: 'message_removed', actor: null, post: null })).toEqual({
      title: 'Quire',
      body: 'Moderators removed a message you sent',
      url: '/messages',
      tag: 'message_removed',
    });
    expect(pushMessage({ ...base, kind: 'message_restored', actor: null, post: null })?.body).toBe(
      'A message you sent is back',
    );
  });

  it('always pushes moderation notices, about messages too', () => {
    for (const kind of ['post_hidden', 'comment_removed', 'message_removed', 'message_restored']) {
      expect(isModerationNotice(kind)).toBe(true);
    }
    expect(isModerationNotice('message')).toBe(false);
  });

  it('speaks for Quire, not a moderator, on moderation notices', () => {
    expect(pushMessage({ ...base, kind: 'post_hidden' })).toMatchObject({
      title: 'Quire',
      body: 'Moderators hid your post “The forgotten river stairs”',
    });
    expect(pushMessage({ ...base, kind: 'account_suspended', post: null })?.url).toBe('/settings');
  });

  it('keeps long titles short and never includes comment text', () => {
    const message = pushMessage({
      ...base,
      kind: 'comment',
      post: { ...post, title: 'x'.repeat(200) },
    })!;
    expect(message.body.length).toBeLessThan(110);
    expect(message.body.endsWith('…”')).toBe(true);
  });

  it('pushes nothing for unknown kinds', () => {
    expect(pushMessage({ ...base, kind: 'something_new' })).toBeNull();
  });
});

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { activityEmail, digestEmail, newPostEmail } from '@features/email/templates';

// What mail filters and mail apps look at besides the words: a complete document, a preview line,
// and never an email that is links alone.

const USER = '4912358a-cf7a-4ca0-86c6-4045fb52028e';
const post = {
  title: 'Ma view',
  slug: 'ma-view',
  excerpt: 'The view from the 15th floor at 6:50 in the morning.',
  authorHandle: 'lila',
  authorName: 'Lila',
};

describe('email templates', () => {
  // Unsubscribe links are signed; any secret will do here.
  beforeAll(() => vi.stubEnv('EMAIL_SECRET', 'test-secret'));

  it('are whole documents in the reader’s language, titled with the subject', async () => {
    const mail = await newPostEmail('de', USER, post);
    expect(mail.html).toMatch(/^<!doctype html>\n<html lang="de">\n<head>/);
    expect(mail.html).toContain('<meta charset="utf-8">');
    expect(mail.html).toContain('<meta name="color-scheme" content="light dark">');
    expect(mail.html).toContain(`<title>${mail.subject}</title>`);
    expect(mail.html).toContain('@media (prefers-color-scheme: dark)');
  });

  it('carry a hidden preview line: the excerpt for a new post', async () => {
    const mail = await newPostEmail('en', USER, post);
    const preview = /<div style="display:none[^"]*">([^&<]*)/.exec(mail.html)?.[1];
    expect(preview).toBe(post.excerpt);
  });

  it('say something besides links when a post has no excerpt', async () => {
    const mail = await newPostEmail('en', USER, { ...post, excerpt: '' });
    expect(mail.text).toContain('Open it on Quire to see the whole post.');
    expect(mail.html).toContain('Open it on Quire to see the whole post.</p>');
  });

  it('preview the digest’s titles and the replies themselves', async () => {
    const digest = await digestEmail('en', USER, [
      { ...post, section: 'following' },
      { ...post, title: 'Rooftops', section: 'trending' },
    ]);
    expect(digest.html).toContain('Ma view · Rooftops');
    const replies = await activityEmail('en', USER, [
      { kind: 'reply', actor: 'Mira', title: 'Ma view', url: '/@lila/ma-view' },
    ]);
    expect(replies.html).toMatch(/display:none[^>]*>Mira replied to your comment on “Ma view”/);
  });

  it('keep a poem’s line breaks in the body and run them together in the preview', async () => {
    const excerpt = 'Als die Sonne schien,\nAls die Hoffnung war.\n\nAuf den Bergen <weht>';
    const mail = await newPostEmail('en', USER, { ...post, excerpt });
    expect(mail.html).toContain(
      'Als die Sonne schien,<br>Als die Hoffnung war.<br><br>Auf den Bergen &#60;weht&#62;</p>',
    );
    expect(mail.text).toContain(excerpt);
    const preview = /<div style="display:none[^"]*">([^<]*?)&#847;/.exec(mail.html)?.[1];
    expect(preview).toBe(
      'Als die Sonne schien, Als die Hoffnung war. Auf den Bergen &#60;weht&#62;',
    );
    const digest = await digestEmail('en', USER, [{ ...post, excerpt, section: 'following' }]);
    expect(digest.html).toContain('Als die Sonne schien,<br>Als die Hoffnung war.<br><br>');
  });

  it('cut a long preview where a mail app would', async () => {
    const mail = await newPostEmail('en', USER, { ...post, excerpt: 'word '.repeat(60) });
    const preview = /<div style="display:none[^"]*">([^&<]*)/.exec(mail.html)?.[1] ?? '';
    expect(preview.length).toBeLessThanOrEqual(140);
    expect(preview.endsWith('…')).toBe(true);
  });
});

import 'server-only';

import { translatorFor } from '@i18n/translator';
import { postPath } from '@shared/lib/paths';
import { absoluteUrl } from '@shared/lib/site-url';

import { type UnsubscribeScope, oneClickUrl, unsubscribePageUrl } from './tokens';

/** The accent (Oxblood, globals.css), for buttons; emails can't read the page's tokens. */
const ACCENT = '#6e2a33';

/** Email wording in the recipient's language. */
const emailTranslator = (locale: string) => translatorFor(locale, 'Email');
type Translate = Awaited<ReturnType<typeof emailTranslator>>;

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Escaped, with its line breaks kept: an excerpt keeps a poem's lines and stanzas. */
const escapeLines = (text: string) => escape(text).replace(/\n/g, '<br>');

export type EmailPost = {
  title: string;
  slug: string;
  excerpt: string;
  authorHandle: string;
  authorName: string | null;
};

const authorOf = (post: EmailPost) => post.authorName || `@${post.authorHandle}`;
/** Escaped for attributes, though handles and slugs can only hold letters, digits, - and _. */
/** Links in emails say so, for the writer's stats (where readers come from). */
const postUrl = (post: EmailPost) =>
  `${absoluteUrl(postPath(post.authorHandle, post.slug))}?from=email`;
const urlOf = (post: EmailPost) => escape(postUrl(post));

/** About the whole email: its language, its subject, and the line mail apps show under it. */
type Head = { locale: string; subject: string; preview: string };

/** The preview line, cut where a mail app's list would cut it anyway. */
const previewOf = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line;
};

/**
 * Dark mode for mail apps that honor it (Apple Mail does): the same layout in dark colors, so
 * the app doesn't invert ours by guesswork. Clients without media queries keep the light one.
 */
const DARK = `@media (prefers-color-scheme: dark) {
.q-bg { background:#1c1c1e !important; color:#f2f2f0 !important; }
.q-card { background:#2a2a2c !important; }
.q-ink { color:#f2f2f0 !important; }
.q-muted { color:#a1a1a6 !important; }
.q-rule { border-color:#3a3a3c !important; }
}`;

/**
 * The shared frame: a complete document (language, character set, title, color schemes), a
 * hidden preview line, the wordmark, the content, and a footer that says why this came and how
 * to stop. Mail filters count a bare fragment against the sender.
 */
function frame(head: Head, content: string, footer: string) {
  // Padding after the preview keeps apps from running on into the email's first words.
  const padding = '&#847;&zwnj;&nbsp;'.repeat(40);
  return `<!doctype html>
<html lang="${escape(head.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(head.subject)}</title>
<style>${DARK}</style>
</head>
<body class="q-bg" style="margin:0;background:#f6f6f4;padding:24px 12px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e1e1e">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(previewOf(head.preview))}${padding}</div>
<div class="q-card" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px 28px 20px">
<p class="q-ink" style="margin:0 0 20px;font-family:Fraunces,Georgia,serif;font-size:22px;font-weight:bold;letter-spacing:-0.01em">Quire</p>
${content}
<p class="q-muted q-rule" style="margin:28px 0 0;padding-top:16px;border-top:1px solid #e6e6e2;font-size:13px;line-height:1.5;color:#6b6b6b">${footer}</p>
</div></body></html>`;
}

/** `fallback` stands in for a missing excerpt (a photo post, often), so no email is links alone. */
function postBlock(post: EmailPost, t: Translate, withAuthor: boolean, fallback = '') {
  const title = escape(post.title || t('untitled'));
  const body = post.excerpt || fallback;
  return `<div style="margin:0 0 22px">
<a class="q-ink" href="${urlOf(post)}" style="font-family:Literata,Georgia,serif;font-size:19px;font-weight:bold;line-height:1.3;color:#1e1e1e;text-decoration:none">${title}</a>
${withAuthor ? `<p class="q-muted" style="margin:4px 0 0;font-size:14px;color:#6b6b6b">${escape(authorOf(post))}</p>` : ''}
${body ? `<p class="q-ink" style="margin:6px 0 0;font-family:Literata,Georgia,serif;font-size:16px;line-height:1.5">${escapeLines(body)}</p>` : ''}
</div>`;
}

function links(user: string, scope: UnsubscribeScope) {
  return { page: unsubscribePageUrl(user, scope), oneClick: oneClickUrl(user, scope) };
}

/** A link for an HTML attribute. */
const attr = (url: string) => escape(url);

/**
 * "Mira published “The forgotten river stairs”", to a follower; the footer stops new-post emails.
 */
export async function newPostEmail(locale: string, user: string, post: EmailPost) {
  const t = await emailTranslator(locale);
  const author = authorOf(post);
  const unsubscribe = links(user, 'posts');
  const settings = absoluteUrl('/settings/notifications#email');
  const title = post.title || t('untitled');
  const subject = t('newPostSubject', { author, title });
  const body = post.excerpt || t('noExcerpt');
  const html = frame(
    { locale, subject, preview: body },
    `<p class="q-muted" style="margin:0 0 14px;font-size:15px;color:#6b6b6b">${escape(t('newPostIntro', { author }))}</p>
${postBlock(post, t, false, body)}
<a href="${urlOf(post)}" style="display:inline-block;background:${ACCENT};color:#ffffff;border-radius:8px;padding:10px 18px;font-size:15px;text-decoration:none">${escape(t('read'))}</a>`,
    `${escape(t('newPostWhy', { author }))}<br><a href="${attr(unsubscribe.page)}" class="q-muted" style="color:#6b6b6b">${escape(t('stopPosts'))}</a> · <a href="${attr(settings)}" class="q-muted" style="color:#6b6b6b">${escape(t('settings'))}</a>`,
  );
  const text = [
    t('newPostIntro', { author }),
    '',
    title,
    body,
    '',
    `${t('read')}: ${postUrl(post)}`,
    '',
    '--',
    t('newPostWhy', { author }),
    `${t('stopPosts')}: ${unsubscribe.page}`,
    `${t('settings')}: ${settings}`,
  ].join('\n');
  return { subject, html, text, unsubscribe };
}

export type DigestEntry = EmailPost & { section: 'following' | 'trending' };

/** The weekly digest: new posts from followed blogs, then what's trending. */
export async function digestEmail(locale: string, user: string, entries: DigestEntry[]) {
  const t = await emailTranslator(locale);
  const unsubscribe = links(user, 'digest');
  const settings = absoluteUrl('/settings/notifications#email');
  const following = entries.filter((entry) => entry.section === 'following');
  const trending = entries.filter((entry) => entry.section === 'trending');
  const section = (heading: string, posts: DigestEntry[]) =>
    posts.length === 0
      ? ''
      : `<h2 class="q-muted" style="margin:8px 0 16px;font-size:15px;text-transform:uppercase;letter-spacing:0.06em;color:#6b6b6b">${escape(heading)}</h2>
${posts.map((post) => postBlock(post, t, true)).join('\n')}`;
  const subject = t('digestSubject');
  const preview = entries.map((entry) => entry.title || t('untitled')).join(' · ');
  const html = frame(
    { locale, subject, preview },
    `<h1 class="q-ink" style="margin:0 0 20px;font-family:Fraunces,Georgia,serif;font-size:26px;line-height:1.2">${escape(t('digestTitle'))}</h1>
${section(t('digestFollowing'), following)}
${section(t('digestTrending'), trending)}
<a href="${attr(absoluteUrl('/'))}" style="display:inline-block;background:${ACCENT};color:#ffffff;border-radius:8px;padding:10px 18px;font-size:15px;text-decoration:none">${escape(t('openQuire'))}</a>`,
    `${escape(t('digestWhy'))}<br><a href="${attr(unsubscribe.page)}" class="q-muted" style="color:#6b6b6b">${escape(t('stopDigest'))}</a> · <a href="${attr(settings)}" class="q-muted" style="color:#6b6b6b">${escape(t('settings'))}</a>`,
  );
  const lines = (heading: string, posts: DigestEntry[]) =>
    posts.length === 0
      ? []
      : [
          heading.toUpperCase(),
          '',
          ...posts.flatMap((post) => [
            post.title || t('untitled'),
            authorOf(post),
            postUrl(post),
            '',
          ]),
        ];
  const text = [
    t('digestTitle'),
    '',
    ...lines(t('digestFollowing'), following),
    ...lines(t('digestTrending'), trending),
    '--',
    t('digestWhy'),
    `${t('stopDigest')}: ${unsubscribe.page}`,
    `${t('settings')}: ${settings}`,
  ].join('\n');
  return { subject, html, text, unsubscribe };
}

export type ActivityItem = { kind: string; actor: string; title: string; url: string };

/** "New replies on Quire": once a day, what people said that you haven't read yet. */
export async function activityEmail(locale: string, user: string, items: ActivityItem[]) {
  const t = await emailTranslator(locale);
  const unsubscribe = links(user, 'activity');
  const settings = absoluteUrl('/settings/notifications#email');
  const line = (item: ActivityItem) =>
    t(
      `activity.${item.kind === 'reply' ? 'reply' : item.kind === 'mention' ? 'mention' : 'comment'}`,
      {
        actor: item.actor,
        title: item.title || t('untitled'),
      },
    );
  const subject = t('activitySubject', { count: items.length });
  const html = frame(
    { locale, subject, preview: items.map(line).join(' · ') },
    `<h1 class="q-ink" style="margin:0 0 16px;font-family:Fraunces,Georgia,serif;font-size:24px;line-height:1.25">${escape(t('activityTitle'))}</h1>
${items
  .map(
    (item) =>
      `<p style="margin:0 0 12px;font-size:16px;line-height:1.5"><a href="${attr(`${absoluteUrl(item.url)}?from=email`)}" class="q-ink" style="color:#1e1e1e;text-decoration:none">${escape(line(item))}</a></p>`,
  )
  .join('\n')}
<a href="${attr(absoluteUrl('/notifications'))}" style="display:inline-block;margin-top:8px;background:${ACCENT};color:#ffffff;border-radius:8px;padding:10px 18px;font-size:15px;text-decoration:none">${escape(t('activityOpen'))}</a>`,
    `${escape(t('activityWhy'))}<br><a href="${attr(unsubscribe.page)}" class="q-muted" style="color:#6b6b6b">${escape(t('stopActivity'))}</a> · <a href="${attr(settings)}" class="q-muted" style="color:#6b6b6b">${escape(t('settings'))}</a>`,
  );
  const text = [
    t('activityTitle'),
    '',
    ...items.flatMap((item) => [line(item), `${absoluteUrl(item.url)}?from=email`, '']),
    '--',
    t('activityWhy'),
    `${t('stopActivity')}: ${unsubscribe.page}`,
    `${t('settings')}: ${settings}`,
  ].join('\n');
  return { subject, html, text, unsubscribe };
}

export type MessageItem = { actor: string; url: string };

/**
 * "Mira sent you a message": who wrote, never what (a message is between two people), with a
 * way into the conversation. One line per friend with something unread.
 */
export async function messagesEmail(locale: string, user: string, items: MessageItem[]) {
  const t = await emailTranslator(locale);
  const unsubscribe = links(user, 'messages');
  const settings = absoluteUrl('/settings/notifications#email');
  const line = (item: MessageItem) => t('messagesLine', { actor: item.actor });
  const subject = t('messagesSubject', { count: items.length, actor: items[0]?.actor ?? '' });
  const html = frame(
    { locale, subject, preview: items.map(line).join(' · ') },
    `<h1 class="q-ink" style="margin:0 0 16px;font-family:Fraunces,Georgia,serif;font-size:24px;line-height:1.25">${escape(t('messagesTitle'))}</h1>
${items
  .map(
    (item) =>
      `<p style="margin:0 0 12px;font-size:16px;line-height:1.5"><a href="${attr(`${absoluteUrl(item.url)}?from=email`)}" class="q-ink" style="color:#1e1e1e;text-decoration:none">${escape(line(item))}</a></p>`,
  )
  .join('\n')}
<a href="${attr(absoluteUrl(items.length === 1 ? items[0]!.url : '/messages'))}" style="display:inline-block;margin-top:8px;background:${ACCENT};color:#ffffff;border-radius:8px;padding:10px 18px;font-size:15px;text-decoration:none">${escape(t('messagesOpen'))}</a>`,
    `${escape(t('messagesWhy'))}<br><a href="${attr(unsubscribe.page)}" class="q-muted" style="color:#6b6b6b">${escape(t('stopMessages'))}</a> · <a href="${attr(settings)}" class="q-muted" style="color:#6b6b6b">${escape(t('settings'))}</a>`,
  );
  const text = [
    t('messagesTitle'),
    '',
    ...items.flatMap((item) => [line(item), `${absoluteUrl(item.url)}?from=email`, '']),
    '--',
    t('messagesWhy'),
    `${t('stopMessages')}: ${unsubscribe.page}`,
    `${t('settings')}: ${settings}`,
  ].join('\n');
  return { subject, html, text, unsubscribe };
}

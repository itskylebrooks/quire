import type { JSONContent } from '@tiptap/core';

import { renderDocHtml } from '@features/posts/doc-html';
import { excerptLine } from '@features/posts/excerpt';
import { profileName } from '@features/profiles/types';
import { buildRss } from '@features/rss/build';
import { isRetiredHandle, renamedTo } from '@features/profiles/old-handles';
import { blogPath, postPath } from '@shared/lib/paths';
import { absoluteUrl } from '@shared/lib/site-url';
import { createSupabasePublicClient } from '@shared/lib/supabase/public';

const ITEMS = 20;

/** Make site-relative links in post HTML absolute, so they work in feed readers. */
function absolutize(html: string, postUrl: string): string {
  return html
    .replace(/(href|src)="\/(?!\/)/g, `$1="${absoluteUrl('/')}`)
    .replace(/href="#/g, `href="${postUrl}#`);
}

export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const supabase = createSupabasePublicClient();
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, handle, display_name, bio, avatar_url')
    .eq('handle', handle)
    .maybeSingle();
  if (!profile) {
    // Feed readers follow redirects, so subscriptions survive a handle change.
    const current = await renamedTo(supabase, handle);
    if (current) {
      return new Response(null, { status: 307, headers: { Location: `${blogPath(current)}/rss` } });
    }
    // Gone tells a feed reader to stop asking, where a 404 reads as a hiccup.
    return (await isRetiredHandle(supabase, handle))
      ? new Response('This account no longer exists', { status: 410 })
      : new Response('Not found', { status: 404 });
  }

  const { data: rows } = await supabase.rpc('blog_posts', {
    p_author_id: profile.id,
    p_limit: ITEMS,
  });
  const ids = (rows ?? []).map((row) => row.id!);
  const { data: bodies } = ids.length
    ? await supabase.from('posts').select('id, content').in('id', ids)
    : { data: [] };
  const contentById = new Map((bodies ?? []).map((row) => [row.id, row.content as JSONContent]));

  const name = profileName({
    id: profile.id,
    handle: profile.handle,
    displayName: profile.display_name,
    bio: profile.bio,
    avatarUrl: profile.avatar_url,
  });
  const xml = buildRss({
    title: `${name} · Quire`,
    link: absoluteUrl(blogPath(profile.handle)),
    selfLink: absoluteUrl(`${blogPath(profile.handle)}/rss`),
    description: profile.bio || `Posts by ${name} on Quire`,
    items: (rows ?? []).map((row) => {
      const link = absoluteUrl(postPath(profile.handle, row.slug!));
      const content = contentById.get(row.id!);
      return {
        title: row.title || 'Untitled',
        link,
        pubDate: row.live_at!,
        description: row.preview_description || excerptLine(row.excerpt ?? ''),
        html: content ? absolutize(renderDocHtml(content), link) : '',
      };
    }),
  });

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=600',
    },
  });
}

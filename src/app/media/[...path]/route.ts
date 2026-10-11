import { NextResponse } from 'next/server';

import { isMediaPath } from '@shared/lib/media-path';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

/**
 * A post photo by its Quire address. In the private bucket (its post is for friends) it's served
 * only to someone who may see a post holding it; otherwise this redirects to the public file,
 * which the storage CDN serves. A file moved to private leaves nothing behind at the public
 * address, so an old link or a cached redirect leads nowhere.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/');
  if (!isMediaPath(path)) return new NextResponse(null, { status: 404 });
  const admin = getAdminClient();
  if (!admin) return new NextResponse(null, { status: 404 });

  const { data: file } = await admin.storage.from('post-images').download(path);
  if (!file) {
    const url = admin.storage.from('images').getPublicUrl(path).data.publicUrl;
    return NextResponse.redirect(url, {
      status: 302,
      // Shared caches (the host's CDN) may keep it too: it's the same for everyone, and short,
      // since a post can go to Friends (its file moves, and the public address stops working).
      headers: { 'cache-control': 'public, max-age=300, s-maxage=300' },
    });
  }

  // The photo itself, without its size suffix, is what posts mention.
  const original = path.replace(/-\d+w(\.[a-z0-9]+)$/i, '$1');
  const supabase = await createSupabaseServerClient();
  const { data: allowed } = await supabase.rpc('media_visible', {
    p_owner: path.split('/')[0]!,
    p_path: original,
  });
  if (!allowed) return new NextResponse(null, { status: 404 });
  return new NextResponse(file, {
    headers: {
      'content-type': file.type || 'application/octet-stream',
      // Only this browser keeps it, and not for long: access can end (a friend removed).
      'cache-control': 'private, max-age=600',
      'x-robots-tag': 'noindex',
    },
  });
}

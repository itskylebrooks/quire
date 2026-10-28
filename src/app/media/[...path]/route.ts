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
      // Kept by no one. A draft's photo is public until its post goes out to Friends, and then it
      // moves; a redirect kept even for minutes (by the browser or the host's CDN) pointed the
      // writer's own new post at the emptied public address, a broken image. The file itself is
      // still cached by the storage CDN.
      headers: { 'cache-control': 'no-store' },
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

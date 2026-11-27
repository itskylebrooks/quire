import { NextResponse } from 'next/server';

import { signPrivatePhotos } from '@features/media/signed';
import { PUBLIC_BUCKET, isMediaPath } from '@shared/lib/media-path';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

/**
 * A post photo by its Quire address. In the private bucket (its post is for friends) it's for
 * someone who may see a post holding it, who is sent on to a link of its own straight to storage
 * (which works for a couple of hours; see features/media/signed.ts); otherwise this redirects to
 * the public file, which the storage CDN serves. A file moved to private leaves nothing behind at
 * the public address, so an old link or a cached redirect leads nowhere.
 *
 * Who may see it is asked first, and only then is a link made: anyone else gets the same
 * redirect as for a public photo (to nothing, for a private one), so the answer tells no
 * stranger whether a photo is private. Nothing passes through Quire's server either way.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/');
  if (!isMediaPath(path)) return new NextResponse(null, { status: 404 });
  const admin = getAdminClient();
  if (!admin) return new NextResponse(null, { status: 404 });

  // The photo itself, without its size suffix, is what posts mention.
  const original = path.replace(/-\d+w(\.[a-z0-9]+)$/i, '$1');
  const supabase = await createSupabaseServerClient();
  const { data: allowed } = await supabase.rpc('media_visible', {
    p_owner: path.split('/')[0]!,
    p_path: original,
  });
  const signed = allowed ? (await signPrivatePhotos([path], { fresh: true })).get(path) : undefined;
  if (!signed) {
    const url = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl;
    return NextResponse.redirect(url, {
      status: 302,
      // Kept by no one. A draft's photo is public until its post goes out to Friends, and then it
      // moves; a redirect kept even for minutes (by the browser or the host's CDN) pointed the
      // writer's own new post at the emptied public address, a broken image. The file itself is
      // still cached by the storage CDN.
      headers: { 'cache-control': 'no-store' },
    });
  }
  return NextResponse.redirect(signed, {
    status: 302,
    headers: {
      // Only this browser keeps it, and not for long: access can end (a friend removed), and the
      // photo can move back to the public bucket (its post made public).
      'cache-control': 'private, max-age=300',
      'x-robots-tag': 'noindex',
    },
  });
}

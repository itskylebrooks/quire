import 'server-only';

import { VARIANT_WIDTHS, variantUrl } from '@shared/lib/image-variants';
import { mediaPathsIn } from '@shared/lib/media-path';
import { getAdminClient } from '@shared/lib/supabase/admin';

const PUBLIC = 'images';
const PRIVATE = 'post-images';

/**
 * Puts a post's photos where its audience says: the public bucket for a public post, the private
 * one for a Friends post (with their smaller copies). Their /media addresses don't change, so
 * nothing in the post needs rewriting. Run after the audience changes and after publishing.
 */
export async function settlePostImages(postId: string): Promise<void> {
  const admin = getAdminClient();
  if (!admin) return;
  const { data: post } = await admin
    .from('posts')
    .select(
      'author_id, audience, content, preview_image_url, social_image_url, post_drafts(content)',
    )
    .eq('id', postId)
    .maybeSingle();
  if (!post) return;
  const paths = mediaPathsIn(JSON.stringify(post)).filter((path) =>
    path.startsWith(`${post.author_id}/`),
  );
  const [from, to] = post.audience === 'friends' ? [PUBLIC, PRIVATE] : [PRIVATE, PUBLIC];
  for (const path of paths) {
    for (const file of [path, ...VARIANT_WIDTHS.map((width) => variantUrl(path, width))]) {
      // Already there, or a size that doesn't exist: either way nothing to move.
      await admin.storage.from(from).move(file, file, { destinationBucket: to });
    }
  }
}

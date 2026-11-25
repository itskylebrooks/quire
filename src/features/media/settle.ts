import 'server-only';

import { VARIANT_WIDTHS, variantUrl } from '@shared/lib/image-variants';
import { PRIVATE_BUCKET, PUBLIC_BUCKET, mediaPathsIn } from '@shared/lib/media-path';
import { getAdminClient } from '@shared/lib/supabase/admin';

/** How many files move at the same time. */
const MOVES_AT_ONCE = 12;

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
  const [from, to] =
    post.audience === 'friends' ? [PUBLIC_BUCKET, PRIVATE_BUCKET] : [PRIVATE_BUCKET, PUBLIC_BUCKET];
  const files = paths.flatMap((path) => [
    path,
    ...VARIANT_WIDTHS.map((width) => variantUrl(path, width)),
  ]);
  // A dozen at a time: one after another, a twenty-photo post waited on sixty storage requests in
  // turn before publishing finished. Each file moves on its own, so the order doesn't matter.
  for (let i = 0; i < files.length; i += MOVES_AT_ONCE) {
    await Promise.all(
      files.slice(i, i + MOVES_AT_ONCE).map((file) =>
        // Already there, or a size that doesn't exist: either way nothing to move.
        admin.storage.from(from).move(file, file, { destinationBucket: to }),
      ),
    );
  }
}

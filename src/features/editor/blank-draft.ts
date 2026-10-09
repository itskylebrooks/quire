import 'server-only';

import type { PostFormat } from '@features/posts/types';
import { randomSlug } from '@shared/lib/random-slug';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/**
 * The author's untouched draft of a type (an essay, or a photo post), creating it if needed. Each
 * author has at most one of each, so opening "New post" repeatedly never piles up empty drafts.
 * The type is set here, once: a post never changes type.
 */
export async function getOrCreateBlankDraft(
  supabase: ServerSupabase,
  authorId: string,
  format: PostFormat,
): Promise<string | null> {
  const { data: existing } = await supabase
    .from('posts')
    .select('id')
    .eq('author_id', authorId)
    .eq('format', format)
    .eq('is_blank', true)
    .limit(1)
    .maybeSingle();
  if (existing) return existing.id;

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from('posts')
      .insert({ author_id: authorId, slug: randomSlug(), format })
      .select('id')
      .single();
    if (data) return data.id;
    if (error?.code !== '23505') break; // Retry only on a slug collision.
  }
  return null;
}

import 'server-only';

import { redirect } from 'next/navigation';

import type { PostFormat } from '@features/posts/types';
import { getViewer } from '@features/profiles/viewer';
import { editorPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { getOrCreateBlankDraft } from './blank-draft';

/**
 * Open the author's blank draft of a type. Creating the post up front means the editor's URL
 * never changes while someone is typing (a URL change would remount the page).
 */
export async function startDraft(format: PostFormat, here: string): Promise<never> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${here}`);
  const id = await getOrCreateBlankDraft(await createSupabaseServerClient(), viewer.id, format);
  if (!id) throw new Error('Could not start a new post.');
  redirect(editorPath(id));
}

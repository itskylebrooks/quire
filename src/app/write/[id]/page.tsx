import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';

import { PostEditor } from '@features/editor/post-editor';
import { getEditablePost } from '@features/posts/queries';
import { editorPath } from '@shared/lib/paths';
import type { Section } from '@features/posts/types';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';
import { getViewer } from '@features/profiles/viewer';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Editor');
  return { title: t('write'), robots: { index: false } };
}

type Props = { params: Promise<{ id: string }> };

export default async function EditPostPage({ params }: Props) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${editorPath(id)}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createSupabaseServerClient();
  const [post, { data: sections }, { data: topics }] = await Promise.all([
    getEditablePost(supabase, id, viewer.id),
    supabase
      .from('sections')
      .select('id, slug, title, audience')
      .eq('owner_id', viewer.id)
      .order('position')
      .returns<Section[]>(),
    supabase.from('topics').select('slug, name').order('position'),
  ]);
  if (!post) notFound();
  return (
    <PostEditor
      post={post}
      author={viewer}
      sections={sections ?? []}
      topics={topics ?? []}
      // Picks this visit's placeholders here, so the page and the browser agree on them.
      seed={Math.floor(Math.random() * 1_000_000)}
    />
  );
}

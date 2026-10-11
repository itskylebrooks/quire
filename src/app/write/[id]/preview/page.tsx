import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { PhotoPostBody } from '@features/photos/photo-post-body';
import { photosFromDoc } from '@features/photos/photos';
import { PostBody } from '@features/posts/post-body';
import { getEditablePost } from '@features/posts/queries';
import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { getViewer } from '@features/profiles/viewer';
import { editorPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Editor');
  return { title: t('preview'), robots: { index: false, follow: false } };
}

type Props = { params: Promise<{ id: string }> };

/** The post as readers will see it, including unpublished edits. Only its author opens it. */
export default async function PreviewPage({ params }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${editorPath(id)}/preview`);
  const post = await getEditablePost(await createSupabaseServerClient(), id, viewer.id);
  if (!post) notFound();
  const t = await getTranslations('Editor');

  const photos = post.format === 'photo' ? photosFromDoc(post.content) : null;
  return (
    <>
      <div className="sticky top-[50px] z-40 border-b border-line bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex max-w-column items-center gap-3 px-4 py-2.5 text-sm">
          <span className="rounded bg-accent-soft px-2 py-0.5 font-medium text-accent">
            {t('preview')}
          </span>
          <span className="flex-1 truncate text-muted">
            {post.status === 'draft' || post.hasPendingEdits
              ? t('previewUnpublished')
              : t('previewPublished')}
          </span>
          <Link href={editorPath(post.id)} className="font-medium text-accent">
            {t('backToEditing')}
          </Link>
        </div>
      </div>
      <main className="mx-auto max-w-column px-4 pb-24 pt-14">
        <header className="flex items-center gap-3">
          <Avatar profile={post.author} size={48} />
          <span className="min-w-0">
            <span className="block truncate text-lg font-bold">{profileName(post.author)}</span>
            <span className="block text-muted">@{post.author.handle}</span>
          </span>
        </header>
        <h1 className="post-title mb-[30px] mt-8">{post.title || t('untitled')}</h1>
        {photos ? (
          <PhotoPostBody photos={photos} label={post.title || t('untitled')} />
        ) : (
          <PostBody content={post.content} />
        )}
      </main>
    </>
  );
}

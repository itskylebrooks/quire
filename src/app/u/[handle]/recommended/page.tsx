import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PostList } from '@features/feed/post-card';
import { getProfileByHandle } from '@features/posts/queries';
import { redirectIfRenamed } from '@features/profiles/old-handles';
import { toProfile } from '@features/profiles/to-profile';
import { profileName } from '@features/profiles/types';
import { REPOSTS_SHOWN, getBlogReposts } from '@features/reposts/queries';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Reposts');
  return { title: t('metaTitle'), robots: { index: false } };
}

export default async function RepostsPage({ params }: Props) {
  const { handle } = await params;
  const supabase = await createSupabaseServerClient();
  const row = await getProfileByHandle(supabase, handle);
  if (!row) {
    await redirectIfRenamed(supabase, handle, (current) => `${blogPath(current)}/recommended`);
    notFound();
  }
  const profile = toProfile(row);
  const [posts, t] = await Promise.all([
    getBlogReposts(supabase, profile),
    getTranslations('Reposts'),
  ]);

  return (
    <main className="mx-auto max-w-[640px] pb-16">
      <div className="border-b border-line px-6 pb-4 pt-10">
        <Link
          href={blogPath(profile.handle)}
          className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={14} aria-hidden /> {profileName(profile)}
        </Link>
        <h1 className="mt-2 text-[28px] font-semibold leading-tight">
          {t('title', { name: profileName(profile) })}
        </h1>
      </div>
      <PostList posts={posts} empty={t('empty')} />
      {posts.length === REPOSTS_SHOWN && (
        <p className="px-6 py-6 text-center text-sm text-muted">
          {t('showingLatest', { count: REPOSTS_SHOWN })}
        </p>
      )}
    </main>
  );
}

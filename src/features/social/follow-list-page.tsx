import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { loadFollowPage } from '@features/paging/actions';
import { getProfileByHandle } from '@features/posts/queries';
import { redirectIfRenamed } from '@features/profiles/old-handles';
import { toProfile } from '@features/profiles/to-profile';
import { profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

import { PagedFollowList } from './paged-follow-list';
import type { FollowList } from './types';
import { getFollowPage } from './queries';

export async function FollowListPage({ handle, list }: { handle: string; list: FollowList }) {
  const [supabase, viewerId, t] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('FollowLists'),
  ]);
  const row = await getProfileByHandle(supabase, handle);
  if (!row) {
    await redirectIfRenamed(supabase, handle, (current) => `${blogPath(current)}/${list}`);
    notFound();
  }
  const profile = toProfile(row);
  const page = await getFollowPage(supabase, profile.id, list, viewerId);

  return (
    <main className="mx-auto max-w-[640px] pb-16">
      <div className="px-6 pb-4 pt-10">
        <Link
          href={blogPath(profile.handle)}
          className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={14} aria-hidden /> {profileName(profile)}
        </Link>
        <h1 className="mt-2 text-[28px] font-semibold leading-tight">
          {t(`${list}.title`, { name: profileName(profile) })}
        </h1>
        <nav className="mt-4 flex gap-5 text-[15px]" aria-label={t('label')}>
          {(['followers', 'following'] as const).map((tab) => (
            <Link
              key={tab}
              href={`${blogPath(profile.handle)}/${tab}`}
              aria-current={tab === list ? 'page' : undefined}
              className={tab === list ? 'font-medium' : 'text-muted hover:text-ink'}
            >
              {t(`${tab}.tab`)}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t border-line">
        <PagedFollowList
          initial={page.items}
          initialCursor={page.nextCursor}
          loadMore={loadFollowPage.bind(null, profile.id, list)}
          viewerId={viewerId}
          empty={t(`${list}.empty`)}
        />
      </div>
    </main>
  );
}

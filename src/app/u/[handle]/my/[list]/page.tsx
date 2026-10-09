import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { BlogPage } from '@features/blog/blog-page';
import { ownerListPath } from '@shared/lib/paths';

type Props = { params: Promise<{ handle: string; list: string }> };

export const metadata: Metadata = { robots: { index: false } };

/**
 * The writer's Drafts tab. Scheduled posts and posts hidden by moderators are sections of it now;
 * their old addresses lead there.
 */
export default async function Page({ params }: Props) {
  const { handle, list } = await params;
  if (list === 'scheduled' || list === 'moderated') {
    redirect(`${ownerListPath(handle, 'drafts')}#${list}`);
  }
  if (list !== 'drafts') notFound();
  return <BlogPage handle={handle} ownerList="drafts" />;
}

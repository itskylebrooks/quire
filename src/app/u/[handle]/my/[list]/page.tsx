import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BlogPage } from '@features/blog/blog-page';
import type { OwnerList } from '@features/posts/types';

type Props = { params: Promise<{ handle: string; list: string }> };

const LISTS: OwnerList[] = ['drafts', 'scheduled', 'moderated'];

export const metadata: Metadata = { robots: { index: false } };

export default async function Page({ params }: Props) {
  const { handle, list } = await params;
  if (!LISTS.includes(list as OwnerList)) notFound();
  return <BlogPage handle={handle} ownerList={list as OwnerList} />;
}

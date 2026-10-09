import type { Metadata } from 'next';

import { FollowListPage } from '@features/social/follow-list-page';

type Props = { params: Promise<{ handle: string }> };

export const metadata: Metadata = { robots: { index: false } };

export default async function Page({ params }: Props) {
  const { handle } = await params;
  return <FollowListPage handle={handle} list="followers" />;
}

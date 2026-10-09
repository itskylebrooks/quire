import type { Metadata } from 'next';

import { BlogPage } from '@features/blog/blog-page';

type Props = { params: Promise<{ handle: string }> };

export const metadata: Metadata = { robots: { index: false } };

/** The blog, with its followers dialog open. */
export default async function Page({ params }: Props) {
  const { handle } = await params;
  return <BlogPage handle={handle} openList="followers" />;
}

import type { Metadata } from 'next';

import { BlogPage } from '@features/blog/blog-page';
import { getBlog } from '@features/posts/queries';
import { profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const blog = await getBlog(await createSupabaseServerClient(), handle);
  if (!blog) return {};
  return {
    title: profileName(blog.profile),
    description: blog.profile.bio,
    robots: blog.settings.searchable ? undefined : { index: false, follow: false },
    alternates: {
      canonical: blogPath(blog.profile.handle),
      types: { 'application/rss+xml': `${blogPath(blog.profile.handle)}/rss` },
    },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const [{ handle }, { q }] = await Promise.all([params, searchParams]);
  return <BlogPage handle={handle} search={Array.isArray(q) ? q[0] : q} />;
}

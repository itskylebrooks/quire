'use client';

import { usePathname } from 'next/navigation';

/** The sign-in page, returning to the current page afterwards. */
export function useLoginHref(): string {
  const pathname = usePathname();
  return pathname && pathname !== '/' ? `/login?next=${encodeURIComponent(pathname)}` : '/login';
}

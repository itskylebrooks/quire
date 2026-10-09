'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Emails sent before Settings had sections link to /settings#email; send those along. */
export function LegacyEmailAnchor() {
  const router = useRouter();
  useEffect(() => {
    if (window.location.hash === '#email') router.replace('/settings/notifications#email');
  }, [router]);
  return null;
}

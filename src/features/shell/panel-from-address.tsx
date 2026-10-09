'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useShell } from './shell-context';

/** `?panel=notifications` (where /notifications leads) opens the bell's panel, then tidies the address. */
export function PanelFromAddress() {
  const { openPanel } = useShell();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('panel') !== 'notifications') return;
    openPanel('notifications');
    params.delete('panel');
    const rest = params.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [pathname, openPanel, router]);
  return null;
}

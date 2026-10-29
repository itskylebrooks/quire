'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { TabIndicator } from '@shared/ui/view-transition';

/**
 * The legal pages as tabs under the header, like the feed's: centered while they fit, and
 * scrolling sideways when they don't (German, French and Russian on a phone), with the current
 * one brought into view.
 */
export function LegalTabs({
  label,
  items,
}: {
  label: string;
  items: ReadonlyArray<{ href: string; title: string; current: boolean }>;
}) {
  const currentRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, []);
  return (
    <nav aria-label={label} className="overflow-x-auto border-b border-line [scrollbar-width:none]">
      <div className="mx-auto flex w-max gap-6 px-5 text-[15px]">
        {items.map((item) => (
          <Link
            prefetch={false}
            key={item.href}
            ref={item.current ? currentRef : undefined}
            href={item.href}
            aria-current={item.current ? 'page' : undefined}
            className={`relative whitespace-nowrap py-3 ${
              item.current ? 'font-medium text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            {item.title}
            {item.current && <TabIndicator bar="legal" />}
          </Link>
        ))}
      </div>
    </nav>
  );
}

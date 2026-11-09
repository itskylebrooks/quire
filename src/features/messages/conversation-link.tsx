'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { conversationPath } from './types';

/**
 * A row of the Messages list, marked while its conversation is open beside it. The open one
 * doesn't show as unread: opening it read it, and the list only learns so on its next refresh.
 */
export function ConversationLink({ handle, children }: { handle: string; children: ReactNode }) {
  const href = conversationPath(handle);
  const pathname = usePathname();
  const active = decodePath(pathname) === href;
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`group flex items-center gap-3 px-6 py-3 transition-colors ${
        active ? 'bg-line/60' : 'hover:bg-line/40'
      }`}
    >
      {children}
    </Link>
  );
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

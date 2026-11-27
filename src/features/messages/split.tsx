'use client';

import { useSelectedLayoutSegment } from 'next/navigation';
import type { ReactNode } from 'react';

import { useMediaQuery } from '@shared/ui/use-media-query';
import { Steady } from '@shared/ui/view-transition';

import { Refresher } from './refresher';

/** Where Messages turns into two panes (the same width the bottom pill gives way at). */
export const TWO_PANES = '(min-width: 1025px)';

/**
 * Messages as messengers lay it out on a wide screen: the conversations down the left, the open
 * one beside them, and a placeholder there until one is chosen. Narrower, it's one at a time:
 * the list on /messages, a conversation on its own page with a way back.
 */
export function MessagesSplit({ list, children }: { list: ReactNode; children: ReactNode }) {
  const handle = useSelectedLayoutSegment();
  const open = handle !== null;
  const split = useMediaQuery(TWO_PANES);
  return (
    // Kept to the header's width on a big screen, with a hairline either side once there's room.
    <div className="min-[1025px]:mx-auto min-[1025px]:grid min-[1025px]:max-w-shell min-[1025px]:grid-cols-[360px_minmax(0,1fr)] min-[1281px]:border-x min-[1281px]:border-line">
      {/* The list is fetched with the layout, which stays put while conversations change: it's
          rendered again each time one opens (and every minute) for what's new and what's read.
          On a phone with a conversation open it isn't on screen, so it waits until it is. */}
      {(!open || split) && <Refresher key={handle ?? ''} />}
      <aside
        className={`${open ? 'hidden' : ''} min-[1025px]:sticky min-[1025px]:top-[50px] min-[1025px]:block min-[1025px]:h-[calc(100dvh-50px)] min-[1025px]:overflow-y-auto min-[1025px]:overscroll-contain min-[1025px]:border-r min-[1025px]:border-line`}
      >
        <Steady name="messages-list">
          <div>{list}</div>
        </Steady>
      </aside>
      <div className={`${open ? '' : 'hidden'} min-w-0 min-[1025px]:block`}>{children}</div>
    </div>
  );
}

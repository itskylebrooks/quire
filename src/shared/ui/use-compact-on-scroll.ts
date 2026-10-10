'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Whether the bottom bar should shrink to its icons: while the reader scrolls down a page (they're
 * reading), not near the top, and back to full size when they scroll up or change page. Only on
 * screens where the bar shows (below 1025px). From Ritus's useSmartSticky.
 */
export function useCompactOnScroll(pathname: string): boolean {
  const [compact, setCompact] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const lastY = useRef(0);
  const lastDirection = useRef<'up' | 'down' | null>(null);
  const travelled = useRef(0);
  // Scroll events right after a page change are the page settling, not the reader.
  const settling = useRef(false);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1024px)');
    const update = () => {
      setNarrow(query.matches);
      if (!query.matches) setCompact(false);
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // A new page starts with the bar at full size.
  useEffect(() => {
    if (!narrow) return;
    settling.current = true;
    travelled.current = 0;
    lastDirection.current = null;
    lastY.current = 0;
    queueMicrotask(() => setCompact(false));
    const timer = window.setTimeout(() => {
      settling.current = false;
      lastY.current = window.scrollY;
    }, 150);
    return () => window.clearTimeout(timer);
  }, [pathname, narrow]);

  useEffect(() => {
    if (!narrow) return;
    const NEAR_TOP = 40;
    const SHRINK_AFTER = 18;
    const GROW_AFTER = 28;
    const IGNORE_BELOW = 2;
    let ticking = false;

    const onScroll = () => {
      if (settling.current || ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        if (settling.current) return;
        const y = window.scrollY;
        const delta = y - lastY.current;
        if (Math.abs(delta) < IGNORE_BELOW) {
          lastY.current = y;
          return;
        }
        const direction = delta > 0 ? 'down' : 'up';
        if (direction !== lastDirection.current) {
          travelled.current = 0;
          lastDirection.current = direction;
        }
        travelled.current += Math.abs(delta);
        if (y < NEAR_TOP) {
          setCompact(false);
          travelled.current = 0;
        } else if (direction === 'down' && travelled.current > SHRINK_AFTER) {
          setCompact(true);
          travelled.current = 0;
        } else if (direction === 'up' && travelled.current > GROW_AFTER) {
          setCompact(false);
          travelled.current = 0;
        }
        lastY.current = y;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [narrow]);

  return narrow && compact;
}

'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

/** The site header and the editor's bar under it, together (px). */
export const TOP_BARS = 112;

/** How far the page must move one way before the bars follow (px): a twitch isn't a scroll. */
const HIDE_AFTER = 16;
const SHOW_AFTER = 24;

/**
 * Whether the writer is scrolling down the page (so the bars can step aside): set once they've
 * gone a little way down past the bars, cleared as soon as they scroll back up a little, or come
 * near the top, where hiding the bars would only leave an empty band.
 */
export function useScrollingDown(enabled: boolean): boolean {
  const [down, setDown] = useState(false);
  const lastY = useRef(0);
  const travelled = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setDown(false);
      return;
    }
    lastY.current = window.scrollY;
    travelled.current = 0;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY.current;
        lastY.current = y;
        if (delta === 0) return;
        // A change of direction starts the count again.
        if (Math.sign(delta) !== Math.sign(travelled.current)) travelled.current = 0;
        travelled.current += delta;
        if (y <= TOP_BARS) setDown(false);
        else if (travelled.current > HIDE_AFTER) setDown(true);
        else if (travelled.current < -SHOW_AFTER) setDown(false);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [enabled]);

  return enabled && down;
}

/**
 * Keeps a bar fixed at the bottom of the screen just above the keyboard. Safari on iPhone leaves
 * the page's bottom (where a fixed bar sits) behind the keyboard and shows a shorter area of the
 * page above it, so the bar is lifted by the difference, and loses the room it keeps for the home
 * indicator, which the keyboard covers. `translate`, so `transform` stays free for hiding it.
 */
export function useAboveKeyboard(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const view = window.visualViewport;
    const el = ref.current;
    if (!enabled || !view || !el) return;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const covered = Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
        el.style.translate = covered ? `0 -${covered}px` : '';
        el.style.paddingBottom = covered ? '0px' : '';
      });
    };
    place();
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.style.translate = '';
      el.style.paddingBottom = '';
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
      window.removeEventListener('scroll', place);
    };
  }, [ref, enabled]);
}

'use client';

import * as React from 'react';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * React's ViewTransition. In the React build Next.js uses for it today the export is still
 * `unstable_`; where neither exists, children render without animation. (Looked up by name so
 * the bundler doesn't warn about whichever one is missing.)
 */
const exportsOfReact = React as unknown as Record<string, unknown>;
const ViewTransition = (['unstable_ViewTransition', 'ViewTransition']
  .map((name) => exportsOfReact[name])
  .find(Boolean) ??
  (({ children }: { children?: ReactNode }) => children)) as typeof React.ViewTransition;

/**
 * Pages fade across when the address changes: the old one out, the new one in. Updates within a
 * page (a refresh after saving, say) don't animate. The header sits outside, so it stays still.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // For the see-through bars, solid while pages change (globals.css).
  useMarkViewTransitions();
  return (
    <ViewTransition key={pathname} enter="page-in" exit="page-out" update="none" default="none">
      {/* One element to animate, however many the page renders at its top. */}
      <div>{children}</div>
    </ViewTransition>
  );
}

/** Content that changes with a tab: the old fades out, the new fades in. */
export function TabContent({ tab, children }: { tab: string; children: ReactNode }) {
  return (
    <ViewTransition key={tab} enter="tab-in" exit="tab-out" update="none" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}

/**
 * What marks the selected tab: an underline, or a soft highlight behind it (`pill`). One per tab
 * bar, named after it, so moving to another tab slides it across instead of blinking. Its tab
 * needs `relative`.
 */
export function TabIndicator({
  bar,
  shape = 'underline',
}: {
  bar: string;
  shape?: 'underline' | 'pill';
}) {
  return (
    <ViewTransition name={`tab-${bar}`} share="tab-slide" default="none">
      <span
        aria-hidden
        className={`pointer-events-none absolute ${
          shape === 'pill'
            ? // See-through, not the solid soft accent: while it slides it's drawn above the
              // page, and the labels it passes must show through.
              '-z-10 inset-0 rounded-lg bg-accent/[0.12]'
            : 'inset-x-0 -bottom-px h-0.5 rounded-full bg-ink'
        }`}
      />
    </ViewTransition>
  );
}

/** Something that stays put while the page around it changes (a side menu, say). */
export function Steady({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="steady" default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * Marks the page while a view transition runs (`data-view-transition` on <html>), so styles can
 * change for its length. Safari doesn't know `:active-view-transition`, and a rule naming it is
 * dropped whole there. Every transition goes through `document.startViewTransition` (React's
 * too), so this wraps it; transitions that overlap keep the mark until the last one ends.
 */
export function useMarkViewTransitions() {
  React.useEffect(() => {
    const start = document.startViewTransition;
    if (typeof start !== 'function') return;
    const root = document.documentElement;
    let running = 0;
    document.startViewTransition = function (this: Document, ...args) {
      const transition = start.apply(this, args);
      running += 1;
      root.dataset.viewTransition = '';
      void transition.finished
        .catch(() => {})
        .finally(() => {
          running -= 1;
          if (running === 0) delete root.dataset.viewTransition;
        });
      return transition;
    } as typeof document.startViewTransition;
    return () => {
      document.startViewTransition = start;
      delete root.dataset.viewTransition;
    };
  }, []);
}

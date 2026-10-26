'use client';

import { Bookmark, Compass, House, User } from 'lucide-react';
import { LazyMotion, type Transition, m, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Profile } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';
import { useFeature } from '@shared/ui/features';
import { useCompactOnScroll } from '@shared/ui/use-compact-on-scroll';
import { useMarkViewTransitions } from '@shared/ui/view-transition';

// The floating pill's sizes, full and shrunk to icons (from Ritus, with tabs narrowed to fit four).
const COMPACT = { width: 56, gap: 6, padding: 6, height: 44 };
const EXPANDED = { width: 72, gap: 8, padding: 8, height: 56 };

/** The animation features, loaded with the bar rather than with every page (motion-features.ts). */
const loadFeatures = () => import('./motion-features').then((mod) => mod.default);

/** One spring for everything that grows and shrinks, so it all moves together. */
const SPRING: Transition = { type: 'spring', damping: 22, stiffness: 280, mass: 0.8 };
const LABEL_SPRING: Transition = { type: 'spring', damping: 18, stiffness: 240, mass: 0.6 };
const INSTANT: Transition = { duration: 0 };
/** The capsule's fade between places. */
const FADE: Transition = { duration: 0.18, ease: 'easeOut' };

/** Where typing happens: on a phone, the keyboard is up while one of these has focus. */
const FIELD =
  'input:not([type=checkbox],[type=radio],[type=range],[type=file],[type=button],[type=submit]),textarea,select,[contenteditable="true"]';

/** Whether a text field has focus (a comment, a search, a setting). */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const onIn = (event: FocusEvent) =>
      setTyping(event.target instanceof Element && event.target.matches(FIELD));
    // Leaving one field for another keeps it hidden; leaving for anything else brings it back.
    const onOut = (event: FocusEvent) =>
      setTyping(event.relatedTarget instanceof Element && event.relatedTarget.matches(FIELD));
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  return typing;
}

/**
 * On narrow screens the left menu is gone, so the places used most float in a pill at the bottom:
 * Read later, Home, Explore, My blog (drafts are a tab of it; stats are in the account pop-up).
 * The current one sits on a capsule, which fades from one place to the next. Scrolling down
 * shrinks the pill to its icons; scrolling up or changing page brings the labels back. Not while
 * writing (the editor's own controls need the space), nor on the welcome page (every place here
 * leads back there until it's done). Named for page transitions, so a changing page never paints over it (it used to
 * vanish for the length of each page change).
 */
export function MobileNav({ profile }: { profile: Profile }) {
  const t = useTranslations('Shell');
  const pathname = usePathname();
  const compact = useCompactOnScroll(pathname);
  const typing = useTyping();
  const still = useReducedMotion();
  const explore = useFeature('explore');
  // For the solid glass while pages change (globals.css).
  useMarkViewTransitions();
  if (pathname.startsWith('/write') || pathname.startsWith('/welcome')) return null;

  const blog = blogPath(profile.handle);
  // Home in the middle, under the thumb; Read later to its left.
  const items = [
    { href: '/saved', icon: Bookmark, label: t('navSaved'), active: pathname.startsWith('/saved') },
    { href: '/', icon: House, label: t('homeFeed'), active: pathname === '/' },
    // Explore only while it's on (@shared/lib/features).
    ...(explore
      ? [
          {
            href: '/explore',
            icon: Compass,
            label: t('explore'),
            active: pathname.startsWith('/explore'),
          },
        ]
      : []),
    // Any page of your own blog: its posts, sections, the Drafts tab.
    {
      href: blog,
      icon: User,
      label: t('myBlog'),
      active: pathname === blog || pathname.startsWith(`${blog}/`),
    },
  ];
  const size = compact ? COMPACT : EXPANDED;
  const spring = still ? INSTANT : SPRING;
  const labelSpring = still ? INSTANT : LABEL_SPRING;
  const label = {
    opacity: compact ? 0 : 1,
    height: compact ? 0 : 14,
    marginTop: compact ? 0 : 4,
    scaleY: compact ? 0.5 : 1,
  };

  return (
    <LazyMotion features={loadFeatures} strict>
      <div className="fixed bottom-4 left-1/2 z-40 w-max -translate-x-1/2 select-none pb-[env(safe-area-inset-bottom)] min-[1025px]:hidden">
        {/* While typing it steps aside: it would sit on the keyboard, over what's being written. */}
        <m.nav
          aria-label={t('yourQuire')}
          inert={typing}
          initial={false}
          animate={{ y: typing ? 96 : compact ? 4 : -4, opacity: typing ? 0 : 1 }}
          transition={spring}
        >
          <m.div
            className="mobile-nav-glass relative inline-flex items-center overflow-hidden rounded-full border backdrop-blur-md"
            // The glass is inline, so a stylesheet the browser holds on to can't leave it out. It
            // carries the page-transition name itself (drawn above the changing page, see
            // globals.css): a named ancestor would wall the blur off from the page behind it.
            style={{
              viewTransitionName: 'mobile-nav',
              backgroundColor:
                'color-mix(in srgb, rgb(var(--color-ink)) 5%, rgb(var(--color-canvas) / 0.82))',
              borderColor: 'rgb(var(--color-line) / 0.6)',
              boxShadow: '0 10px 30px rgb(0 0 0 / 0.14)',
              WebkitBackdropFilter: 'blur(12px)',
              backdropFilter: 'blur(12px)',
            }}
            initial={false}
            animate={{
              gap: size.gap,
              paddingLeft: size.padding,
              paddingRight: size.padding,
              paddingTop: size.padding,
              paddingBottom: size.padding,
            }}
            transition={spring}
          >
            {/* A capsule under the current place. It fades out where it was and in where it is,
                rather than sliding across; the spring only fits it when the pill shrinks. */}
            {items.map(({ href, active }, index) => (
              <m.span
                key={href}
                aria-hidden
                className="absolute left-0 top-0 rounded-full bg-accent-fill"
                initial={false}
                animate={{
                  x: size.padding + index * (size.width + size.gap),
                  y: size.padding,
                  width: size.width,
                  height: size.height,
                  opacity: active ? 1 : 0,
                }}
                transition={{ ...spring, opacity: still ? INSTANT : FADE }}
              />
            ))}
            {items.map(({ href, icon: Icon, label: text, active }) => (
              <Link
                key={href}
                href={href}
                aria-label={text}
                aria-current={active ? 'page' : undefined}
                className="relative z-10 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <m.div
                  className="relative flex flex-col items-center justify-center rounded-full px-2 text-center font-medium leading-tight"
                  initial={false}
                  animate={{
                    height: size.height,
                    width: size.width,
                    paddingTop: compact ? 4 : 6,
                    paddingBottom: compact ? 4 : 6,
                  }}
                  transition={spring}
                >
                  {/* Two layers that crossfade, so icon and label turn white with the capsule. */}
                  <div className="relative z-10 flex h-full w-full items-center justify-center">
                    {[true, false].map((onCapsule) => (
                      <m.span
                        key={String(onCapsule)}
                        aria-hidden
                        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center ${
                          onCapsule ? 'text-on-accent' : 'text-ink'
                        }`}
                        initial={false}
                        animate={{ opacity: active === onCapsule ? 1 : 0 }}
                        transition={spring}
                      >
                        <m.span
                          className="flex shrink-0 items-center justify-center"
                          initial={false}
                          animate={{ scale: compact ? 1.05 : 1 }}
                          transition={spring}
                        >
                          <Icon className="h-5 w-5" aria-hidden />
                        </m.span>
                        <m.span
                          className="block overflow-hidden whitespace-nowrap text-center"
                          style={{ fontSize: 11, transformOrigin: 'top center' }}
                          initial={false}
                          animate={label}
                          transition={labelSpring}
                        >
                          {text}
                        </m.span>
                      </m.span>
                    ))}
                  </div>
                </m.div>
              </Link>
            ))}
          </m.div>
        </m.nav>
      </div>
    </LazyMotion>
  );
}
